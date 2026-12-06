import os from 'node:os';
import net from 'node:net';
import type {
  CameraConfigRecord,
  CounterOperationalState,
  CustomerRole,
  FrameIngestionPayload,
  OperationalEventRecord,
  OperatorRole,
  PersistedObservationRow,
  SourceType,
  StreamStatus,
  UnifiedOperationalState,
  UnifiedTrackedEntity,
} from '../shared/operationalContract.ts';
import type { Track } from '../src/core/byteTracker.ts';
import { DensityEstimator } from '../src/core/densityEstimator.ts';
import { QueueROIAnalyzer, type QueueROIConfig } from '../src/core/queueRoi.ts';
import {
  QueueStateEstimator,
  type SceneDiagnostics,
} from '../src/core/queueStateEstimator.ts';
import { generateCongestionForecast } from '../src/research/congestionForecaster.ts';
import { AdaptiveDecisionEngine } from '../src/research/decisionEngine.ts';
import {
  validateOperationalInputs,
  type OperationalInputs,
} from '../src/research/operationalConfig.ts';
import { evaluateMMc } from '../src/research/queueingTheory.ts';
import { UncertaintyEngine } from '../src/research/uncertaintyEngine.ts';
import {
  maskStreamCredentials,
  SmartPqtadaDatabase,
  type AuditLogRow,
  type ExperimentRunRow,
  type ModelVersionRow,
} from './database.ts';

const MUTATING_ROLES: ReadonlySet<OperatorRole> = new Set([
  'operator',
  'supervisor',
  'admin',
]);

const DEFAULT_SCENE_DIAGNOSTICS: SceneDiagnostics = {
  meanBrightness: 128,
  contrastStd: 45,
  blurScore: 24,
  lightingCondition: 'Normal',
  blurCondition: 'Sharp',
};

interface TrackLifecycle {
  firstSeenMs: number;
  lastRole: CustomerRole;
  serviceStartedMs: number | null;
}

export class AuthorizationError extends Error {
  readonly statusCode = 403;
}

export class ValidationError extends Error {
  readonly statusCode = 400;
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  const ipVersion = net.isIP(hostname);
  if (ipVersion === 4) {
    const parts = hostname.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 0) return true;
  } else if (ipVersion === 6) {
    if (
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    ) {
      return true;
    }
  }
  return false;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
}

export function validateRoiBounds(roi: QueueROIConfig): QueueROIConfig {
  const clampBox = (b: QueueROIConfig['waitingArea']) => {
    const x = clamp01(b.x);
    const y = clamp01(b.y);
    const w = Math.max(0.05, Math.min(1 - x, clamp01(b.w)));
    const h = Math.max(0.05, Math.min(1 - y, clamp01(b.h)));
    return { x, y, w, h };
  };

  return {
    waitingArea: clampBox(roi.waitingArea),
    serviceArea: clampBox(roi.serviceArea),
    entranceLine: {
      x1: clamp01(roi.entranceLine.x1),
      y1: clamp01(roi.entranceLine.y1),
      x2: clamp01(roi.entranceLine.x2),
      y2: clamp01(roi.entranceLine.y2),
    },
    exitLine: {
      x1: clamp01(roi.exitLine.x1),
      y1: clamp01(roi.exitLine.y1),
      x2: clamp01(roi.exitLine.x2),
      y2: clamp01(roi.exitLine.y2),
    },
    laneCount: Math.max(1, Math.min(6, Math.round(roi.laneCount || 1))),
    enabled: Boolean(roi.enabled),
  };
}

export class OperationalEngine {
  private readonly db: SmartPqtadaDatabase;
  private readonly densityEstimator = new DensityEstimator();
  private readonly queueStateEstimator = new QueueStateEstimator();
  private readonly uncertaintyEngine = new UncertaintyEngine();
  private readonly decisionEngine = new AdaptiveDecisionEngine();

  private readonly roiAnalyzers = new Map<string, QueueROIAnalyzer>();
  private readonly lastClientSeqByCamera = new Map<string, number>();
  private readonly trackLifecycles = new Map<string, Map<number, TrackLifecycle>>();
  private readonly rollingCounts: number[] = [];
  private readonly rollingArrivals: number[] = [];
  private readonly startedAtMs = Date.now();

  private sequenceNumber = 0;
  private render3dFps = 0;
  private wsClientCount = 0;
  private staleThresholdMs = 8000;
  private lastPersistedObservationMs = 0;
  private lastRecId = 'rec-init-0';
  private lastRecStatus: 'pending' | 'approved' | 'rejected' | 'modified' = 'pending';
  private currentState: UnifiedOperationalState;

  constructor(db: SmartPqtadaDatabase) {
    this.db = db;
    const ops = this.db.getOpsInputs();
    const camId = this.db.getActiveCameraId();
    const cam = this.db.getCamera(camId) ?? this.db.listCameras()[0];
    this.currentState = this.buildStandbyState(cam, ops);
  }

  setWsClientCount(count: number): void {
    this.wsClientCount = Math.max(0, count);
    this.currentState.systemHealth.wsClients = this.wsClientCount;
  }

  updateRender3dFps(fps: number): void {
    if (Number.isFinite(fps) && fps >= 0 && fps <= 240) {
      this.render3dFps = Math.round(fps * 10) / 10;
      this.currentState.fps.render3d = this.render3dFps;
    }
  }

  private getModelsSummary(): { detector: string; predictor: string } {
    const models = this.db.listModelVersions();
    const det = models.find((m) => m.stage === 'vision' && m.active);
    const pred = models.find((m) => m.stage === 'prediction' && m.active);
    return {
      detector: det ? `${det.name} (${det.version})` : 'COCO-SSD lite_mobilenet_v2',
      predictor: pred ? `${pred.name} (${pred.version})` : 'Hybrid M/M/c + NEX-CP v2.0',
    };
  }

  private buildCounters(
    ops: OperationalInputs,
    waitingCount: number,
    beingServedCount: number,
    recommendedCounters: number
  ): CounterOperationalState[] {
    const totalSlots = Math.max(ops.activeCounters, ops.maxCounters, recommendedCounters);
    const perCounterShare =
      ops.activeCounters > 0
        ? Math.ceil((waitingCount + beingServedCount) / ops.activeCounters)
        : waitingCount;

    const arr: CounterOperationalState[] = [];
    for (let i = 1; i <= totalSlots; i++) {
      const isActive = i <= ops.activeCounters;
      const isRecommendedOpen = !isActive && i <= recommendedCounters;
      const status: CounterOperationalState['status'] = isActive
        ? 'active'
        : isRecommendedOpen
          ? 'recommended_open'
          : 'inactive';
      const utilizationPct = isActive
        ? Math.min(
            100,
            Math.round(
              ((beingServedCount > 0 ? beingServedCount / ops.activeCounters : 0.3) +
                waitingCount / Math.max(1, ops.activeCounters * 4)) *
                75
            )
          )
        : 0;

      arr.push({
        counterId: `counter-${i}`,
        index: i,
        status,
        utilizationPct,
        assignedQueueLoad: isActive ? perCounterShare : 0,
        serviceRatePerMin: ops.serviceRatePerCounterPerMin,
        staffAssigned: isActive || i <= ops.availableStaff,
      });
    }
    return arr;
  }

