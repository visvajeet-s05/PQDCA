export interface QueueingModelOutput {
  modelName: 'M/M/1' | 'M/M/c';
  arrivalRate: number;
  serviceRatePerCounter: number;
  counters: number;
  totalServiceCapacity: number;
  utilizationRho: number;
  isSteadyStateStable: boolean;
  delayProbabilityErlangC: number;
  steadyStateWqMin: number;
  stateConditionedWqMin: number; // Wq conditioned on observed queue count Q
  totalSystemTimeWMin: number; // W = Wq + 1/mu
  expectedQueueLengthLq: number;
}

function factorial(n: number): number {
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

/**
 * Exact Erlang-C delay probability C(c, a) where a = lambda / mu.
 */
export function erlangC(c: number, arrivalRate: number, serviceRate: number): number {
  if (c <= 0 || serviceRate <= 0 || arrivalRate <= 0) return 0;
  const a = arrivalRate / serviceRate;
  const rho = a / c;
  if (rho >= 1) return 1.0;

  let sumTerms = 0;
  for (let k = 0; k < c; k++) {
    sumTerms += Math.pow(a, k) / factorial(k);
  }
  const cTerm = (Math.pow(a, c) / factorial(c)) * (1 / (1 - rho));
  const p0 = 1 / (sumTerms + cTerm);
  return cTerm * p0;
}

export function evaluateMM1(params: {
  observedQueueCount: number;
  arrivalRate: number;
  serviceRate: number;
}): QueueingModelOutput {
  const { observedQueueCount, arrivalRate, serviceRate } = params;
  const safeMu = Math.max(1e-6, serviceRate);
  const rho = arrivalRate / safeMu;
  const stable = rho < 0.99;

  const steadyStateWq = stable
    ? rho / (safeMu * (1 - rho))
    : (observedQueueCount + 1) / safeMu;

  // Conditioned on current observed queue Q ahead of an arriving customer:
  // Wq ≈ (Q + 0.5) / mu when accounting for partial service + remaining queue
  const stateConditionedWq =
    observedQueueCount > 0
      ? (observedQueueCount + 0.5) / safeMu
      : stable
        ? steadyStateWq
        : 0;

  const expectedLq = stable ? (rho * rho) / (1 - rho) : observedQueueCount;

  return {
    modelName: 'M/M/1',
    arrivalRate,
    serviceRatePerCounter: safeMu,
    counters: 1,
    totalServiceCapacity: safeMu,
    utilizationRho: rho,
    isSteadyStateStable: stable,
    delayProbabilityErlangC: Math.min(1, rho),
    steadyStateWqMin: steadyStateWq,
    stateConditionedWqMin: stateConditionedWq,
    totalSystemTimeWMin: stateConditionedWq + 1 / safeMu,
    expectedQueueLengthLq: expectedLq,
  };
}

export function evaluateMMc(params: {
  observedQueueCount: number;
  arrivalRate: number;
  serviceRatePerCounter: number;
  counters: number;
}): QueueingModelOutput {
  const { observedQueueCount, arrivalRate, serviceRatePerCounter, counters } =
    params;
  const c = Math.max(1, Math.round(counters));
  const safeMu = Math.max(1e-6, serviceRatePerCounter);
  const totalCap = c * safeMu;
  const rho = arrivalRate / totalCap;
  const stable = rho < 0.99;

  const cProb = erlangC(c, arrivalRate, safeMu);
  const transientCapWq = (observedQueueCount + 1.5) / totalCap;
  const rawSteadyWq = stable
    ? cProb / Math.max(1e-6, totalCap - arrivalRate)
    : transientCapWq;
  const steadyStateWq = Math.min(rawSteadyWq, transientCapWq * 1.35);

  const expectedLq = stable
    ? Math.min(observedQueueCount * 1.5 + 2, (cProb * rho) / Math.max(1e-6, 1 - rho))
    : observedQueueCount;

  // State-conditioned expected waiting time for a customer joining behind Q waiting customers
  const baseCondWq = observedQueueCount / totalCap;
  const stateConditionedWq =
    0.78 * baseCondWq + 0.22 * steadyStateWq;

  return {
    modelName: 'M/M/c',
    arrivalRate,
    serviceRatePerCounter: safeMu,
    counters: c,
    totalServiceCapacity: totalCap,
    utilizationRho: rho,
    isSteadyStateStable: stable,
    delayProbabilityErlangC: cProb,
    steadyStateWqMin: steadyStateWq,
    stateConditionedWqMin: Math.max(0, stateConditionedWq),
    totalSystemTimeWMin: Math.max(0, stateConditionedWq) + 1 / safeMu,
    expectedQueueLengthLq: expectedLq,
  };
}

/**
 * Propagate discrete queue balance Q(t+1) = max(0, Q(t) + A(t) - S(t)) over H minutes.
 */
export function propagateQueueDynamics(params: {
  initialQueueLow: number;
  initialQueueMid: number;
  initialQueueHigh: number;
  arrivalRatePerMin: number;
  serviceRatePerCounter: number;
  counters: number;
  horizonMinutes: number;
}): {
  projectedQueueLow: number;
  projectedQueueMid: number;
  projectedQueueHigh: number;
  netRatePerMin: number;
} {
  const {
    initialQueueLow,
    initialQueueMid,
    initialQueueHigh,
    arrivalRatePerMin,
    serviceRatePerCounter,
    counters,
    horizonMinutes,
  } = params;

  const cap = Math.max(1e-6, counters * serviceRatePerCounter);
  const netRatePerMin = arrivalRatePerMin - cap;

  // Arrival uncertainty scales with sqrt(lambda * H) for Poisson arrivals
  const arrivalStd = Math.sqrt(Math.max(0.1, arrivalRatePerMin * horizonMinutes));
  const serviceStd = Math.sqrt(Math.max(0.1, cap * horizonMinutes)) * 0.4;
  const combinedMargin = 1.645 * Math.sqrt(arrivalStd ** 2 + serviceStd ** 2);

  let qLow = initialQueueLow;
  let qMid = initialQueueMid;
  let qHigh = initialQueueHigh;

  for (let m = 0; m < horizonMinutes; m++) {
    qLow = Math.max(0, qLow + arrivalRatePerMin - cap);
    qMid = Math.max(0, qMid + arrivalRatePerMin - cap);
    qHigh = Math.max(0, qHigh + arrivalRatePerMin - cap);
  }

  return {
    projectedQueueLow: Math.max(0, Math.round(qLow - combinedMargin * 0.35)),
    projectedQueueMid: Math.max(0, Math.round(qMid * 10) / 10),
    projectedQueueHigh: Math.ceil(qHigh + combinedMargin * 0.45),
    netRatePerMin,
  };
}
