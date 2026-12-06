import { ERROR_MESSAGES } from '../config/constants';
import { getAppConfig } from '../config/settings';
import { ByteTracker, type Track } from '../core/byteTracker';
import { DensityEstimator } from '../core/densityEstimator';
import { FlowAnalyzer } from '../core/flowAnalyzer';
import { HeatmapGenerator } from '../core/heatmapGenerator';
import { PeopleDetector, type Centroid } from '../core/peopleDetector';
import {
  DEFAULT_ROI_CONFIG,
  QueueROIAnalyzer,
  type PersonRole,
  type QueueROIConfig,
} from '../core/queueRoi';
import {
  computeSceneDiagnostics,
  QueueStateEstimator,
  type QueueStateEstimate,
} from '../core/queueStateEstimator';
import { SocialDistancingAnalyzer } from '../core/socialDistancing';
import { generateCongestionForecast } from '../research/congestionForecaster';
import { AdaptiveDecisionEngine } from '../research/decisionEngine';
import {
  DEFAULT_OPERATIONAL_INPUTS,
  type OperationalInputs,
} from '../research/operationalConfig';
import { evaluateMM1, evaluateMMc } from '../research/queueingTheory';
import { UncertaintyEngine } from '../research/uncertaintyEngine';
import { AnalyticsGenerator } from '../utils/analyticsGenerator';
import { formatMetrics } from '../utils/formatters';
import { annotateQueueFrame } from '../utils/imageUtils';
import type { AnalysisOutput } from './imageProcessor';
import { QueueAnalyzerService } from './queueAnalyzer';

function waitForEvent(
  el: HTMLVideoElement,
  event: string,
  timeoutMs = 5000
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);

    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error(ERROR_MESSAGES.VIDEO_READ_ERROR));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      el.removeEventListener(event, onEvent);
      el.removeEventListener('error', onError);
    };

    el.addEventListener(event, onEvent);
    el.addEventListener('error', onError);
  });
}

export class VideoProcessorService {
  private densityEstimator = new DensityEstimator();
  private stateEstimator = new QueueStateEstimator();
  private uncertaintyEngine = new UncertaintyEngine();
  private decisionEngine = new AdaptiveDecisionEngine();

  constructor(
    private detector: PeopleDetector,
    private socialAnalyzer: SocialDistancingAnalyzer,
    private heatmapGen: HeatmapGenerator,
    private flowAnalyzer: FlowAnalyzer,
    private queueAnalyzer: QueueAnalyzerService,
    private analyticsGen: AnalyticsGenerator
  ) {}