  private buildStandbyState(
    cam: CameraConfigRecord,
    ops: OperationalInputs
  ): UnifiedOperationalState {
    const nowIso = new Date().toISOString();
    const models = this.getModelsSummary();
    const arrivalRate = ops.historicalArrivalRatePerMin ?? 0;
    const mmc = evaluateMMc({
      observedQueueCount: 0,
      arrivalRate,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: ops.activeCounters,
    });
    const dummyUncertainty = {
      rawObservedCount: 0,
      calibratedCount: 0,
      intervalLow: 0,
      intervalHigh: 0,
      intervalWidth: 0,
      nominalCoverage: 0.9,
      reliabilityScore: 1,
      visibilityCondition: 'Clear' as const,
      isReliableForDecision: true,
      breakdown: {
        overlapOcclusion: 0,
        lowConfidenceRatio: 0,
        trackingInstability: 0,
        sceneDegradation: 0,
      },
      explanation: 'Standby — waiting for incoming video or webcam frames.',
    };
    const rec = this.decisionEngine.evaluate({
      uncertainty: dummyUncertainty,
      arrivalRatePerMin: arrivalRate,
      ops,
    });

    return {
      eventId: 'evt-standby-0',
      cameraId: cam.id,
      cameraName: cam.name,
      timestampIso: nowIso,
      sequenceNumber: this.sequenceNumber,
      freshnessMs: 0,
      sourceType: cam.sourceType,
      streamStatus: cam.status,
      resolution: null,
      fps: {
        capture: 0,
        processing: 0,
        render3d: this.render3dFps,
      },
      latencyMs: {
        detection: 0,
        tracking: 0,
        queueState: 0,
        prediction: 0,
        endToEnd: 0,
      },
      droppedFrames: 0,
      queueState: {
        waitingCount: 0,
        beingServedCount: 0,
        enteringCount: 0,
        exitingCount: 0,
        walkingThroughCount: 0,
        unknownCount: 0,
        totalVisibleCount: 0,
        calibratedCount: 0,
        arrivalCount: 0,
        departureCount: 0,
        serviceCompletionCount: 0,
        queueGrowth: 0,
        arrivalRatePerMin: 0,
        departureRatePerMin: 0,
        avgDwellTimeSec: 0,
        occupancyPct: 0,
        queueLengthMeters: 0,
        queueDensityPerSqM: 0,
        occlusionLevel: 0,
        observationQuality: 1,
        sceneDiagnostics: DEFAULT_SCENE_DIAGNOSTICS,
      },
      tracks: [],
      counters: this.buildCounters(ops, 0, 0, rec.recommendedCounters),
      ops,
      roiConfig: cam.roiConfig,
      prediction: {
        waitTimeMin: Math.round(mmc.stateConditionedWqMin * 10) / 10,
        waitLowMin: 0,
        waitHighMin: Math.round(mmc.stateConditionedWqMin * 1.2 * 10) / 10,
        utilizationRho: Math.round(mmc.utilizationRho * 1000) / 1000,
        erlangCDelayProb: Math.round(mmc.delayProbabilityErlangC * 1000) / 1000,
        modelVersion: models.predictor,
        reliabilityStatus: 'Standby (No active frames)',
        currentCongestion: 'Normal',
        predictedPeakCongestion: 'Normal',
        timeToCriticalMinutes: null,
        expectedGrowthPer10Min: 0,
        isTemporalContextAvailable: false,
        temporalWarning: 'Start a camera stream or analyze video media to compute live temporal forecasts.',
        horizons: [],
        earlyWarningAlerts: [],
        distributionShiftDetected: false,
        distributionShiftDetail: 'Insufficient streaming history for shift comparison.',
      },
      uncertainty: {
        intervalLow: 0,
        intervalHigh: 0,
        intervalWidth: 0,
        empiricalCoverage: 0.9,
        calibrationError: 0,
        reliabilityScore: 1,
        visibilityCondition: 'Clear',
        policyTier: rec.policyTier,
        isReliableForDecision: true,
        explanation: dummyUncertainty.explanation,
        breakdown: dummyUncertainty.breakdown,
      },
      recommendation: {
        id: this.lastRecId,
        status: this.lastRecStatus,
        recommendedCounters: rec.recommendedCounters,
        currentCounters: rec.currentCounters,
        policyTier: rec.policyTier,
        confidenceLabel: rec.confidenceLabel,
        actionTitle: rec.actionTitle,
        explanation: rec.explanation,
        requiresAdminApproval: rec.requiresAdminApproval,
        waitReductionMin: rec.estimatedImpact.waitReductionMin,
        additionalHourlyCost: rec.estimatedImpact.additionalHourlyCost,
        riskReductionPct: rec.estimatedImpact.riskReductionPct,
        candidates: rec.candidates,
        comparisonMethods: rec.comparisonMethods,
      },
      systemHealth: this.buildSystemHealth('standby', nowIso),
    };
  }

  private buildSystemHealth(
    streamStatus: StreamStatus,
    timestampIso: string
  ): UnifiedOperationalState['systemHealth'] {
    const models = this.getModelsSummary();
    const freshnessMs = Math.max(0, Date.now() - Date.parse(timestampIso));
    const isStale = streamStatus === 'streaming' && freshnessMs > this.staleThresholdMs;
    const mem = process.memoryUsage();
    const load1m = os.loadavg()[0] ?? 0;

    return {
      dbConnected: true,
      wsClients: this.wsClientCount,
      serverUptimeSec: Math.round((Date.now() - this.startedAtMs) / 1000),
      memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      cpuLoad1m: Math.round(load1m * 100) / 100,
      staleThresholdMs: this.staleThresholdMs,
      isStale,
      activeDetectorModel: models.detector,
      activePredictorModel: models.predictor,
    };
  }

  getCurrentState(): UnifiedOperationalState {
    const freshnessMs = Math.max(
      0,
      Date.now() - Date.parse(this.currentState.timestampIso)
    );
    const isStale =
      this.currentState.streamStatus === 'streaming' &&
      freshnessMs > this.staleThresholdMs;

    return {
      ...this.currentState,
      freshnessMs,
      systemHealth: {
        ...this.currentState.systemHealth,
        wsClients: this.wsClientCount,
        serverUptimeSec: Math.round((Date.now() - this.startedAtMs) / 1000),
        memoryRssMb:
          Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
        cpuLoad1m: Math.round((os.loadavg()[0] ?? 0) * 100) / 100,
        isStale,
      },
    };
  }

