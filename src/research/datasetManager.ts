import type { QueueObservationSample } from './predictionModels';

export interface CustomQueueRecord {
  timestamp: string;
  cameraId: string;
  personTrackId: string;
  queueEntryTime: string;
  queueExitTime: string;
  serviceStartTime: string;
  serviceCompletionTime: string;
  counterId: string;
  regionMembership: string;
  occlusionLevel: number;
  activeCounters: number;
}

export interface DatasetQualityReport {
  totalRecords: number;
  validRecords: number;
  duplicateCount: number;
  missingFieldCount: number;
  chronologicalOrderValid: boolean;
  negativeDurationCount: number;
  leakageDetected: boolean;
  warnings: string[];
  trainCount: number;
  calibrationCount: number;
  testCount: number;
}

export function validateCustomQueueDataset(
  records: CustomQueueRecord[]
): DatasetQualityReport {
  const seen = new Set<string>();
  let duplicateCount = 0;
  let missingFieldCount = 0;
  let negativeDurationCount = 0;
  let chronologicalOrderValid = true;
  let prevTs = -Infinity;
  let validRecords = 0;
  const warnings: string[] = [];

  for (const r of records) {
    const key = `${r.timestamp}|${r.cameraId}|${r.personTrackId}|${r.counterId}`;
    if (seen.has(key)) {
      duplicateCount++;
      continue;
    }
    seen.add(key);

    const hasMissing =
      !r.timestamp ||
      !r.cameraId ||
      !r.personTrackId ||
      !r.queueEntryTime ||
      !r.queueExitTime ||
      !Number.isFinite(r.activeCounters) ||
      r.activeCounters <= 0;
    if (hasMissing) {
      missingFieldCount++;
      continue;
    }

    const ts = Date.parse(r.timestamp);
    const entryMs = Date.parse(r.queueEntryTime);
    const exitMs = Date.parse(r.queueExitTime);
    if (Number.isNaN(ts) || Number.isNaN(entryMs) || Number.isNaN(exitMs)) {
      missingFieldCount++;
      continue;
    }
    if (ts < prevTs) {
      chronologicalOrderValid = false;
    }
    prevTs = ts;

    if (exitMs < entryMs) {
      negativeDurationCount++;
      continue;
    }

    validRecords++;
  }

  if (!chronologicalOrderValid) {
    warnings.push(
      'Timestamps are not strictly non-decreasing; sorting chronologically prior to split to prevent temporal leakage.'
    );
  }
  if (duplicateCount > 0) {
    warnings.push(`Removed ${duplicateCount} duplicate annotation row(s).`);
  }
  if (missingFieldCount > 0) {
    warnings.push(`${missingFieldCount} row(s) missing mandatory fields.`);
  }
  if (negativeDurationCount > 0) {
    warnings.push(`${negativeDurationCount} row(s) have exitTime < entryTime.`);
  }

  const trainCount = Math.floor(validRecords * 0.7);
  const calibrationCount = Math.floor(validRecords * 0.15);
  const testCount = Math.max(0, validRecords - trainCount - calibrationCount);

  return {
    totalRecords: records.length,
    validRecords,
    duplicateCount,
    missingFieldCount,
    chronologicalOrderValid,
    negativeDurationCount,
    leakageDetected: !chronologicalOrderValid,
    warnings,
    trainCount,
    calibrationCount,
    testCount,
  };
}

export function parseCustomQueueCsv(csvText: string): CustomQueueRecord[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.trim());
  const out: CustomQueueRecord[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });
    out.push({
      timestamp: row.timestamp ?? '',
      cameraId: row.cameraId ?? '',
      personTrackId: row.personTrackId ?? '',
      queueEntryTime: row.queueEntryTime ?? '',
      queueExitTime: row.queueExitTime ?? '',
      serviceStartTime: row.serviceStartTime ?? '',
      serviceCompletionTime: row.serviceCompletionTime ?? '',
      counterId: row.counterId ?? '',
      regionMembership: row.regionMembership ?? 'waiting',
      occlusionLevel: Number(row.occlusionLevel ?? '0'),
      activeCounters: Number(row.activeCounters ?? '1'),
    });
  }
  return out;
}

/**
 * Deterministic PRNG (Mulberry32) for reproducible controlled queue simulation benchmarks.
 */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function samplePoisson(lambda: number, rng: () => number): number {
  const L = Math.exp(-Math.min(20, lambda));
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rng();
  } while (p > L);
  return k - 1;
}

/**
 * Controlled non-stationary discrete-event queue trajectory simulator with
 * realistic partial-visibility / occlusion observation noise.
 * Explicitly marked as Controlled Synthetic Queue Benchmark (NOT real CCTV data).
 */