  async process(
    file: File,
    queueType: string,
    showAnalytics: boolean,
    onProgress?: (status: string) => void,
    roiConfig: QueueROIConfig = DEFAULT_ROI_CONFIG,
    opsConfig?: OperationalInputs
  ): Promise<AnalysisOutput> {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    try {
      video.src = url;
      await waitForEvent(video, 'loadeddata', 10000);

      const width = video.videoWidth;
      const height = video.videoHeight;
      const duration = video.duration;

      if (!width || !height || !Number.isFinite(duration) || duration <= 0) {
        return this.errorResult(ERROR_MESSAGES.VIDEO_READ_ERROR);
      }

      const ops =
        opsConfig ??
        DEFAULT_OPERATIONAL_INPUTS[queueType] ??
        DEFAULT_OPERATIONAL_INPUTS['College Office'];

      const config = getAppConfig();
      const sampleInterval = config.VIDEO_SAMPLE_INTERVAL;
      const assumedFps = 30;
      const totalEstimatedFrames = Math.max(
        1,
        Math.floor(duration * assumedFps)
      );

      const maxSamples = 25;
      const effectiveStep = Math.max(
        sampleInterval,
        Math.ceil(totalEstimatedFrames / maxSamples)
      );

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;

      const tracker = new ByteTracker();
      const roiAnalyzer = new QueueROIAnalyzer();

      const frameCounts: number[] = [];
      const frameIndices: number[] = [];
      const complianceScores: number[] = [];
      const inferenceTimesMs: number[] = [];
      const frameSeries: AnalysisOutput['frameSeries'] = [];

      let lastAnnotated: string | null = null;
      let lastCentroids: Centroid[] = [];
      let lastQueueState: QueueStateEstimate | null = null;
      let lastTracks: Track[] = [];

      const sampleIndices: number[] = [];
      for (let f = 0; f < totalEstimatedFrames; f += effectiveStep) {
        sampleIndices.push(f);
      }

      const roiAreaPx =
        width * height * roiConfig.waitingArea.w * roiConfig.waitingArea.h;

      for (let s = 0; s < sampleIndices.length; s++) {
        const frameIdx = sampleIndices[s];
        const targetTime = Math.min(duration - 0.05, frameIdx / assumedFps);
        onProgress?.(
          `Tracking frame ${s + 1} of ${sampleIndices.length} (ByteTrack + ROI)...`
        );

        if (Math.abs(video.currentTime - targetTime) > 0.01) {
          const seekPromise = waitForEvent(video, 'seeked', 5000);
          video.currentTime = Math.max(0, targetTime);
          await seekPromise;
        }

        ctx.drawImage(video, 0, 0, width, height);
        const detResult = await this.detector.detect(canvas);
        inferenceTimesMs.push(detResult.inferenceMs);

        const tracks = tracker.update(detResult.detections);
        const roiSummary = roiAnalyzer.analyzeFrame(
          tracks,
          width,
          height,
          roiConfig
        );

        const rolesByTrackId = new Map<number, PersonRole>();
        roiSummary.members.forEach((m) =>
          rolesByTrackId.set(m.trackId, m.role)
        );

        const allCentroids = tracks.map((t) => t.centroid);
        const { compliance, violations } =
          this.socialAnalyzer.analyze(allCentroids);

        const densityEstimate = this.densityEstimator.estimate(
          tracks.map((t) => t.bbox),
          roiAreaPx
        );
        const sceneDiagnostics = computeSceneDiagnostics(canvas);
        const elapsedMinutes = Math.max(0.05, targetTime / 60);

        const qState = this.stateEstimator.estimate({
          tracks,
          roiSummary,
          densityEstimate,
          sceneDiagnostics,
          elapsedMinutes,
          waitingAreaNormalized: roiConfig.waitingArea.w * roiConfig.waitingArea.h,
          imageWidth: width,
          imageHeight: height,
        });

        const unc = this.uncertaintyEngine.estimate({
          queueState: qState,
          tracks,
          idSwitchesEstimated: tracker.getMetrics().idSwitchesEstimated,
        });

        frameCounts.push(qState.queueCount);
        frameIndices.push(frameIdx);
        complianceScores.push(compliance);
        frameSeries.push({
          frameIdx,
          rawVisible: tracks.length,
          waitingCount: qState.queueCount,
          calibratedCount: unc.calibratedCount,
          intervalLow: unc.intervalLow,
          intervalHigh: unc.intervalHigh,
          compliance,
          occlusionLevel: qState.occlusionLevel,
        });

        const frameWait = evaluateMMc({
          observedQueueCount: unc.calibratedCount,
          arrivalRate:
            qState.arrivalRatePerMin > 0
              ? qState.arrivalRatePerMin
              : (ops.historicalArrivalRatePerMin ?? 0),
          serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
          counters: ops.activeCounters,
        }).stateConditionedWqMin;

        lastAnnotated = annotateQueueFrame({
          source: canvas,
          width,
          height,
          tracks,
          rolesByTrackId,
          roi: roiConfig,
          violations,
          centroids: allCentroids,
          calibratedCount: unc.calibratedCount,
          intervalLow: unc.intervalLow,
          intervalHigh: unc.intervalHigh,
          waitTimeMin: frameWait,
          decisionSummary: `Active IDs: ${tracks.length}`,
        });
        lastCentroids = allCentroids;
        lastQueueState = qState;
        lastTracks = tracks;
      }

      if (frameCounts.length === 0 || !lastQueueState) {
        return this.errorResult(ERROR_MESSAGES.NO_FRAMES);
      }

      const avgCount =
        frameCounts.reduce((a, b) => a + b, 0) / frameCounts.length;
      const maxCount = Math.max(...frameCounts);
      const minCount = Math.min(...frameCounts);
      const avgCompliance =
        complianceScores.reduce((a, b) => a + b, 0) / complianceScores.length;

      const { flowRate, flowDesc } =
        this.flowAnalyzer.calculateFlowRate(frameCounts);

      const uncertainty = this.uncertaintyEngine.estimate({
        queueState: lastQueueState,
        tracks: lastTracks,
        idSwitchesEstimated: tracker.getMetrics().idSwitchesEstimated,
      });

      const effectiveArrival =
        lastQueueState.arrivalRatePerMin > 0
          ? lastQueueState.arrivalRatePerMin
          : (ops.historicalArrivalRatePerMin ?? 0);

      const queueingMM1 = evaluateMM1({
        observedQueueCount: uncertainty.calibratedCount,
        arrivalRate: effectiveArrival,
        serviceRate: ops.serviceRatePerCounterPerMin,
      });

      const queueingMMc = evaluateMMc({
        observedQueueCount: uncertainty.calibratedCount,
        arrivalRate: effectiveArrival,
        serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
        counters: ops.activeCounters,
      });

      const congestionForecast = generateCongestionForecast({
        uncertainty,
        observedArrivalRatePerMin: effectiveArrival,
        ops,
        hasTemporalHistory: frameCounts.length >= 2,
      });

      const decision = this.decisionEngine.evaluate({
        uncertainty,
        arrivalRatePerMin: effectiveArrival,
        ops,
      });

      const waitTime = queueingMMc.stateConditionedWqMin;
      const { isPeak, recommendations } = this.queueAnalyzer.predictBestTime(
        queueType,
        Math.trunc(avgCount)
      );
      const alerts = this.queueAnalyzer.generateSmartAlerts(
        Math.trunc(avgCount),
        waitTime,
        avgCompliance,
        queueType
      );

      const metrics = formatMetrics({
        count: avgCount,
        waitTime,
        decisionText: decision.actionTitle,
        compliance: avgCompliance,
        isCompliant: avgCompliance > 70,
        violations: [],
        isPeak,
        timeRecommendations: recommendations,
        alerts,
        isVideo: true,
        maxCount,
        minCount,
        framesAnalyzed: frameCounts.length,
        flowRate,
        flowDesc,
      });

      let charts: string | null = null;
      let heatmap: string | null = null;
      if (showAnalytics) {
        charts = this.analyticsGen.createVideoAnalytics(
          frameIndices,
          frameCounts,
          complianceScores,
          avgCount,
          maxCount,
          flowRate
        );
        if (lastCentroids.length > 0 && lastAnnotated !== null) {
          heatmap = this.heatmapGen.generate(width, height, lastCentroids);
        }
      }

      const avgInferenceMs =
        inferenceTimesMs.reduce((a, b) => a + b, 0) /
        Math.max(1, inferenceTimesMs.length);

      const trackedEntities = lastTracks.map((t) => {
        const m = lastQueueState.roiSummary.members.find(
          (item) => item.trackId === t.trackId
        );
        return {
          trackId: t.trackId,
          nx: Math.max(0, Math.min(1, t.centroid[0] / Math.max(1, width))),
          ny: Math.max(0, Math.min(1, t.centroid[1] / Math.max(1, height))),
          vx: t.vx,
          vy: t.vy,
          role: m?.role ?? ('waiting' as PersonRole),
          laneIndex: m?.laneIndex ?? 0,
          score: t.score,
          recoveredLowConf: t.recoveredLowConf,
        };
      });

      return {
        isVideo: true,
        annotatedImage: lastAnnotated,
        metrics,
        charts,
        heatmap,
        queueState: lastQueueState,
        uncertainty,
        queueingMM1,
        queueingMMc,
        congestionForecast,
        decision,
        inferenceFps: Math.round((1000 / Math.max(0.1, avgInferenceMs)) * 10) / 10,
        avgInferenceMs: Math.round(avgInferenceMs * 10) / 10,
        frameDimensions: { width, height },
        trackedEntities,
        rawTracks: lastTracks,
        sceneDiagnostics: lastQueueState.sceneDiagnostics,
        frameSeries,
        error: null,
      };
    } catch {
      return this.errorResult(ERROR_MESSAGES.VIDEO_READ_ERROR);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private errorResult(message: string): AnalysisOutput {
    return {
      isVideo: true,
      annotatedImage: null,
      metrics: message,
      charts: null,
      heatmap: null,
      queueState: null,
      uncertainty: null,
      queueingMM1: null,
      queueingMMc: null,
      congestionForecast: null,
      decision: null,
      inferenceFps: 0,
      avgInferenceMs: 0,
      frameSeries: [],
      error: message,
    };
  }
}
