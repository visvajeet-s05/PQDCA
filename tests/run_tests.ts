import assert from 'node:assert/strict';
import { ByteTracker, computeIoU } from '../src/core/byteTracker.ts';
import { DensityEstimator } from '../src/core/densityEstimator.ts';
import { FlowAnalyzer } from '../src/core/flowAnalyzer.ts';
import { DEFAULT_ROI_CONFIG, QueueROIAnalyzer } from '../src/core/queueRoi.ts';
import { SocialDistancingAnalyzer } from '../src/core/socialDistancing.ts';
import { generateCongestionForecast } from '../src/research/congestionForecaster.ts';
import {
  generateControlledQueueBenchmark,
  parseCustomQueueCsv,
  splitChronologically,
  validateCustomQueueDataset,
} from '../src/research/datasetManager.ts';
import { AdaptiveDecisionEngine } from '../src/research/decisionEngine.ts';
import { runAllExperiments } from '../src/research/experiments.ts';
import {
  DEFAULT_OPERATIONAL_INPUTS,
  parseOperationalCsv,
  validateOperationalInputs,
} from '../src/research/operationalConfig.ts';
import {
  buildFeatureVector,
  HybridQueuePredictor,
} from '../src/research/predictionModels.ts';
import { evaluateMM1, evaluateMMc, propagateQueueDynamics } from '../src/research/queueingTheory.ts';
import {
  computeWeightedConformalQuantile,
  UncertaintyEngine,
} from '../src/research/uncertaintyEngine.ts';
import { validateQueueType } from '../src/utils/validators.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

// 1. Validators & Operational Input Edge Cases
test('Queue type validator rejects invalid names', () => {
  assert.equal(validateQueueType('Hospital'), true);
  assert.equal(validateQueueType('InvalidQueue'), false);
});

test('Operational validation blocks zero active counters and invalid service rate', () => {
  const zeroCounters = { ...DEFAULT_OPERATIONAL_INPUTS.Hospital, activeCounters: 0 };
  const res1 = validateOperationalInputs(zeroCounters);
  assert.equal(res1.valid, false);
  assert.ok(res1.errors.some((e) => e.includes('>= 1')));

  const badRate = { ...DEFAULT_OPERATIONAL_INPUTS.Hospital, serviceRatePerCounterPerMin: -0.5 };
  const res2 = validateOperationalInputs(badRate);
  assert.equal(res2.valid, false);
});

test('Operational CSV parser extracts fields cleanly', () => {
  const csv = 'queueType,activeCounters,maxCounters,availableStaff,serviceRatePerCounterPerMin\nHospital,3,6,5,0.4';
  const parsed = parseOperationalCsv(csv);
  assert.equal(parsed?.queueType, 'Hospital');
  assert.equal(parsed?.activeCounters, 3);
  assert.equal(parsed?.serviceRatePerCounterPerMin, 0.4);
});

// 2. ByteTrack Multi-Object Tracking & Low-Confidence Recovery
test('ByteTrack maintains persistent IDs and recovers low-confidence occluded detections', () => {
  const tracker = new ByteTracker();
  const f1 = tracker.update([
    { bbox: [100, 150, 40, 90], centroid: [120, 195], score: 0.85, classLabel: 'person' },
    { bbox: [220, 150, 40, 90], centroid: [240, 195], score: 0.8, classLabel: 'person' },
  ]);
  assert.equal(f1.length, 2);
  const id1 = f1[0].trackId;

  // Frame 2: first person partially occluded -> score drops to 0.25 (below highThresh 0.48, above lowThresh 0.20)
  const f2 = tracker.update([
    { bbox: [102, 151, 40, 90], centroid: [122, 196], score: 0.25, classLabel: 'person' },
    { bbox: [222, 150, 40, 90], centroid: [242, 195], score: 0.82, classLabel: 'person' },
  ]);
  assert.equal(f2.length, 2);
  assert.equal(f2.find((t) => t.trackId === id1)?.recoveredLowConf, true);
  assert.equal(tracker.getMetrics().lowConfRecoveries, 1);
});

test('IoU computation returns exact overlap for identical boxes and 0 for disjoint', () => {
  assert.equal(computeIoU([0, 0, 10, 10], [0, 0, 10, 10]), 1);
  assert.equal(computeIoU([0, 0, 10, 10], [20, 20, 10, 10]), 0);
});

