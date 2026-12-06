import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  Video,
  VideoOff,
} from 'lucide-react';
import type {
  FrameIngestionPayload,
  SourceType,
} from '../../shared/operationalContract';
import { ByteTracker } from '../core/byteTracker';
import { DensityEstimator } from '../core/densityEstimator';
import { PeopleDetector } from '../core/peopleDetector';
import {
  QueueROIAnalyzer,
  type PersonRole,
  type QueueROIConfig,
} from '../core/queueRoi';
import {
  computeSceneDiagnostics,
  QueueStateEstimator,
} from '../core/queueStateEstimator';
import { SocialDistancingAnalyzer } from '../core/socialDistancing';
import { AdaptiveDecisionEngine } from '../research/decisionEngine';
import type { OperationalInputs } from '../research/operationalConfig';
import { evaluateMMc } from '../research/queueingTheory';
import { UncertaintyEngine } from '../research/uncertaintyEngine';
import type { TrackedEntitySnapshot } from '../services/imageProcessor';
import { annotateQueueFrame } from '../utils/imageUtils';

export interface LiveCameraSnapshot {
  annotatedImage: string;
  rawVisible: number;
  waitingCount: number;
  beingServedCount?: number;
  walkingThroughCount?: number;
  calibratedCount: number;
  intervalLow: number;
  intervalHigh: number;
  reliabilityScore: number;
  visibilityCondition: string;
  waitTimeMin: number;
  arrivalRatePerMin?: number;
  policyTier: string;
  decisionTitle: string;
  recommendedCounters: number;
  inferenceMs: number;
  fps: number;
  resolution?: string;
  trackedEntities?: TrackedEntitySnapshot[];
}

interface LiveCameraPanelProps {
  cameraId: string;
  sourceType: SourceType;
  streamUrl?: string;
  sourceLabel?: string;
  detector: PeopleDetector;
  roiConfig: QueueROIConfig;
  ops: OperationalInputs;
  onLiveResult: (snapshot: LiveCameraSnapshot) => void;
  onIngestFrame?: (payload: FrameIngestionPayload) => void;
  onCaptureSnapshot?: (snapshot: LiveCameraSnapshot) => void;
  onStreamStateChange?: (active: boolean) => void;
  onCameraEvent?: (ev: {
    category: 'queue' | 'service' | 'policy' | 'system' | 'camera';
    severity: 'info' | 'warn' | 'critical';
    title: string;
    detail: string;
  }) => void;
}

