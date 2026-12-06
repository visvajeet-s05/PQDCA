import type { CustomerRole } from '../../shared/operationalContract';
import { ERROR_MESSAGES } from '../config/constants';
import { ByteTracker, type Track } from '../core/byteTracker';
import { DensityEstimator } from '../core/densityEstimator';
import { HeatmapGenerator } from '../core/heatmapGenerator';
import { PeopleDetector } from '../core/peopleDetector';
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
  type SceneDiagnostics,
} from '../core/queueStateEstimator';
import { SocialDistancingAnalyzer } from '../core/socialDistancing';
import {
  generateCongestionForecast,
  type CongestionForecastReport,
} from '../research/congestionForecaster';
import {
  AdaptiveDecisionEngine,
  type DecisionRecommendation,
} from '../research/decisionEngine';
import {
  DEFAULT_OPERATIONAL_INPUTS,
  type OperationalInputs,
} from '../research/operationalConfig';
import { evaluateMM1, evaluateMMc, type QueueingModelOutput } from '../research/queueingTheory';
import {
  UncertaintyEngine,
  type UncertaintyEstimate,
} from '../research/uncertaintyEngine';
import { AnalyticsGenerator } from '../utils/analyticsGenerator';
import { formatMetrics } from '../utils/formatters';
import { annotateQueueFrame } from '../utils/imageUtils';
import { QueueAnalyzerService } from './queueAnalyzer';

export interface TrackedEntitySnapshot {
  trackId: number;
  nx: number;
  ny: number;
  vx: number;
  vy: number;
  role: PersonRole | CustomerRole;
  laneIndex: number;
  score: number;
  recoveredLowConf: boolean;
  dwellSec?: number;
}

export interface AnalysisOutput {
  isVideo: boolean;
  annotatedImage: string | null;
  metrics: string;
  charts: string | null;
  heatmap: string | null;
  queueState: QueueStateEstimate | null;
  uncertainty: UncertaintyEstimate | null;
  queueingMM1: QueueingModelOutput | null;
  queueingMMc: QueueingModelOutput | null;
  congestionForecast: CongestionForecastReport | null;
  decision: DecisionRecommendation | null;
  inferenceFps: number;
  avgInferenceMs: number;
  frameDimensions?: { width: number; height: number };
  trackedEntities?: TrackedEntitySnapshot[];
  rawTracks?: Track[];
  sceneDiagnostics?: SceneDiagnostics;
  frameSeries: Array<{
    frameIdx: number;
    rawVisible: number;
    waitingCount: number;
    calibratedCount: number;
    intervalLow: number;
    intervalHigh: number;
    compliance: number;
    occlusionLevel: number;
  }>;
  error: string | null;
}

function loadImageFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(ERROR_MESSAGES.READ_ERROR));
    };
    img.src = url;
  });
}

export class ImageProcessorService {
  private densityEstimator = new DensityEstimator();
  private stateEstimator = new QueueStateEstimator();
  private uncertaintyEngine = new UncertaintyEngine();
  private decisionEngine = new AdaptiveDecisionEngine();

  constructor(
    private detector: PeopleDetector,
    private socialAnalyzer: SocialDistancingAnalyzer,
    private heatmapGen: HeatmapGenerator,
    private queueAnalyzer: QueueAnalyzerService,
    private analyticsGen: AnalyticsGenerator
  ) {}