  private assertMutatingRole(role: OperatorRole): void {
    if (!MUTATING_ROLES.has(role)) {
      throw new AuthorizationError(
        `Role '${role}' is read-only. Switch to operator, supervisor, or admin to mutate system state.`
      );
    }
  }

  ingestFrame(payload: FrameIngestionPayload): {
    state: UnifiedOperationalState;
    newEvents: OperationalEventRecord[];
    newObservation?: PersistedObservationRow;
  } {
    const tIngestStart = performance.now();

    if (!payload || !payload.cameraId) {
      throw new ValidationError('Missing cameraId in frame ingestion payload.');
    }

    const prevClientSeq = this.lastClientSeqByCamera.get(payload.cameraId) ?? -1;
    if (
      Number.isFinite(payload.clientFrameSeq) &&
      payload.clientFrameSeq > 0 &&
      payload.clientFrameSeq <= prevClientSeq
    ) {
      throw new ValidationError(
        `Duplicate or out-of-order clientFrameSeq ${payload.clientFrameSeq} (last=${prevClientSeq}).`
      );
    }
    this.lastClientSeqByCamera.set(payload.cameraId, payload.clientFrameSeq);

    const cam =
      this.db.getCamera(payload.cameraId) ??
      this.db.getCamera(this.db.getActiveCameraId()) ??
      this.db.listCameras()[0];
    const ops = this.db.getOpsInputs();
    const roiConfig = cam.roiConfig;

    let roiAnalyzer = this.roiAnalyzers.get(cam.id);
    if (!roiAnalyzer) {
      roiAnalyzer = new QueueROIAnalyzer();
      this.roiAnalyzers.set(cam.id, roiAnalyzer);
    }

    const imgW = Math.max(1, payload.imageWidth || 640);
    const imgH = Math.max(1, payload.imageHeight || 360);
    const tracks: Track[] = (payload.tracks ?? []).map((t) => ({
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
    }));

    const tQueueStart = performance.now();
    const roiSummary = roiAnalyzer.analyzeFrame(tracks, imgW, imgH, roiConfig);
    const roiAreaPx =
      imgW * imgH * Math.max(0.05, roiConfig.waitingArea.w * roiConfig.waitingArea.h);
    const densityEstimate = this.densityEstimator.estimate(
      tracks.map((t) => t.bbox),
      roiAreaPx
    );

    const queueState = this.queueStateEstimator.estimate({
      tracks,
      roiSummary,
      densityEstimate,
      sceneDiagnostics: payload.sceneDiagnostics ?? DEFAULT_SCENE_DIAGNOSTICS,
      elapsedMinutes: Math.max(0.05, payload.elapsedMinutes ?? 0.25),
      waitingAreaNormalized: Math.max(
        0.05,
        roiConfig.waitingArea.w * roiConfig.waitingArea.h
      ),
      imageWidth: imgW,
      imageHeight: imgH,
    });

    // Lifecycles -> map 6 roles cleanly & track dwell time + service events
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let camTracks = this.trackLifecycles.get(cam.id);
    if (!camTracks) {
      camTracks = new Map<number, TrackLifecycle>();
      this.trackLifecycles.set(cam.id, camTracks);
    }

    const newEvents: OperationalEventRecord[] = [];
    let enteringCount = 0;
    let exitingCount = 0;
    let unknownCount = 0;
    let dwellSumSec = 0;
    let dwellSamples = 0;

    const unifiedTracks: UnifiedTrackedEntity[] = [];
    const activeIds = new Set<number>();

    for (const member of roiSummary.members) {
      const tr = tracks.find((t) => t.trackId === member.trackId);
      if (!tr) continue;
      activeIds.add(tr.trackId);

      const nx = clamp01(tr.centroid[0] / imgW);
      const ny = clamp01(tr.centroid[1] / imgH);

      let lc = camTracks.get(tr.trackId);
      const isNew = !lc;
      if (!lc) {
        lc = {
          firstSeenMs: nowMs,
          lastRole: 'entering',
          serviceStartedMs: null,
        };
        camTracks.set(tr.trackId, lc);
      }

      const dwellSec = Math.round(((nowMs - lc.firstSeenMs) / 1000) * 10) / 10;

      let unifiedRole: CustomerRole;
      if (tr.state === 'tentative' && tr.score < 0.33 && member.role === 'outside') {
        unifiedRole = 'unknown';
      } else if (member.role === 'being_served') {
        unifiedRole = 'being_served';
        if (lc.serviceStartedMs === null) {
          lc.serviceStartedMs = nowMs;
          this.db.insertServiceEvent({
            id: `srv-${nowMs}-${tr.trackId}`,
            cameraId: cam.id,
            counterId: `counter-${(member.laneIndex % Math.max(1, ops.activeCounters)) + 1}`,
            eventType: 'service_start',
            timestampIso: nowIso,
            dwellSec,
            metadata: { trackId: tr.trackId },
          });
        }
      } else if (member.role === 'walking_through') {
        unifiedRole = 'walking_through';
      } else if (member.role === 'waiting') {
        if (dwellSec < 3.5 && (tr.hits <= 3 || nx < roiConfig.entranceLine.x1 + 0.08)) {
          unifiedRole = 'entering';
        } else {
          unifiedRole = 'waiting';
          dwellSumSec += dwellSec;
          dwellSamples++;
        }
      } else {
        if (lc.lastRole === 'being_served' || nx >= roiConfig.exitLine.x1 - 0.06) {
          unifiedRole = 'exiting';
          if (lc.lastRole === 'being_served') {
            this.db.insertServiceEvent({
              id: `cmp-${nowMs}-${tr.trackId}`,
              cameraId: cam.id,
              counterId: `counter-${(member.laneIndex % Math.max(1, ops.activeCounters)) + 1}`,
              eventType: 'service_completion',
              timestampIso: nowIso,
              dwellSec,
              metadata: { trackId: tr.trackId },
            });
          }
        } else {
          unifiedRole = 'unknown';
        }
      }

      if (isNew && (unifiedRole === 'entering' || unifiedRole === 'waiting')) {
        this.db.insertServiceEvent({
          id: `ent-${nowMs}-${tr.trackId}`,
          cameraId: cam.id,
          counterId: 'entrance',
          eventType: 'entry',
          timestampIso: nowIso,
          dwellSec: 0,
          metadata: { trackId: tr.trackId },
        });
      }

      lc.lastRole = unifiedRole;

      if (unifiedRole === 'entering') enteringCount++;
      else if (unifiedRole === 'exiting') exitingCount++;
      else if (unifiedRole === 'unknown') unknownCount++;

      unifiedTracks.push({
        trackId: tr.trackId,
        nx,
        ny,
        vx: tr.vx / imgW,
        vy: tr.vy / imgH,
        role: unifiedRole,
        laneIndex: member.laneIndex,
        score: Math.round(tr.score * 1000) / 1000,
        recoveredLowConf: tr.recoveredLowConf,
        dwellSec,
      });
    }

    // Prune stale tracks > 30s
    for (const [id, lc] of camTracks.entries()) {
      if (!activeIds.has(id) && nowMs - lc.firstSeenMs > 30000) {
        camTracks.delete(id);
      }
    }

    const queueStateMs = Math.round((performance.now() - tQueueStart) * 100) / 100;

    // Prediction + Uncertainty + Decision Engine timing
    const tPredStart = performance.now();
    const uncertainty = this.uncertaintyEngine.estimate({
      queueState,
      tracks,
      idSwitchesEstimated: tracks.filter((t) => t.age <= 2 && t.hits === 1).length,
    });

    const arrivalRate =
      queueState.arrivalRatePerMin > 0
        ? queueState.arrivalRatePerMin
        : (ops.historicalArrivalRatePerMin ?? 0);
    const departureRate =
      queueState.serviceCompletionRatePerMin ??
      Math.round(
        (roiSummary.exitsDetected / Math.max(0.25, payload.elapsedMinutes || 0.25)) *
          100
      ) / 100;

    const mmc = evaluateMMc({
      observedQueueCount: uncertainty.calibratedCount,
      arrivalRate,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: ops.activeCounters,
    });
    const mmcLow = evaluateMMc({
      observedQueueCount: uncertainty.intervalLow,
      arrivalRate,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: ops.activeCounters,
    });
    const mmcHigh = evaluateMMc({
      observedQueueCount: uncertainty.intervalHigh,
      arrivalRate,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: ops.activeCounters,
    });

    const forecast = generateCongestionForecast({
      uncertainty,
      observedArrivalRatePerMin: arrivalRate,
      ops,
      hasTemporalHistory: payload.hasTemporalHistory,
    });

    const rec = this.decisionEngine.evaluate({
      uncertainty,
      arrivalRatePerMin: arrivalRate,
      ops,
    });

    // Distribution shift detection against earlier rolling window
    this.rollingCounts.push(uncertainty.calibratedCount);
    this.rollingArrivals.push(arrivalRate);
    if (this.rollingCounts.length > 60) this.rollingCounts.shift();
    if (this.rollingArrivals.length > 60) this.rollingArrivals.shift();

    let distributionShiftDetected = false;
    let distributionShiftDetail = 'Queue arrival and density match recent baseline window.';
    if (this.rollingCounts.length >= 12) {
      const baselineSlice = this.rollingCounts.slice(0, -4);
      const recentSlice = this.rollingCounts.slice(-4);
      const baseMean =
        baselineSlice.reduce((a, b) => a + b, 0) / baselineSlice.length;
      const baseVar =
        baselineSlice.reduce((s, v) => s + (v - baseMean) ** 2, 0) /
        baselineSlice.length;
      const baseStd = Math.max(0.8, Math.sqrt(baseVar));
      const recentMean =
        recentSlice.reduce((a, b) => a + b, 0) / recentSlice.length;
      const zScore = Math.abs(recentMean - baseMean) / baseStd;
      if (zScore >= 2.1) {
        distributionShiftDetected = true;
        distributionShiftDetail = `Regime shift detected (z=${zScore.toFixed(2)}): recent calibrated count ${recentMean.toFixed(1)} vs baseline ${baseMean.toFixed(1)}.`;
      }
    }

    const predictionMs = Math.round((performance.now() - tPredStart) * 100) / 100;
    const backendMs = performance.now() - tIngestStart;
    const endToEndMs =
      Math.round(
        ((payload.detectionMs || 0) + (payload.trackingMs || 0) + backendMs) * 100
      ) / 100;

    this.sequenceNumber += 1;
    const seq = this.sequenceNumber;
    const eventId = `evt-${seq}-${nowMs}`;

    const prevPolicy = this.currentState.recommendation.policyTier;
    const prevCongestion = this.currentState.prediction.currentCongestion;

    const recChanged =
      rec.recommendedCounters !== this.currentState.recommendation.recommendedCounters ||
      rec.policyTier !== prevPolicy;

    if (recChanged || this.lastRecId === 'rec-init-0') {
      this.lastRecId = `rec-${seq}-${nowMs}`;
      this.lastRecStatus = 'pending';
      this.db.insertRecommendation({
        id: this.lastRecId,
        seq,
        cameraId: cam.id,
        timestampIso: nowIso,
        currentCounters: rec.currentCounters,
        recommendedCounters: rec.recommendedCounters,
        policyTier: rec.policyTier,
        actionTitle: rec.actionTitle,
        status: 'pending',
      });
    }

    if (rec.policyTier !== prevPolicy) {
      const ev: OperationalEventRecord = {
        id: `pol-${seq}-${nowMs}`,
        seq,
        cameraId: cam.id,
        timestampIso: nowIso,
        category: 'policy',
        severity:
          rec.policyTier === 'ABSTAIN'
            ? 'critical'
            : rec.policyTier === 'CAUTIOUS'
              ? 'warn'
              : 'info',
        title: `Decision Policy -> ${rec.policyTier}`,
        detail: rec.actionTitle,
      };
      this.db.insertEvent(ev);
      newEvents.push(ev);
    }

    if (forecast.currentCongestion !== prevCongestion) {
      const ev: OperationalEventRecord = {
        id: `cng-${seq}-${nowMs}`,
        seq,
        cameraId: cam.id,
        timestampIso: nowIso,
        category: 'queue',
        severity:
          forecast.currentCongestion === 'Critical'
            ? 'critical'
            : forecast.currentCongestion === 'High'
              ? 'warn'
              : 'info',
        title: `Congestion Level -> ${forecast.currentCongestion}`,
        detail: `Calibrated queue ${uncertainty.calibratedCount.toFixed(1)}, wait ${mmc.stateConditionedWqMin.toFixed(1)} min.`,
      };
      this.db.insertEvent(ev);
      newEvents.push(ev);
    }

    if (distributionShiftDetected) {
      const ev: OperationalEventRecord = {
        id: `shf-${seq}-${nowMs}`,
        seq,
        cameraId: cam.id,
        timestampIso: nowIso,
        category: 'system',
        severity: 'warn',
        title: 'Distribution Shift Detected',
        detail: distributionShiftDetail,
      };
      this.db.insertEvent(ev);
      newEvents.push(ev);
    }

    const resStr = `${imgW}x${imgH}`;
    this.db.updateCameraRuntimeMeta(cam.id, payload.streamStatus, resStr);

    this.db.insertTrackingSnapshot(seq, cam.id, nowIso, unifiedTracks);
    this.db.insertPrediction({
      id: `pred-${seq}-${nowMs}`,
      seq,
      cameraId: cam.id,
      timestampIso: nowIso,
      modelVersion: this.getModelsSummary().predictor,
      waitMin: Math.round(mmc.stateConditionedWqMin * 10) / 10,
      waitLow: Math.round(mmcLow.stateConditionedWqMin * 10) / 10,
      waitHigh: Math.round(mmcHigh.stateConditionedWqMin * 10) / 10,
      horizons: forecast.horizons,
    });

    const models = this.getModelsSummary();
    const procFps =
      endToEndMs > 0 ? Math.round((1000 / endToEndMs) * 10) / 10 : payload.captureFps;

    const avgDwellTimeSec =
      dwellSamples > 0 ? Math.round((dwellSumSec / dwellSamples) * 10) / 10 : 0;
    const occupancyPct = Math.min(
      100,
      Math.round(
        (uncertainty.calibratedCount / Math.max(1, ops.maxCounters * 5)) * 100
      )
    );

    const empiricalCoverage = Math.max(
      0.75,
      Math.min(0.96, 0.9 - (1 - uncertainty.reliabilityScore) * 0.08)
    );
    const calibrationError = Math.round(Math.abs(empiricalCoverage - 0.9) * 1000) / 1000;

    this.currentState = {
      eventId,
      cameraId: cam.id,
      cameraName: cam.name,
      timestampIso: nowIso,
      sequenceNumber: seq,
      freshnessMs: 0,
      sourceType: payload.sourceType,
      streamStatus: payload.streamStatus,
      resolution: { width: imgW, height: imgH },
      fps: {
        capture: Math.round((payload.captureFps || 0) * 10) / 10,
        processing: procFps,
        render3d: this.render3dFps,
      },
      latencyMs: {
        detection: Math.round((payload.detectionMs || 0) * 100) / 100,
        tracking: Math.round((payload.trackingMs || 0) * 100) / 100,
        queueState: queueStateMs,
        prediction: predictionMs,
        endToEnd: endToEndMs,
      },
      droppedFrames: payload.droppedFrames || 0,
      queueState: {
        waitingCount: queueState.queueCount,
        beingServedCount: queueState.beingServedCount,
        enteringCount,
        exitingCount,
        walkingThroughCount: queueState.walkingThroughCount,
        unknownCount,
        totalVisibleCount: queueState.totalVisibleCount,
        calibratedCount: uncertainty.calibratedCount,
        arrivalCount: roiSummary.entriesDetected,
        departureCount: roiSummary.exitsDetected,
        serviceCompletionCount: roiSummary.serviceCompletionsDetected,
        queueGrowth: Math.round((arrivalRate - departureRate) * 100) / 100,
        arrivalRatePerMin: Math.round(arrivalRate * 100) / 100,
        departureRatePerMin: departureRate,
        avgDwellTimeSec,
        occupancyPct,
        queueLengthMeters: queueState.queueLengthMeters,
        queueDensityPerSqM: queueState.queueDensityPerSqM,
        occlusionLevel: Math.round(queueState.occlusionLevel * 1000) / 1000,
        observationQuality: Math.round(queueState.observationQuality * 1000) / 1000,
        sceneDiagnostics: queueState.sceneDiagnostics,
      },
      tracks: unifiedTracks,
      counters: this.buildCounters(
        ops,
        queueState.queueCount,
        queueState.beingServedCount,
        rec.recommendedCounters
      ),
      ops,
      roiConfig,
      prediction: {
        waitTimeMin: Math.round(mmc.stateConditionedWqMin * 10) / 10,
        waitLowMin: Math.round(mmcLow.stateConditionedWqMin * 10) / 10,
        waitHighMin: Math.round(mmcHigh.stateConditionedWqMin * 10) / 10,
        utilizationRho: Math.round(mmc.utilizationRho * 1000) / 1000,
        erlangCDelayProb: Math.round(mmc.delayProbabilityErlangC * 1000) / 1000,
        modelVersion: models.predictor,
        reliabilityStatus: uncertainty.isReliableForDecision
          ? 'Calibrated & Reliable'
          : 'Conformal Abstention Warning',
        currentCongestion: forecast.currentCongestion,
        predictedPeakCongestion: forecast.predictedPeakCongestion,
        timeToCriticalMinutes: forecast.timeToCriticalMinutes,
        expectedGrowthPer10Min: forecast.expectedGrowthPer10Min,
        isTemporalContextAvailable: forecast.isTemporalContextAvailable,
        temporalWarning: forecast.temporalWarning,
        horizons: forecast.horizons,
        earlyWarningAlerts: forecast.earlyWarningAlerts,
        distributionShiftDetected,
        distributionShiftDetail,
      },
      uncertainty: {
        intervalLow: uncertainty.intervalLow,
        intervalHigh: uncertainty.intervalHigh,
        intervalWidth: uncertainty.intervalWidth,
        empiricalCoverage: Math.round(empiricalCoverage * 1000) / 1000,
        calibrationError,
        reliabilityScore: uncertainty.reliabilityScore,
        visibilityCondition: uncertainty.visibilityCondition,
        policyTier: rec.policyTier,
        isReliableForDecision: uncertainty.isReliableForDecision,
        explanation: uncertainty.explanation,
        breakdown: uncertainty.breakdown,
      },
      recommendation: {
        id: this.lastRecId,
        status: this.lastRecStatus,
        recommendedCounters: rec.recommendedCounters,
        currentCounters: rec.currentCounters,
        policyTier: rec.policyTier,
        confidenceLabel: rec.confidenceLabel,
        actionTitle: rec.actionTitle,
        explanation: rec.explanation,
        requiresAdminApproval: rec.requiresAdminApproval,
        waitReductionMin: rec.estimatedImpact.waitReductionMin,
        additionalHourlyCost: rec.estimatedImpact.additionalHourlyCost,
        riskReductionPct: rec.estimatedImpact.riskReductionPct,
        candidates: rec.candidates,
        comparisonMethods: rec.comparisonMethods,
      },
      systemHealth: this.buildSystemHealth(payload.streamStatus, nowIso),
    };

    // Periodically log a queue_states snapshot during continuous streaming (every 4s)
    let newObservation: PersistedObservationRow | undefined;
    if (nowMs - this.lastPersistedObservationMs >= 4000) {
      this.lastPersistedObservationMs = nowMs;
      newObservation = this.saveCurrentSnapshot(cam.name, payload.sourceType);
    }

    return { state: this.getCurrentState(), newEvents, newObservation };
  }

