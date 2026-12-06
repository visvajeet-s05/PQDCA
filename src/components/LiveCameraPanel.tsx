import React, { useEffect, useRef, useState } from 'react';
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
import { annotateQueueFrame } from '../utils/imageUtils';

interface LiveCameraPanelProps {
  detector: PeopleDetector;
  roiConfig: QueueROIConfig;
  ops: OperationalInputs;
  onLiveResult: (snapshot: {
    annotatedImage: string;
    waitingCount: number;
    calibratedCount: number;
    intervalLow: number;
    intervalHigh: number;
    reliabilityScore: number;
    visibilityCondition: string;
    waitTimeMin: number;
    decisionTitle: string;
    fps: number;
  }) => void;
}

export const LiveCameraPanel: React.FC<LiveCameraPanelProps> = ({
  detector,
  roiConfig,
  ops,
  onLiveResult,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [livePreview, setLivePreview] = useState<string | null>(null);
  const [liveStats, setLiveStats] = useState<{
    fps: number;
    queue: number;
    interval: string;
    reliability: string;
  } | null>(null);

  const stopStream = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsStreaming(false);
  };

  useEffect(() => {
    return () => stopStream();
  }, []);

  const startStream = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Camera API unavailable in this browser context. Use Image or Video upload instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      await detector.ensureLoaded();
      setIsStreaming(true);

      const tracker = new ByteTracker();
      const roiAnalyzer = new QueueROIAnalyzer();
      const densityEst = new DensityEstimator();
      const stateEst = new QueueStateEstimator();
      const uncEngine = new UncertaintyEngine();
      const decEngine = new AdaptiveDecisionEngine();
      const social = new SocialDistancingAnalyzer();
      const startedAt = Date.now();
      let busy = false;

      timerRef.current = window.setInterval(async () => {
        if (busy || !videoRef.current || videoRef.current.readyState < 2) return;
        busy = true;
        try {
          const vid = videoRef.current;
          const w = vid.videoWidth || 640;
          const h = vid.videoHeight || 480;
          const det = await detector.detect(vid);
          const tracks = tracker.update(det.detections);
          const roiSum = roiAnalyzer.analyzeFrame(tracks, w, h, roiConfig);
          const rolesMap = new Map<number, PersonRole>();
          roiSum.members.forEach((m) => rolesMap.set(m.trackId, m.role));

          const centroids = tracks.map((t) => t.centroid);
          const { violations } = social.analyze(centroids);
          const dens = densityEst.estimate(
            tracks.map((t) => t.bbox),
            w * h * roiConfig.waitingArea.w * roiConfig.waitingArea.h
          );

          const offCanvas = document.createElement('canvas');
          offCanvas.width = w;
          offCanvas.height = h;
          offCanvas.getContext('2d')?.drawImage(vid, 0, 0, w, h);

          const diag = computeSceneDiagnostics(offCanvas);
          const elapsedMin = Math.max(0.05, (Date.now() - startedAt) / 60000);
          const qState = stateEst.estimate({
            tracks,
            roiSummary: roiSum,
            densityEstimate: dens,
            sceneDiagnostics: diag,
            elapsedMinutes: elapsedMin,
            waitingAreaNormalized:
              roiConfig.waitingArea.w * roiConfig.waitingArea.h,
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
              : (ops.historicalArrivalRatePerMin ?? 0);
          const mmc = evaluateMMc({
            observedQueueCount: unc.calibratedCount,
            arrivalRate: arr,
            serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
            counters: ops.activeCounters,
          });
          const dec = decEngine.evaluate({
            uncertainty: unc,
            arrivalRatePerMin: arr,
            ops,
          });
          const annotated = annotateQueueFrame({
            source: offCanvas,
            width: w,
            height: h,
            tracks,
            rolesByTrackId: rolesMap,
            roi: roiConfig,
            violations,
            centroids,
            calibratedCount: unc.calibratedCount,
            intervalLow: unc.intervalLow,
            intervalHigh: unc.intervalHigh,
            waitTimeMin: mmc.stateConditionedWqMin,
            decisionSummary: dec.actionTitle,
          });

          const fps = Math.round((1000 / Math.max(1, det.inferenceMs)) * 10) / 10;
          setLivePreview(annotated);
          setLiveStats({
            fps,
            queue: unc.calibratedCount,
            interval: `[${unc.intervalLow}, ${unc.intervalHigh}]`,
            reliability: `${Math.round(unc.reliabilityScore * 100)}% (${unc.visibilityCondition})`,
          });

          onLiveResult({
            annotatedImage: annotated,
            waitingCount: qState.queueCount,
            calibratedCount: unc.calibratedCount,
            intervalLow: unc.intervalLow,
            intervalHigh: unc.intervalHigh,
            reliabilityScore: unc.reliabilityScore,
            visibilityCondition: unc.visibilityCondition,
            waitTimeMin: mmc.stateConditionedWqMin,
            decisionTitle: dec.actionTitle,
            fps,
          });
        } finally {
          busy = false;
        }
      }, 450);
    } catch (err) {
      setCameraError(
        `Camera access failed or disconnected: ${err instanceof Error ? err.message : String(err)}`
      );
      stopStream();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {!isStreaming ? (
          <button type="button" className="btn-primary" onClick={startStream}>
            Start Live Camera
          </button>
        ) : (
          <button type="button" className="btn-secondary" onClick={stopStream}>
            Stop Camera
          </button>
        )}
        {liveStats && (
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            <span className="mono-num">Queue: {liveStats.queue} {liveStats.interval}</span>
            {' · '}
            <span className="mono-num">Reliability: {liveStats.reliability}</span>
            {' · '}
            <span className="mono-num">{liveStats.fps} FPS</span>
          </div>
        )}
      </div>

      {cameraError && <div className="notice-box err">{cameraError}</div>}

      <video ref={videoRef} style={{ display: 'none' }} muted playsInline />

      <div className="media-stage">
        {livePreview ? (
          <img src={livePreview} alt="Live camera queue tracking feed" />
        ) : (
          <span style={{ color: '#94a3b8', fontSize: 13 }}>
            Start live camera to run ByteTrack + ROI queue estimation in real time
          </span>
        )}
      </div>
    </div>
  );
};