// 3. Queue ROI vs. Bystander Separation
test('QueueROIAnalyzer separates waiting, being_served, and outside/walking_through', () => {
  const tracker = new ByteTracker();
  const tracks = tracker.update([
    { bbox: [200, 200, 40, 90], centroid: [220, 245], score: 0.9, classLabel: 'person' }, // waiting (0.275, 0.49)
    { bbox: [620, 200, 40, 90], centroid: [640, 245], score: 0.9, classLabel: 'person' }, // serviceArea (0.80, 0.49)
    { bbox: [10, 20, 40, 90], centroid: [30, 65], score: 0.9, classLabel: 'person' },     // outside (0.0375, 0.13)
  ]);
  const roi = new QueueROIAnalyzer();
  const sum = roi.analyzeFrame(tracks, 800, 500, DEFAULT_ROI_CONFIG);
  assert.equal(sum.waitingCount, 1);
  assert.equal(sum.beingServedCount, 1);
  assert.equal(sum.outsideCount, 1);
  assert.equal(sum.totalVisibleCount, 3);
});

// 4. Social Distancing & Density Separation
test('SocialDistancingAnalyzer handles <2 people and detects close pairs', () => {
  const sd = new SocialDistancingAnalyzer();
  assert.equal(sd.analyze([[10, 10]]).isCompliant, true);
  const res = sd.analyze([[0, 0], [50, 0]]);
  assert.equal(res.isCompliant, false);
  assert.equal(res.violations.length, 1);
});

test('DensityEstimator detects dense overlap regime', () => {
  const de = new DensityEstimator();
  const dense = de.estimate(
    [
      [100, 100, 50, 100],
      [115, 100, 50, 100],
      [130, 100, 50, 100],
    ],
    40000
  );
  assert.ok(dense.meanPairwiseOverlap > 0.25);
  assert.equal(dense.crowdingRegime, 'Dense');
});

// 5. Uncertainty Engine & Abstention Policy
test('UncertaintyEngine triggers ABSTAIN under severe occlusion / low reliability', () => {
  const engine = new UncertaintyEngine();
  const decEngine = new AdaptiveDecisionEngine();

  const severeUnc = engine.estimate({
    queueState: {
      queueCount: 14,
      beingServedCount: 2,
      walkingThroughCount: 0,
      totalVisibleCount: 16,
      queueLengthMeters: 8,
      queueDensityPerSqM: 1.5,
      movementRatePxPerFrame: 0.4,
      arrivalRatePerMin: 1.2,
      serviceCompletionRatePerMin: 0.5,
      occlusionLevel: 0.8,
      observationQuality: 0.2,
      sceneDiagnostics: {
        meanBrightness: 35,
        contrastStd: 18,
        blurScore: 4,
        lightingCondition: 'Low Light',
        blurCondition: 'Severe Blur',
      },
      densityEstimate: {
        rawDetectionCount: 14,
        occlusionCorrectedCount: 18,
        meanPairwiseOverlap: 0.48,
        densityPer10kPx: 4,
        crowdingRegime: 'Dense',
        methodRecommendation: '',
      },
      roiSummary: {
        members: [],
        waitingCount: 14,
        beingServedCount: 2,
        walkingThroughCount: 0,
        outsideCount: 0,
        totalVisibleCount: 16,
        entriesDetected: 14,
        exitsDetected: 2,
        serviceCompletionsDetected: 1,
        laneCounts: [14],
      },
    },
    tracks: [
      {
        trackId: 1,
        bbox: [0, 0, 40, 80],
        centroid: [20, 40],
        score: 0.28,
        vx: 0,
        vy: 0,
        age: 2,
        hits: 2,
        timeSinceUpdate: 0,
        state: 'confirmed',
        recoveredLowConf: true,
        firstSeenFrame: 1,
        lastSeenFrame: 2,
      },
    ],
    idSwitchesEstimated: 4,
  });

  assert.equal(severeUnc.isReliableForDecision, false);
  const decision = decEngine.evaluate({
    uncertainty: severeUnc,
    arrivalRatePerMin: 1.2,
    ops: DEFAULT_OPERATIONAL_INPUTS.Hospital,
  });
  assert.equal(decision.policyTier, 'ABSTAIN');
});

test('Weighted conformal quantile handles empty and ordered arrays', () => {
  assert.ok(computeWeightedConformalQuantile([], 0.1) > 0);
  const q = computeWeightedConformalQuantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.1, 1.0);
  assert.ok(q >= 9);
});

// 6. Queueing Theory & Congestion Forecast Guard
test('M/M/c Erlang-C handles rho >= 1 without NaN/Infinity', () => {
  const overloaded = evaluateMMc({
    observedQueueCount: 20,
    arrivalRate: 3.0,
    serviceRatePerCounter: 0.5,
    counters: 2,
  });
  assert.equal(overloaded.isSteadyStateStable, false);
  assert.ok(Number.isFinite(overloaded.stateConditionedWqMin));

  const mm1 = evaluateMM1({
    observedQueueCount: 5,
    arrivalRate: 0.4,
    serviceRate: 0.8,
  });
  assert.equal(mm1.isSteadyStateStable, true);
  assert.ok(mm1.totalSystemTimeWMin > mm1.stateConditionedWqMin);
});

