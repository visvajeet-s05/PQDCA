import type { QueueROIConfig } from '../src/core/queueRoi';
import type { SceneDiagnostics } from '../src/core/queueStateEstimator';
import type { CongestionLevel, HorizonForecast } from '../src/research/congestionForecaster';
import type { CounterAllocationCandidate, DecisionPolicyTier } from '../src/research/decisionEngine';
import type { OperationalInputs } from '../src/research/operationalConfig';

export type SourceType =
  | 'WEBCAM'
  | 'WORKSPACE_VIDEO'
  | 'LOCAL_VIDEO'
  | 'UPLOADED_IMAGE'
  | 'RTSP_NETWORK'
  | 'STANDBY';

export type StreamStatus =
  | 'streaming'
  | 'paused'
  | 'stopped'
  | 'reconnecting'
  | 'error'
  | 'standby';

export type CustomerRole =
  | 'waiting'
  | 'entering'
  | 'being_served'
  | 'exiting'
  | 'walking_through'
  | 'unknown';

export type OperatorRole = 'viewer' | 'operator' | 'supervisor' | 'admin';

export interface UnifiedTrackedEntity {
  trackId: number;
  nx: number;
  ny: number;
  vx: number;
  vy: number;
  role: CustomerRole;
  laneIndex: number;
  score: number;
  recoveredLowConf: boolean;
  dwellSec: number;
}

export interface IngestTrackInput {
  trackId: number;
  bbox: [number, number, number, number];
  centroid: [number, number];
  score: number;
  vx: number;
  vy: number;
  age: number;
  hits: number;
  timeSinceUpdate: number;
  state: 'tentative' | 'confirmed';
  recoveredLowConf: boolean;
  firstSeenFrame: number;
  lastSeenFrame: number;
}

export interface FrameIngestionPayload {
  cameraId: string;
  clientFrameSeq: number;
  timestampIso: string;
  sourceType: SourceType;
  streamStatus: StreamStatus;
  hasTemporalHistory: boolean;
  elapsedMinutes: number;
  imageWidth: number;
  imageHeight: number;
  detectionMs: number;
  trackingMs: number;
  captureFps: number;
  droppedFrames: number;
  sceneDiagnostics: SceneDiagnostics;
  tracks: IngestTrackInput[];
}

export interface CounterOperationalState {
  counterId: string;
  index: number;
  status: 'active' | 'inactive' | 'recommended_open';
  utilizationPct: number;
  assignedQueueLoad: number;
  serviceRatePerMin: number;
  staffAssigned: boolean;
}

export interface CameraConfigRecord {
  id: string;
  name: string;
  sourceType: SourceType;
  maskedUrl: string;
  hasCredentials: boolean;
  resolution: string;
  status: StreamStatus;
  roiConfig: QueueROIConfig;
  updatedAtIso: string;
}

export interface OperationalEventRecord {
  id: string;
  seq: number;
  cameraId: string;
  timestampIso: string;
  category: 'queue' | 'service' | 'policy' | 'system' | 'camera' | 'audit';
  severity: 'info' | 'warn' | 'critical';
  title: string;
  detail: string;
}