export const LiveCameraPanel: React.FC<LiveCameraPanelProps> = ({
  cameraId,
  sourceType,
  streamUrl,
  sourceLabel,
  detector,
  roiConfig,
  ops,
  onLiveResult,
  onIngestFrame,
  onCaptureSnapshot,
  onStreamStateChange,
  onCameraEvent,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const roiRef = useRef(roiConfig);
  const opsRef = useRef(ops);
  const pausedRef = useRef(false);
  const clientSeqRef = useRef(1);
  const ingestRef = useRef(onIngestFrame);
  roiRef.current = roiConfig;
  opsRef.current = ops;
  ingestRef.current = onIngestFrame;

  const isWorkspaceFeed = Boolean(streamUrl);

  const [isStreaming, setIsStreaming] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [livePreview, setLivePreview] = useState<string | null>(null);
  const [latestSnapshot, setLatestSnapshot] = useState<LiveCameraSnapshot | null>(null);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);
  const [liveStats, setLiveStats] = useState<{
    fps: number;
    latencyMs: number;
    resolution: string;
    queue: number;
    served: number;
    interval: string;
    reliability: string;
  } | null>(null);

  useEffect(() => {
    if (isWorkspaceFeed || !navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        const cams = list.filter((d) => d.kind === 'videoinput');
        setDevices(cams);
        if (cams.length > 0 && !selectedDeviceId) {
          setSelectedDeviceId(cams[0].deviceId);
        }
      })
      .catch(() => {
        // Ignore device enumeration errors prior to consent
      });
  }, [isWorkspaceFeed, selectedDeviceId]);

  useEffect(() => {
    const onFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const stopStream = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }
    pausedRef.current = false;
    setIsPaused(false);
    setIsStreaming(false);
    onStreamStateChange?.(false);
    onCameraEvent?.({
      category: 'camera',
      severity: 'info',
      title: isWorkspaceFeed ? 'Workspace Video Stream Stopped' : 'Live Camera Disconnected',
      detail: `${sourceLabel || cameraId} stream stopped cleanly.`,
    });
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      onStreamStateChange?.(false);
    };
  }, [onStreamStateChange]);

  // Stop active video feed automatically if cameraId changes while streaming
  useEffect(() => {
    if (isStreaming) {
      stopStream();
      setLivePreview(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraId, streamUrl]);

  const startStream = async () => {
    setCameraError(null);
    setCaptureNotice(null);

    try {
      const vid = videoRef.current;
      if (!vid) {
        throw new Error('Video element unavailable.');
      }

      if (isWorkspaceFeed && streamUrl) {
        vid.srcObject = null;
        vid.src = streamUrl;
        vid.loop = true;
        vid.muted = true;
        vid.playsInline = true;
        await vid.play();
      } else {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error(
            'Camera API unavailable in this browser context. Use Workspace Video Stream or Media Upload instead.'
          );
        }
        const constraints: MediaStreamConstraints = {
          video: selectedDeviceId
            ? { deviceId: { exact: selectedDeviceId }, width: 640, height: 480 }
            : { width: 640, height: 480 },
          audio: false,
        };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;
        vid.srcObject = stream;
        await vid.play();
      }

      await detector.ensureLoaded();
      setIsStreaming(true);
      pausedRef.current = false;
      setIsPaused(false);
      onStreamStateChange?.(true);
      onCameraEvent?.({
        category: 'camera',
        severity: 'info',
        title: isWorkspaceFeed
          ? `Streaming ${sourceLabel || cameraId}`
          : 'Live Camera Connected',
        detail: 'TensorFlow.js COCO-SSD + ByteTrack ROI + /ws/state backend sync active.',
      });

      const tracker = new ByteTracker();
      const roiAnalyzer = new QueueROIAnalyzer();
      const densityEst = new DensityEstimator();
      const stateEst = new QueueStateEstimator();
      const uncEngine = new UncertaintyEngine();
      const decEngine = new AdaptiveDecisionEngine();
      const social = new SocialDistancingAnalyzer();
      const startedAt = Date.now();
      let busy = false;
      let droppedFrames = 0;

      timerRef.current = window.setInterval(async () => {
        if (pausedRef.current || !videoRef.current || videoRef.current.readyState < 2) {
          return;
        }
        if (busy) {
          droppedFrames += 1;
          return;
        }
        busy = true;
        try {
          const curRoi = roiRef.current;
          const curOps = opsRef.current;
          const activeVid = videoRef.current;
          const w = activeVid.videoWidth || 640;
          const h = activeVid.videoHeight || 360;

          const det = await detector.detect(activeVid);
          const tTrack0 = performance.now();
          const tracks = tracker.update(det.detections);
          const trackingMs = Math.round((performance.now() - tTrack0) * 100) / 100;

          const roiSum = roiAnalyzer.analyzeFrame(tracks, w, h, curRoi);
          const rolesMap = new Map<number, PersonRole>();
          roiSum.members.forEach((m) => rolesMap.set(m.trackId, m.role));

          const centroids = tracks.map((t) => t.centroid);
          const { violations } = social.analyze(centroids);
          const dens = densityEst.estimate(
            tracks.map((t) => t.bbox),
            w * h * curRoi.waitingArea.w * curRoi.waitingArea.h
          );

          const offCanvas = document.createElement('canvas');
          offCanvas.width = w;
          offCanvas.height = h;
          offCanvas.getContext('2d')?.drawImage(activeVid, 0, 0, w, h);

          const diag = computeSceneDiagnostics(offCanvas);
          const elapsedMin = Math.max(0.05, (Date.now() - startedAt) / 60000);
          const qState = stateEst.estimate({
            tracks,
            roiSummary: roiSum,
            densityEstimate: dens,
            sceneDiagnostics: diag,
            elapsedMinutes: elapsedMin,
            waitingAreaNormalized: curRoi.waitingArea.w * curRoi.waitingArea.h,
            imageWidth: w,
            imageHeight: h,
          });
          const unc = uncEngine.estimate({
            queueState: qState,
            tracks,
            idSwitchesEstimated: tracker.getMetrics().idSwitchesEstimated,
          });
          const arr =
            qState.arrivalRatePerMin > 0
              ? qState.arrivalRatePerMin
              : (curOps.historicalArrivalRatePerMin ?? 0);
          const mmc = evaluateMMc({
            observedQueueCount: unc.calibratedCount,
            arrivalRate: arr,
            serviceRatePerCounter: curOps.serviceRatePerCounterPerMin,
            counters: curOps.activeCounters,
          });
          const dec = decEngine.evaluate({
            uncertainty: unc,
            arrivalRatePerMin: arr,
            ops: curOps,
          });
          const annotated = annotateQueueFrame({
            source: offCanvas,
            width: w,
            height: h,
            tracks,
            rolesByTrackId: rolesMap,
            roi: curRoi,
            violations,
            centroids,
            calibratedCount: unc.calibratedCount,
            intervalLow: unc.intervalLow,
            intervalHigh: unc.intervalHigh,
            waitTimeMin: mmc.stateConditionedWqMin,
            decisionSummary: dec.actionTitle,
          });

          const trackedEntities: TrackedEntitySnapshot[] = tracks.map((t) => {
            const m = roiSum.members.find((item) => item.trackId === t.trackId);
            return {
              trackId: t.trackId,
              nx: Math.max(0, Math.min(1, t.centroid[0] / Math.max(1, w))),
              ny: Math.max(0, Math.min(1, t.centroid[1] / Math.max(1, h))),
              vx: t.vx,
              vy: t.vy,
              role: m?.role ?? 'waiting',
              laneIndex: m?.laneIndex ?? 0,
              score: t.score,
              recoveredLowConf: t.recoveredLowConf,
            };
          });

          const fps = Math.round((1000 / Math.max(1, det.inferenceMs)) * 10) / 10;
          const resStr = `${w}x${h}`;

          // Publish anonymous tracks to authoritative backend over /ws/state
          ingestRef.current?.({
            cameraId,
            clientFrameSeq: clientSeqRef.current++,
            timestampIso: new Date().toISOString(),
            sourceType,
            streamStatus: 'streaming',
            hasTemporalHistory: true,
            elapsedMinutes: elapsedMin,
            imageWidth: w,
            imageHeight: h,
            detectionMs: Math.round(det.inferenceMs * 10) / 10,
            trackingMs,
            captureFps: fps,
            droppedFrames,
            sceneDiagnostics: diag,
            tracks: tracks.map((t) => ({
              trackId: t.trackId,
              bbox: t.bbox,
              centroid: t.centroid,
              score: t.score,
              vx: t.vx,
              vy: t.vy,
              age: t.age,
              hits: t.hits,
              timeSinceUpdate: t.timeSinceUpdate,
              state: t.state,
              recoveredLowConf: t.recoveredLowConf,
              firstSeenFrame: t.firstSeenFrame,
              lastSeenFrame: t.lastSeenFrame,
            })),
          });

          const snap: LiveCameraSnapshot = {
            annotatedImage: annotated,
            rawVisible: qState.totalVisibleCount,
            waitingCount: qState.queueCount,
            beingServedCount: qState.beingServedCount,
            walkingThroughCount: qState.walkingThroughCount,
            calibratedCount: unc.calibratedCount,
            intervalLow: unc.intervalLow,
            intervalHigh: unc.intervalHigh,
            reliabilityScore: unc.reliabilityScore,
            visibilityCondition: unc.visibilityCondition,
            waitTimeMin: mmc.stateConditionedWqMin,
            arrivalRatePerMin: arr,
            policyTier: dec.policyTier,
            decisionTitle: dec.actionTitle,
            recommendedCounters: dec.recommendedCounters,
            inferenceMs: Math.round(det.inferenceMs * 10) / 10,
            fps,
            resolution: resStr,
            trackedEntities,
          };

          setLivePreview(annotated);
          setLatestSnapshot(snap);
          setLiveStats({
            fps,
            latencyMs: snap.inferenceMs,
            resolution: resStr,
            queue: unc.calibratedCount,
            served: qState.beingServedCount,
            interval: `[${unc.intervalLow}, ${unc.intervalHigh}]`,
            reliability: `${Math.round(unc.reliabilityScore * 100)}% (${unc.visibilityCondition})`,
          });

          onLiveResult(snap);
        } finally {
          busy = false;
        }
      }, 380);
    } catch (err) {
      const msg = `Stream start failed: ${err instanceof Error ? err.message : String(err)}`;
      setCameraError(msg);
      onCameraEvent?.({
        category: 'camera',
        severity: 'critical',
        title: 'Stream Interrupted',
        detail: msg,
      });
      stopStream();
    }
  };

  const togglePause = () => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setIsPaused(next);
    if (videoRef.current && isWorkspaceFeed) {
      if (next) videoRef.current.pause();
      else void videoRef.current.play();
    }
    onCameraEvent?.({
      category: 'camera',
      severity: 'info',
      title: next ? 'Live Inference Paused' : 'Live Inference Resumed',
      detail: next
        ? 'Frame updates paused while keeping video source open.'
        : 'Resumed ByteTrack + ROI analysis.',
    });
  };

  const toggleFullscreen = async () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      await stageRef.current.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {!isStreaming ? (
            <button type="button" className="btn-primary" onClick={startStream}>
              <Video size={15} /> {isWorkspaceFeed ? 'Start Live Feed' : 'Connect Camera'}
            </button>
          ) : (
            <>
              <button type="button" className="btn-danger" onClick={stopStream}>
                <VideoOff size={15} /> Stop Stream
              </button>
              <button type="button" className="btn-secondary" onClick={togglePause}>
                {isPaused ? <Play size={14} /> : <Pause size={14} />}
                {isPaused ? 'Resume' : 'Pause'}
              </button>
            </>
          )}
          {cameraError && (
            <button type="button" className="btn-secondary" onClick={startStream}>
              <RefreshCw size={14} /> Retry Connection
            </button>
          )}
          {onCaptureSnapshot && (
            <button
              type="button"
              className="btn-secondary"
              disabled={!latestSnapshot}
              onClick={() => {
                if (!latestSnapshot) return;
                onCaptureSnapshot(latestSnapshot);
                setCaptureNotice('Live stream snapshot persisted to SQLite & Session History.');
              }}
            >
              <BookmarkPlus size={14} /> Log Snapshot
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={toggleFullscreen}
            title="Toggle Fullscreen Stage"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
        </div>

        {!isWorkspaceFeed && devices.length > 0 && (
          <select
            aria-label="Camera device selection"
            className="select-control"
            style={{ width: 'auto', minWidth: 180 }}
            value={selectedDeviceId}
            disabled={isStreaming}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
          >
            {devices.map((d, idx) => (
              <option key={d.deviceId || idx} value={d.deviceId}>
                {d.label || `Camera Input ${idx + 1}`}
              </option>
            ))}
          </select>
        )}
      </div>

      {liveStats && (
        <div
          style={{
            display: 'flex',
            gap: 14,
            flexWrap: 'wrap',
            fontSize: 12.5,
            color: 'var(--text-secondary)',
          }}
        >
          <span className="mono-num">
            Waiting: {liveStats.queue.toFixed(1)} {liveStats.interval}
          </span>
          <span>·</span>
          <span className="mono-num">Served: {liveStats.served}</span>
          <span>·</span>
          <span className="mono-num">Res: {liveStats.resolution}</span>
          <span>·</span>
          <span className="mono-num">Reliability: {liveStats.reliability}</span>
          <span>·</span>
          <span className="mono-num">
            {liveStats.fps} FPS ({liveStats.latencyMs} ms)
          </span>
        </div>
      )}

      {cameraError && <div className="notice-box err">{cameraError}</div>}
      {captureNotice && <div className="notice-box ok">{captureNotice}</div>}

      <video
        ref={videoRef}
        style={{ display: 'none' }}
        muted
        playsInline
        crossOrigin="anonymous"
      />

      <div ref={stageRef} className="media-stage">
        {livePreview ? (
          <img src={livePreview} alt="Live camera queue tracking feed" />
        ) : (
          <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            {isWorkspaceFeed
              ? `Click "Start Live Feed" to stream ${sourceLabel || streamUrl} through TensorFlow.js COCO-SSD + ByteTrack + /ws/state.`
              : 'Connect a live webcam to run ByteTrack + ROI queue estimation in real time.'}
          </span>
        )}
      </div>
    </div>
  );
};