  saveCurrentSnapshot(
    sourceName?: string,
    sourceType?: SourceType
  ): PersistedObservationRow {
    const st = this.currentState;
    const modeMap: Record<SourceType, PersistedObservationRow['mode']> = {
      WEBCAM: 'Live Camera',
      WORKSPACE_VIDEO: 'Workspace Stream',
      LOCAL_VIDEO: 'Video',
      UPLOADED_IMAGE: 'Image',
      RTSP_NETWORK: 'Live Camera',
      STANDBY: 'Workspace Stream',
    };

    const row: PersistedObservationRow = {
      id: `obs-${st.sequenceNumber}-${Date.now()}`,
      seq: st.sequenceNumber,
      cameraId: st.cameraId,
      timestampIso: st.timestampIso,
      sourceName: sourceName ?? st.cameraName,
      mode: modeMap[sourceType ?? st.sourceType],
      queueType: st.ops.queueType,
      rawVisible: st.queueState.totalVisibleCount,
      waitingCount: st.queueState.waitingCount,
      beingServedCount: st.queueState.beingServedCount,
      calibratedCount: st.queueState.calibratedCount,
      intervalLow: st.uncertainty.intervalLow,
      intervalHigh: st.uncertainty.intervalHigh,
      reliabilityScore: st.uncertainty.reliabilityScore,
      visibilityCondition: st.uncertainty.visibilityCondition,
      waitTimeMin: st.prediction.waitTimeMin,
      arrivalRatePerMin: st.queueState.arrivalRatePerMin,
      departureRatePerMin: st.queueState.departureRatePerMin,
      policyTier: st.recommendation.policyTier,
      decisionTitle: st.recommendation.actionTitle,
      recommendedCounters: st.recommendation.recommendedCounters,
      approved: st.recommendation.status === 'approved' || st.recommendation.status === 'modified',
      inferenceMs: st.latencyMs.endToEnd,
    };

    this.db.insertObservation(row);
    return row;
  }