  async process(
    file: File,
    queueType: string,
    showAnalytics: boolean,
    roiConfig: QueueROIConfig = DEFAULT_ROI_CONFIG,
    opsConfig?: OperationalInputs
  ): Promise<AnalysisOutput> {
    let img: HTMLImageElement;
    try {
      img = await loadImageFile(file);
    } catch {
      return this.errorResult(ERROR_MESSAGES.READ_ERROR);
    }

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const ops = opsConfig ?? DEFAULT_OPERATIONAL_INPUTS[queueType] ?? DEFAULT_OPERATIONAL_INPUTS['College Office'];

    const detResult = await this.detector.detect(img);
    const tracker = new ByteTracker();
    const tracks = tracker.update(detResult.detections);

    const roiAnalyzer = new QueueROIAnalyzer();
    const roiSummary = roiAnalyzer.analyzeFrame(tracks, width, height, roiConfig);

    const rolesByTrackId = new Map<number, PersonRole>();
    roiSummary.members.forEach((m) => rolesByTrackId.set(m.trackId, m.role));

    const waitingCentroids = tracks
      .filter((t) => (rolesByTrackId.get(t.trackId) ?? 'waiting') === 'waiting')
      .map((t) => t.centroid);
    const allCentroids = tracks.map((t) => t.centroid);

    const { isCompliant, compliance, violations } =
      this.socialAnalyzer.analyze(allCentroids);

    const roiAreaPx =
      width * height * roiConfig.waitingArea.w * roiConfig.waitingArea.h;
    const densityEstimate = this.densityEstimator.estimate(
      tracks.map((t) => t.bbox),
      roiAreaPx
    );

    const sceneDiagnostics = computeSceneDiagnostics(img);
    const queueState = this.stateEstimator.estimate({
      tracks,
      roiSummary,
      densityEstimate,
      sceneDiagnostics,
      elapsedMinutes: 0,
      waitingAreaNormalized: roiConfig.waitingArea.w * roiConfig.waitingArea.h,
      imageWidth: width,
      imageHeight: height,
    });

    const uncertainty = this.uncertaintyEngine.estimate({
      queueState,
      tracks,
      idSwitchesEstimated: tracker.getMetrics().idSwitchesEstimated,
    });

    const effectiveArrival =
      ops.historicalArrivalRatePerMin ?? 0;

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
      hasTemporalHistory: false, // Isolated static image cannot extrapolate multi-step temporal flow
    });

    const decision = this.decisionEngine.evaluate({
      uncertainty,
      arrivalRatePerMin: effectiveArrival,
      ops,
    });

    const waitTime = queueingMMc.stateConditionedWqMin;
    const { isPeak, recommendations } = this.queueAnalyzer.predictBestTime(
      queueType,
      Math.round(uncertainty.calibratedCount)
    );
    const alerts = this.queueAnalyzer.generateSmartAlerts(
      Math.round(uncertainty.calibratedCount),
      waitTime,
      compliance,
      queueType
    );

    const annotatedImage = annotateQueueFrame({
      source: img,
      width,
      height,
      tracks,
      rolesByTrackId,
      roi: roiConfig,
      violations,
      centroids: allCentroids,
      calibratedCount: uncertainty.calibratedCount,
      intervalLow: uncertainty.intervalLow,
      intervalHigh: uncertainty.intervalHigh,
      waitTimeMin: waitTime,
      decisionSummary: decision.actionTitle,
    });

    const metrics = formatMetrics({
      count: uncertainty.calibratedCount,
      waitTime,
      decisionText: decision.actionTitle,
      compliance,
      isCompliant,
      violations,
      isPeak,
      timeRecommendations: recommendations,
      alerts,
      isVideo: false,
    });

    let charts: string | null = null;
    let heatmap: string | null = null;
    if (showAnalytics && tracks.length > 0) {
      charts = this.analyticsGen.createImageAnalytics(
        uncertainty.calibratedCount,
        compliance,
        waitTime
      );
      heatmap = this.heatmapGen.generate(
        width,
        height,
        waitingCentroids.length > 0 ? waitingCentroids : allCentroids
      );
    }

    const trackedEntities: TrackedEntitySnapshot[] = tracks.map((t) => {
      const m = roiSummary.members.find((item) => item.trackId === t.trackId);
      return {
        trackId: t.trackId,
        nx: Math.max(0, Math.min(1, t.centroid[0] / Math.max(1, width))),
        ny: Math.max(0, Math.min(1, t.centroid[1] / Math.max(1, height))),
        vx: t.vx,
        vy: t.vy,
        role: m?.role ?? 'waiting',
        laneIndex: m?.laneIndex ?? 0,
        score: t.score,
        recoveredLowConf: t.recoveredLowConf,
      };
    });

    return {
      isVideo: false,
      annotatedImage,
      metrics,
      charts,
      heatmap,
      queueState,
      uncertainty,
      queueingMM1,
      queueingMMc,
      congestionForecast,
      decision,
      inferenceFps: Math.round((1000 / detResult.inferenceMs) * 10) / 10,
      avgInferenceMs: Math.round(detResult.inferenceMs * 10) / 10,
      frameDimensions: { width, height },
      trackedEntities,
      rawTracks: tracks,
      sceneDiagnostics,
      frameSeries: [
        {
          frameIdx: 0,
          rawVisible: tracks.length,
          waitingCount: queueState.queueCount,
          calibratedCount: uncertainty.calibratedCount,
          intervalLow: uncertainty.intervalLow,
          intervalHigh: uncertainty.intervalHigh,
          compliance,
          occlusionLevel: queueState.occlusionLevel,
        },
      ],
      error: null,
    };
  }

  private errorResult(message: string): AnalysisOutput {
    return {
      isVideo: false,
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