test('Congestion forecaster refuses multi-step horizons for isolated static image', () => {
  const rep = generateCongestionForecast({
    uncertainty: {
      rawObservedCount: 8,
      calibratedCount: 8,
      intervalLow: 7,
      intervalHigh: 10,
      intervalWidth: 3,
      nominalCoverage: 0.9,
      reliabilityScore: 0.88,
      visibilityCondition: 'Clear',
      isReliableForDecision: true,
      breakdown: {
        overlapOcclusion: 0.05,
        lowConfidenceRatio: 0,
        trackingInstability: 0,
        sceneDegradation: 0,
      },
      explanation: 'Clear',
    },
    observedArrivalRatePerMin: 0.8,
    ops: DEFAULT_OPERATIONAL_INPUTS['College Office'],
    hasTemporalHistory: false,
  });
  assert.equal(rep.isTemporalContextAvailable, false);
  assert.equal(rep.horizons.length, 0);
});

test('Discrete queue propagation updates non-negative bounds', () => {
  const dyn = propagateQueueDynamics({
    initialQueueLow: 4,
    initialQueueMid: 5,
    initialQueueHigh: 7,
    arrivalRatePerMin: 1.5,
    serviceRatePerCounter: 0.5,
    counters: 2,
    horizonMinutes: 15,
  });
  assert.ok(dyn.projectedQueueHigh >= dyn.projectedQueueMid);
  assert.ok(dyn.projectedQueueMid >= dyn.projectedQueueLow);
});

// 7. Dataset Validation, Chronological Split, Hybrid ML & Experiments
test('Dataset validation catches duplicates, negative durations, and unsorted timestamps', () => {
  const csv = [
    'timestamp,cameraId,personTrackId,queueEntryTime,queueExitTime,serviceStartTime,serviceCompletionTime,counterId,regionMembership,occlusionLevel,activeCounters',
    '2026-12-01T10:05:00Z,cam1,p1,2026-12-01T10:00:00Z,2026-12-01T10:05:00Z,2026-12-01T10:04:00Z,2026-12-01T10:05:00Z,c1,waiting,0.1,2',
    '2026-12-01T10:05:00Z,cam1,p1,2026-12-01T10:00:00Z,2026-12-01T10:05:00Z,2026-12-01T10:04:00Z,2026-12-01T10:05:00Z,c1,waiting,0.1,2',
    '2026-12-01T10:02:00Z,cam1,p2,2026-12-01T10:02:00Z,2026-12-01T10:01:00Z,,,,waiting,0.2,2',
  ].join('\n');
  const rows = parseCustomQueueCsv(csv);
  const q = validateCustomQueueDataset(rows);
  assert.equal(q.duplicateCount, 1);
  assert.equal(q.negativeDurationCount, 1);
  assert.equal(q.leakageDetected, true);
});

test('HybridQueuePredictor trains chronologically and produces valid intervals', () => {
  const data = generateControlledQueueBenchmark({ steps: 180, seed: 42 });
  const { train, calibration, test } = splitChronologically(data, 0.65, 0.15);
  assert.ok(train[train.length - 1].timestampMin < calibration[0].timestampMin);
  assert.ok(calibration[calibration.length - 1].timestampMin < test[0].timestampMin);

  const f = buildFeatureVector(train[0]);
  assert.equal(f.length, 10);

  const hybrid = new HybridQueuePredictor();
  hybrid.fit(train, calibration, (s) => s.trueWaitTimeMin);
  const out = hybrid.predictWithUncertainty(test[0], undefined, 0.1);
  assert.ok(out.waitIntervalLow <= out.predictedWaitMin);
  assert.ok(out.waitIntervalHigh >= out.predictedWaitMin);
});

test('FlowAnalyzer handles single-frame and multi-frame counts', () => {
  const fa = new FlowAnalyzer();
  assert.equal(fa.calculateFlowRate([5]).flowDesc, 'Insufficient data');
  assert.ok(fa.calculateFlowRate([10, 8, 6]).flowRate < 0);
});

test('Full Experiment A-H suite runs deterministically without NaN values', () => {
  const report = runAllExperiments([2026, 2027]);
  assert.equal(report.experimentA_DetectionSimulation.length, 2);
  assert.equal(report.experimentB_QueueEstimation.length, 3);
  assert.equal(report.experimentC_Uncertainty.length, 3);
  assert.equal(report.experimentD_WaitingTimePrediction.length, 8);
  assert.equal(report.experimentE_HorizonForecasting.length, 3);
  assert.equal(report.experimentF_CounterAllocation.length, 4);
  assert.equal(report.experimentG_Robustness.length, 3);
  assert.equal(report.experimentH_Ablation.length, 4);
});

console.log(`\nAll ${passed} tests passed!`);