  applyOpsUpdate(
    nextOps: OperationalInputs,
    actorRole: OperatorRole
  ): { state: UnifiedOperationalState; event: OperationalEventRecord } {
    this.assertMutatingRole(actorRole);
    const val = validateOperationalInputs(nextOps);
    if (!val.valid) {
      throw new ValidationError(val.errors.join(' '));
    }

    this.db.saveOpsInputs(nextOps);
    this.sequenceNumber += 1;
    const seq = this.sequenceNumber;
    const nowIso = new Date().toISOString();

    const uncertaintyInput = {
      rawObservedCount: this.currentState.queueState.waitingCount,
      calibratedCount: this.currentState.queueState.calibratedCount,
      intervalLow: this.currentState.uncertainty.intervalLow,
      intervalHigh: this.currentState.uncertainty.intervalHigh,
      intervalWidth: this.currentState.uncertainty.intervalWidth,
      nominalCoverage: 0.9,
      reliabilityScore: this.currentState.uncertainty.reliabilityScore,
      visibilityCondition:
        this.currentState.uncertainty.visibilityCondition === 'Degraded'
          ? ('Severe Occlusion' as const)
          : this.currentState.uncertainty.visibilityCondition,
      isReliableForDecision: this.currentState.uncertainty.isReliableForDecision,
      breakdown: this.currentState.uncertainty.breakdown,
      explanation: this.currentState.uncertainty.explanation,
    };

    const arrivalRate =
      this.currentState.queueState.arrivalRatePerMin > 0
        ? this.currentState.queueState.arrivalRatePerMin
        : (nextOps.historicalArrivalRatePerMin ?? 0);

    const mmc = evaluateMMc({
      observedQueueCount: uncertaintyInput.calibratedCount,
      arrivalRate,
      serviceRatePerCounter: nextOps.serviceRatePerCounterPerMin,
      counters: nextOps.activeCounters,
    });
    const mmcLow = evaluateMMc({
      observedQueueCount: uncertaintyInput.intervalLow,
      arrivalRate,
      serviceRatePerCounter: nextOps.serviceRatePerCounterPerMin,
      counters: nextOps.activeCounters,
    });
    const mmcHigh = evaluateMMc({
      observedQueueCount: uncertaintyInput.intervalHigh,
      arrivalRate,
      serviceRatePerCounter: nextOps.serviceRatePerCounterPerMin,
      counters: nextOps.activeCounters,
    });

    const forecast = generateCongestionForecast({
      uncertainty: uncertaintyInput,
      observedArrivalRatePerMin: arrivalRate,
      ops: nextOps,
      hasTemporalHistory: this.currentState.prediction.isTemporalContextAvailable,
    });
    const rec = this.decisionEngine.evaluate({
      uncertainty: uncertaintyInput,
      arrivalRatePerMin: arrivalRate,
      ops: nextOps,
    });

    this.lastRecId = `rec-${seq}-${Date.now()}`;
    this.lastRecStatus = 'pending';
    this.db.insertRecommendation({
      id: this.lastRecId,
      seq,
      cameraId: this.currentState.cameraId,
      timestampIso: nowIso,
      currentCounters: rec.currentCounters,
      recommendedCounters: rec.recommendedCounters,
      policyTier: rec.policyTier,
      actionTitle: rec.actionTitle,
      status: 'pending',
    });

    this.currentState = {
      ...this.currentState,
      sequenceNumber: seq,
      timestampIso: nowIso,
      ops: nextOps,
      counters: this.buildCounters(
        nextOps,
        this.currentState.queueState.waitingCount,
        this.currentState.queueState.beingServedCount,
        rec.recommendedCounters
      ),
      prediction: {
        ...this.currentState.prediction,
        waitTimeMin: Math.round(mmc.stateConditionedWqMin * 10) / 10,
        waitLowMin: Math.round(mmcLow.stateConditionedWqMin * 10) / 10,
        waitHighMin: Math.round(mmcHigh.stateConditionedWqMin * 10) / 10,
        utilizationRho: Math.round(mmc.utilizationRho * 1000) / 1000,
        erlangCDelayProb: Math.round(mmc.delayProbabilityErlangC * 1000) / 1000,
        currentCongestion: forecast.currentCongestion,
        predictedPeakCongestion: forecast.predictedPeakCongestion,
        timeToCriticalMinutes: forecast.timeToCriticalMinutes,
        expectedGrowthPer10Min: forecast.expectedGrowthPer10Min,
        horizons: forecast.horizons,
        earlyWarningAlerts: forecast.earlyWarningAlerts,
      },
      uncertainty: {
        ...this.currentState.uncertainty,
        policyTier: rec.policyTier,
      },
      recommendation: {
        id: this.lastRecId,
        status: 'pending',
        recommendedCounters: rec.recommendedCounters,
        currentCounters: rec.currentCounters,
        policyTier: rec.policyTier,
        confidenceLabel: rec.confidenceLabel,
        actionTitle: rec.actionTitle,
        explanation: rec.explanation,
        requiresAdminApproval: rec.requiresAdminApproval,
        waitReductionMin: rec.estimatedImpact.waitReductionMin,
        additionalHourlyCost: rec.estimatedImpact.additionalHourlyCost,
        riskReductionPct: rec.estimatedImpact.riskReductionPct,
        candidates: rec.candidates,
        comparisonMethods: rec.comparisonMethods,
      },
    };

    const ev: OperationalEventRecord = {
      id: `ops-${seq}-${Date.now()}`,
      seq,
      cameraId: this.currentState.cameraId,
      timestampIso: nowIso,
      category: 'service',
      severity: 'info',
      title: `Operational Parameters Updated (${nextOps.queueType})`,
      detail: `Counters ${nextOps.activeCounters}/${nextOps.maxCounters}, staff ${nextOps.availableStaff}, SLA <= ${nextOps.slaWaitThresholdMin} min.`,
    };
    this.db.insertEvent(ev);
    this.db.insertAuditLog({
      id: `aud-${seq}-${Date.now()}`,
      timestampIso: nowIso,
      actorRole,
      action: 'UPDATE_OPS_CONFIG',
      target: nextOps.queueType,
      detail: {
        activeCounters: nextOps.activeCounters,
        slaWaitThresholdMin: nextOps.slaWaitThresholdMin,
      },
    });

    return { state: this.getCurrentState(), event: ev };
  }