export interface UnifiedOperationalState {
  eventId: string;
  cameraId: string;
  cameraName: string;
  timestampIso: string;
  sequenceNumber: number;
  freshnessMs: number;
  sourceType: SourceType;
  streamStatus: StreamStatus;
  resolution: { width: number; height: number } | null;
  fps: {
    capture: number;
    processing: number;
    render3d: number;
  };
  latencyMs: {
    detection: number;
    tracking: number;
    queueState: number;
    prediction: number;
    endToEnd: number;
  };
  droppedFrames: number;
  queueState: {
    waitingCount: number;
    beingServedCount: number;
    enteringCount: number;
    exitingCount: number;
    walkingThroughCount: number;
    unknownCount: number;
    totalVisibleCount: number;
    calibratedCount: number;
    arrivalCount: number;
    departureCount: number;
    serviceCompletionCount: number;
    queueGrowth: number;
    arrivalRatePerMin: number;
    departureRatePerMin: number;
    avgDwellTimeSec: number;
    occupancyPct: number;
    queueLengthMeters: number;
    queueDensityPerSqM: number;
    occlusionLevel: number;
    observationQuality: number;
    sceneDiagnostics: SceneDiagnostics;
  };
  tracks: UnifiedTrackedEntity[];
  counters: CounterOperationalState[];
  ops: OperationalInputs;
  roiConfig: QueueROIConfig;
  prediction: {
    waitTimeMin: number;
    waitLowMin: number;
    waitHighMin: number;
    utilizationRho: number;
    erlangCDelayProb: number;
    modelVersion: string;
    reliabilityStatus: string;
    currentCongestion: CongestionLevel;
    predictedPeakCongestion: CongestionLevel;
    timeToCriticalMinutes: number | null;
    expectedGrowthPer10Min: number;
    isTemporalContextAvailable: boolean;
    temporalWarning: string | null;
    horizons: HorizonForecast[];
    earlyWarningAlerts: string[];
    distributionShiftDetected: boolean;
    distributionShiftDetail: string;
  };
  uncertainty: {
    intervalLow: number;
    intervalHigh: number;
    intervalWidth: number;
    empiricalCoverage: number;
    calibrationError: number;
    reliabilityScore: number;
    visibilityCondition: 'Clear' | 'Mild Occlusion' | 'Moderate Occlusion' | 'Severe Occlusion' | 'Degraded';
    policyTier: DecisionPolicyTier;
    isReliableForDecision: boolean;
    explanation: string;
    breakdown: {
      overlapOcclusion: number;
      lowConfidenceRatio: number;
      trackingInstability: number;
      sceneDegradation: number;
    };
  };
  recommendation: {
    id: string;
    status: 'pending' | 'approved' | 'rejected' | 'modified';
    recommendedCounters: number;
    currentCounters: number;
    policyTier: DecisionPolicyTier;
    confidenceLabel: 'High' | 'Moderate' | 'Low (Unreliable)';
    actionTitle: string;
    explanation: string;
    requiresAdminApproval: boolean;
    waitReductionMin: number;
    additionalHourlyCost: number;
    riskReductionPct: number;
    candidates: CounterAllocationCandidate[];
    comparisonMethods: {
      fixedCounters: number;
      ruleBasedCounters: number;
      deterministicQueueingCounters: number;
      proposedUncertaintyCounters: number;
    };
  };
  systemHealth: {
    dbConnected: boolean;
    wsClients: number;
    serverUptimeSec: number;
    memoryRssMb: number;
    cpuLoad1m: number;
    staleThresholdMs: number;
    isStale: boolean;
    activeDetectorModel: string;
    activePredictorModel: string;
  };
}

export interface PersistedObservationRow {
  id: string;
  seq: number;
  cameraId: string;
  timestampIso: string;
  sourceName: string;
  mode: 'Image' | 'Video' | 'Live Camera' | 'Workspace Stream';
  queueType: string;
  rawVisible: number;
  waitingCount: number;
  beingServedCount: number;
  calibratedCount: number;
  intervalLow: number;
  intervalHigh: number;
  reliabilityScore: number;
  visibilityCondition: string;
  waitTimeMin: number;
  arrivalRatePerMin: number;
  departureRatePerMin: number;
  policyTier: string;
  decisionTitle: string;
  recommendedCounters: number;
  approved: boolean;
  inferenceMs: number;
}

export type ServerWsMessage =
  | {
      type: 'state:init';
      state: UnifiedOperationalState;
      events: OperationalEventRecord[];
      cameras: CameraConfigRecord[];
      history: PersistedObservationRow[];
    }
  | {
      type: 'state:update';
      state: UnifiedOperationalState;
      newEvents: OperationalEventRecord[];
      newObservation?: PersistedObservationRow;
    }
  | {
      type: 'cameras:updated';
      cameras: CameraConfigRecord[];
    }
  | {
      type: 'pong';
      serverTimeIso: string;
    }
  | {
      type: 'error';
      message: string;
    };

export type ClientWsMessage =
  | {
      type: 'frame:ingest';
      payload: FrameIngestionPayload;
    }
  | {
      type: 'metrics:render3d';
      render3dFps: number;
    }
  | {
      type: 'ping';
    };