export function generateControlledQueueBenchmark(params: {
  steps?: number;
  seed?: number;
  occlusionRegime?: 'low' | 'mixed' | 'high';
  surgeEnabled?: boolean;
}): QueueObservationSample[] {
  const {
    steps = 360,
    seed = 2026,
    occlusionRegime = 'mixed',
    surgeEnabled = true,
  } = params;

  const rng = createSeededRng(seed);
  const rawTrajectory: Array<{
    t: number;
    trueQ: number;
    arrivalRate: number;
    serviceRate: number;
    counters: number;
    occlusion: number;
    trueWait: number;
  }> = [];

  let q = 4;
  for (let t = 0; t < steps; t++) {
    // Non-stationary sinusoidal + rush-hour arrival wave
    const wave = 0.65 + 0.55 * Math.sin((2 * Math.PI * t) / 120);
    const surge =
      surgeEnabled && t >= 150 && t <= 200 ? 0.65 : 0;
    const arrivalRate = Math.max(0.25, wave + surge);
    const serviceRate = 0.35;
    const counters = t % 90 < 45 ? 2 : 3;

    const arrivals = samplePoisson(arrivalRate, rng);
    const maxServices = samplePoisson(counters * serviceRate, rng);
    const completed = Math.min(q + arrivals, maxServices);
    q = Math.max(0, q + arrivals - completed);

    // True customer waiting time in system simulation (nonlinear congestion + service jitter)
    const cap = counters * serviceRate;
    const rho = arrivalRate / cap;
    const baseWait = q / cap + (rho > 0.85 ? 1.8 * (rho - 0.85) * 6 : 0);
    const serviceNoise = (rng() - 0.5) * 1.4 + (rng() < 0.08 ? 2.2 : 0);
    const trueWait = Math.max(0.3, baseWait + serviceNoise);

    let occlusion = 0.12 + 0.014 * Math.min(25, q) + rng() * 0.1;
    if (occlusionRegime === 'low') occlusion *= 0.45;
    if (occlusionRegime === 'high') occlusion = Math.min(0.85, occlusion * 1.8 + 0.18);
    occlusion = Math.min(0.9, Math.max(0.02, occlusion));

    rawTrajectory.push({
      t,
      trueQ: q,
      arrivalRate,
      serviceRate,
      counters,
      occlusion,
      trueWait,
    });
  }

  // Convert true trajectory into imperfect visual observations + future ground truth horizons
  const samples: QueueObservationSample[] = [];
  for (let t = 0; t < steps; t++) {
    const cur = rawTrajectory[t];
    // Occlusion causes systematic undercounting + detection variance
    const missProb = 0.24 * cur.occlusion;
    const falsePos = rng() < 0.08 ? 1 : 0;
    let detected = 0;
    for (let p = 0; p < cur.trueQ; p++) {
      if (rng() > missProb) detected++;
    }
    const observedQueueCount = Math.max(0, detected + falsePos);

    // Calibrated bias-corrected estimate & conformal-style observation interval
    const biasCorr = 1 + 0.18 * cur.occlusion;
    const calibratedQueueCount = Math.round(observedQueueCount * biasCorr * 10) / 10;
    const halfW = Math.max(
      1,
      Math.round(0.9 + 2.4 * cur.occlusion + 0.08 * Math.sqrt(observedQueueCount))
    );

    const f5 = rawTrajectory[Math.min(steps - 1, t + 5)];
    const f15 = rawTrajectory[Math.min(steps - 1, t + 15)];
    const f30 = rawTrajectory[Math.min(steps - 1, t + 30)];

    samples.push({
      timestampMin: t,
      trueQueueCount: cur.trueQ,
      observedQueueCount,
      calibratedQueueCount,
      queueLow: Math.max(0, Math.floor(calibratedQueueCount - halfW)),
      queueHigh: Math.ceil(calibratedQueueCount + halfW),
      arrivalRatePerMin: Math.round(cur.arrivalRate * 100) / 100,
      serviceRatePerCounter: cur.serviceRate,
      activeCounters: cur.counters,
      occlusionLevel: Math.round(cur.occlusion * 1000) / 1000,
      trueWaitTimeMin: Math.round(cur.trueWait * 100) / 100,
      futureQueue5m: f5.trueQ,
      futureQueue15m: f15.trueQ,
      futureQueue30m: f30.trueQ,
      futureWait5m: f5.trueWait,
      futureWait15m: f15.trueWait,
      futureWait30m: f30.trueWait,
    });
  }

  return samples;
}

export function splitChronologically<T>(
  data: T[],
  trainRatio = 0.7,
  calRatio = 0.15
): { train: T[]; calibration: T[]; test: T[] } {
  const n = data.length;
  const trainEnd = Math.floor(n * trainRatio);
  const calEnd = Math.floor(n * (trainRatio + calRatio));
  return {
    train: data.slice(0, trainEnd),
    calibration: data.slice(trainEnd, calEnd),
    test: data.slice(calEnd),
  };
}