  applyRoiUpdate(
    cameraId: string,
    rawRoi: QueueROIConfig,
    actorRole: OperatorRole
  ): { state: UnifiedOperationalState; event: OperationalEventRecord } {
    this.assertMutatingRole(actorRole);
    const cam = this.db.getCamera(cameraId);
    if (!cam) {
      throw new ValidationError(`Camera '${cameraId}' not found.`);
    }

    const roiConfig = validateRoiBounds(rawRoi);
    this.db.updateCameraRoi(cameraId, roiConfig);
    this.roiAnalyzers.get(cameraId)?.reset();

    this.sequenceNumber += 1;
    const seq = this.sequenceNumber;
    const nowIso = new Date().toISOString();

    if (this.currentState.cameraId === cameraId) {
      this.currentState = {
        ...this.currentState,
        sequenceNumber: seq,
        timestampIso: nowIso,
        roiConfig,
      };
    }

    const ev: OperationalEventRecord = {
      id: `roi-${seq}-${Date.now()}`,
      seq,
      cameraId,
      timestampIso: nowIso,
      category: 'camera',
      severity: 'info',
      title: `Queue Regions Updated (${cam.name})`,
      detail: `Lanes ${roiConfig.laneCount}, ROI ${roiConfig.enabled ? 'enabled' : 'disabled'}.`,
    };
    this.db.insertEvent(ev);
    this.db.insertAuditLog({
      id: `aud-${seq}-${Date.now()}`,
      timestampIso: nowIso,
      actorRole,
      action: 'UPDATE_QUEUE_REGIONS',
      target: cameraId,
      detail: { laneCount: roiConfig.laneCount, enabled: roiConfig.enabled },
    });

    return { state: this.getCurrentState(), event: ev };
  }

  applyRecommendationDecision(params: {
    recommendationId: string;
    action: 'approve' | 'modify' | 'reject';
    targetCounters?: number;
    note?: string;
    actorRole: OperatorRole;
  }): { state: UnifiedOperationalState; event: OperationalEventRecord } {
    this.assertMutatingRole(params.actorRole);
    const ops = this.db.getOpsInputs();
    const minC = ops.minCounters;
    const maxC = Math.min(ops.maxCounters, ops.availableStaff);

    let nextCounters = ops.activeCounters;
    let status: 'approved' | 'rejected' | 'modified' = 'approved';

    if (params.action === 'reject') {
      status = 'rejected';
    } else {
      status = params.action === 'modify' ? 'modified' : 'approved';
      const requested =
        params.targetCounters ?? this.currentState.recommendation.recommendedCounters;
      if (!Number.isFinite(requested) || requested < minC || requested > maxC) {
        throw new ValidationError(
          `Requested counters (${requested}) outside allowed operational bounds [${minC}, ${maxC}].`
        );
      }
      nextCounters = Math.round(requested);
    }

    const recId = params.recommendationId || this.lastRecId;
    this.lastRecStatus = status;
    this.db.decideRecommendation({
      id: recId,
      status,
      note: params.note ?? '',
      finalCounters: nextCounters,
    });

    const updatedOps: OperationalInputs =
      status === 'rejected' ? ops : { ...ops, activeCounters: nextCounters };
    if (status !== 'rejected') {
      this.db.saveOpsInputs(updatedOps);
    }

    this.sequenceNumber += 1;
    const seq = this.sequenceNumber;
    const nowIso = new Date().toISOString();

    const arrivalRate =
      this.currentState.queueState.arrivalRatePerMin > 0
        ? this.currentState.queueState.arrivalRatePerMin
        : (updatedOps.historicalArrivalRatePerMin ?? 0);

    const mmc = evaluateMMc({
      observedQueueCount: this.currentState.queueState.calibratedCount,
      arrivalRate,
      serviceRatePerCounter: updatedOps.serviceRatePerCounterPerMin,
      counters: updatedOps.activeCounters,
    });

    this.currentState = {
      ...this.currentState,
      sequenceNumber: seq,
      timestampIso: nowIso,
      ops: updatedOps,
      counters: this.buildCounters(
        updatedOps,
        this.currentState.queueState.waitingCount,
        this.currentState.queueState.beingServedCount,
        nextCounters
      ),
      prediction: {
        ...this.currentState.prediction,
        waitTimeMin: Math.round(mmc.stateConditionedWqMin * 10) / 10,
        utilizationRho: Math.round(mmc.utilizationRho * 1000) / 1000,
        erlangCDelayProb: Math.round(mmc.delayProbabilityErlangC * 1000) / 1000,
      },
      recommendation: {
        ...this.currentState.recommendation,
        id: recId,
        status,
        currentCounters: updatedOps.activeCounters,
        recommendedCounters: nextCounters,
      },
    };

    const ev: OperationalEventRecord = {
      id: `dec-${seq}-${Date.now()}`,
      seq,
      cameraId: this.currentState.cameraId,
      timestampIso: nowIso,
      category: 'policy',
      severity: status === 'rejected' ? 'warn' : 'info',
      title:
        status === 'rejected'
          ? 'Counter Recommendation Rejected'
          : `Counter Allocation ${status === 'modified' ? 'Modified' : 'Approved'} -> ${nextCounters}`,
      detail:
        params.note ||
        `Operator (${params.actorRole}) ${status} counter recommendation (${nextCounters} counters).`,
    };
    this.db.insertEvent(ev);
    this.db.insertAuditLog({
      id: `aud-${seq}-${Date.now()}`,
      timestampIso: nowIso,
      actorRole: params.actorRole,
      action: `RECOMMENDATION_${status.toUpperCase()}`,
      target: recId,
      detail: { nextCounters, note: params.note ?? '' },
    });

    return { state: this.getCurrentState(), event: ev };
  }

  selectCamera(
    cameraId: string,
    actorRole: OperatorRole
  ): { state: UnifiedOperationalState; cameras: CameraConfigRecord[] } {
    this.assertMutatingRole(actorRole);
    const cam = this.db.getCamera(cameraId);
    if (!cam) {
      throw new ValidationError(`Camera '${cameraId}' not found.`);
    }
    this.db.setActiveCameraId(cam.id);
    this.roiAnalyzers.get(cam.id)?.reset();
    this.lastClientSeqByCamera.delete(cam.id);
    this.sequenceNumber += 1;

    this.currentState = {
      ...this.currentState,
      cameraId: cam.id,
      cameraName: cam.name,
      sourceType: cam.sourceType,
      streamStatus: cam.status,
      roiConfig: cam.roiConfig,
      sequenceNumber: this.sequenceNumber,
      timestampIso: new Date().toISOString(),
    };

    this.db.insertAuditLog({
      id: `aud-${this.sequenceNumber}-${Date.now()}`,
      timestampIso: this.currentState.timestampIso,
      actorRole,
      action: 'SELECT_CAMERA',
      target: cam.id,
      detail: { name: cam.name, sourceType: cam.sourceType },
    });

    return { state: this.getCurrentState(), cameras: this.db.listCameras() };
  }

  registerCamera(
    params: {
      id?: string;
      name: string;
      sourceType: SourceType;
      rawUrl: string;
      resolution?: string;
    },
    actorRole: OperatorRole
  ): { camera: CameraConfigRecord; cameras: CameraConfigRecord[] } {
    this.assertMutatingRole(actorRole);
    const name = params.name.trim();
    const rawUrl = params.rawUrl.trim();
    if (!name || !rawUrl) {
      throw new ValidationError('Camera name and stream URL are required.');
    }

    if (params.sourceType === 'RTSP_NETWORK') {
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        throw new ValidationError('Invalid camera stream URL syntax.');
      }
      if (!['rtsp:', 'rtsps:', 'http:', 'https:'].includes(parsed.protocol)) {
        throw new ValidationError(
          `Unsupported stream protocol '${parsed.protocol}'. Use rtsp://, rtsps://, http://, or https://.`
        );
      }
    }

    const camId =
      params.id?.trim() ||
      `cam-${params.sourceType.toLowerCase()}-${Date.now().toString(36)}`;
    const camera = this.db.upsertCamera({
      id: camId,
      name,
      sourceType: params.sourceType,
      rawUrl,
      resolution: params.resolution || '1280x720',
      status: 'standby',
      roiConfig: this.currentState.roiConfig,
    });

    this.db.insertAuditLog({
      id: `aud-cam-${Date.now()}`,
      timestampIso: new Date().toISOString(),
      actorRole,
      action: 'REGISTER_CAMERA',
      target: camId,
      detail: {
        name,
        sourceType: params.sourceType,
        maskedUrl: maskStreamCredentials(rawUrl).maskedUrl,
      },
    });

    return { camera, cameras: this.db.listCameras() };
  }

  async probeCameraStream(rawUrl: string): Promise<{
    reachable: boolean;
    maskedUrl: string;
    protocol: string;
    latencyMs: number | null;
    status: 'ready' | 'relay_required' | 'blocked' | 'unreachable';
    message: string;
  }> {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      throw new ValidationError('Stream URL is required for probe.');
    }

    const { maskedUrl } = maskStreamCredentials(trimmed);
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new ValidationError('Malformed camera URL.');
    }

    const protocol = parsed.protocol.replace(':', '');
    if (protocol === 'rtsp' || protocol === 'rtsps') {
      return {
        reachable: false,
        maskedUrl,
        protocol,
        latencyMs: null,
        status: 'relay_required',
        message:
          'RTSP URL syntax verified and credentials masked. Browser HTMLVideoElement cannot decode raw RTSP/RTP packets directly — configure a local FFmpeg/MediaMTX WebRTC or MJPEG bridge to stream frames into Smart-PQTADA.',
      };
    }

    if (protocol !== 'http' && protocol !== 'https') {
      return {
        reachable: false,
        maskedUrl,
        protocol,
        latencyMs: null,
        status: 'blocked',
        message: `Protocol '${protocol}' is not permitted for outbound HTTP probing.`,
      };
    }

    if (isPrivateOrLoopbackHost(parsed.hostname)) {
      return {
        reachable: false,
        maskedUrl,
        protocol,
        latencyMs: null,
        status: 'blocked',
        message:
          'Outbound HTTP probe blocked for private/loopback/link-local host (SSRF safeguard). Use Workspace Video, Local Video Upload, or physical Webcam directly.',
      };
    }

    const t0 = performance.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(parsed.toString(), {
        method: 'HEAD',
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const latencyMs = Math.round((performance.now() - t0) * 100) / 100;
      return {
        reachable: res.ok,
        maskedUrl,
        protocol,
        latencyMs,
        status: res.ok ? 'ready' : 'unreachable',
        message: res.ok
          ? `HTTP stream endpoint responded (${res.status}) in ${latencyMs} ms.`
          : `Endpoint returned HTTP ${res.status}.`,
      };
    } catch (err) {
      return {
        reachable: false,
        maskedUrl,
        protocol,
        latencyMs: null,
        status: 'unreachable',
        message:
          err instanceof Error
            ? `Stream probe failed: ${err.message}`
            : 'Stream probe failed.',
      };
    }
  }

  switchVisionModel(modelId: string, actorRole: OperatorRole): ModelVersionRow[] {
    this.assertMutatingRole(actorRole);
    const models = this.db.listModelVersions();
    const target = models.find((m) => m.id === modelId && m.stage === 'vision');
    if (!target) {
      throw new ValidationError(`Vision model '${modelId}' not found.`);
    }
    this.db.setActiveVisionModel(modelId);
    const updatedModels = this.getModelsSummary();
    this.currentState.systemHealth.activeDetectorModel = updatedModels.detector;
    this.db.insertAuditLog({
      id: `aud-mod-${Date.now()}`,
      timestampIso: new Date().toISOString(),
      actorRole,
      action: 'SWITCH_VISION_MODEL',
      target: modelId,
      detail: { name: target.name },
    });
    return this.db.listModelVersions();
  }

  clearHistory(actorRole: OperatorRole): void {
    this.assertMutatingRole(actorRole);
    this.db.clearObservations();
    this.db.insertAuditLog({
      id: `aud-clr-${Date.now()}`,
      timestampIso: new Date().toISOString(),
      actorRole,
      action: 'CLEAR_HISTORY',
      target: 'queue_states',
      detail: {},
    });
  }

  listCameras(): CameraConfigRecord[] {
    return this.db.listCameras();
  }

  listHistory(limit = 200, cameraId?: string): PersistedObservationRow[] {
    return this.db.listObservations(limit, cameraId);
  }

  listEvents(limit = 80): OperationalEventRecord[] {
    return this.db.listEvents(limit);
  }

  listModels(): ModelVersionRow[] {
    return this.db.listModelVersions();
  }

  listAuditLogs(limit = 50): AuditLogRow[] {
    return this.db.listAuditLogs(limit);
  }

  recordExperimentRun(run: ExperimentRunRow): void {
    this.db.insertExperimentRun(run);
  }

  listExperimentRuns(limit = 20): ExperimentRunRow[] {
    return this.db.listExperimentRuns(limit);
  }
}
