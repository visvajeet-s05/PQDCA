import type { OperationalInputs } from './operationalConfig';
import { evaluateMMc, propagateQueueDynamics } from './queueingTheory';
import type { UncertaintyEstimate } from './uncertaintyEngine';

export type CongestionLevel = 'Normal' | 'Moderate' | 'High' | 'Critical';

export interface HorizonForecast {
  horizonMinutes: 5 | 15 | 30;
  predictedQueueMid: number;
  predictedQueueLow: number;
  predictedQueueHigh: number;
  predictedWaitMidMin: number;
  predictedWaitLowMin: number;
  predictedWaitHighMin: number;
  expectedArrivalRatePerMin: number;
  expectedServiceRatePerMin: number;
  congestionLevel: CongestionLevel;
}

export interface CongestionForecastReport {
  isTemporalContextAvailable: boolean;
  temporalWarning: string | null;
  currentCongestion: CongestionLevel;
  predictedPeakCongestion: CongestionLevel;
  timeToCriticalMinutes: number | null;
  expectedGrowthPer10Min: number;
  horizons: HorizonForecast[];
  earlyWarningAlerts: string[];
}

export function classifyCongestion(
  waitTimeMin: number,
  utilizationRho: number,
  slaWaitThresholdMin: number
): CongestionLevel {
  if (waitTimeMin >= slaWaitThresholdMin * 1.5 || utilizationRho >= 1.15) {
    return 'Critical';
  }
  if (waitTimeMin >= slaWaitThresholdMin || utilizationRho >= 0.92) {
    return 'High';
  }
  if (waitTimeMin >= slaWaitThresholdMin * 0.55 || utilizationRho >= 0.7) {
    return 'Moderate';
  }
  return 'Normal';
}

export function generateCongestionForecast(params: {
  uncertainty: UncertaintyEstimate;
  observedArrivalRatePerMin: number;
  ops: OperationalInputs;
  hasTemporalHistory: boolean;
}): CongestionForecastReport {
  const { uncertainty, observedArrivalRatePerMin, ops, hasTemporalHistory } =
    params;

  // Use observed arrival rate when temporal data exists, otherwise explicit operational baseline
  const arrivalRate =
    hasTemporalHistory && observedArrivalRatePerMin > 0
      ? observedArrivalRatePerMin
      : (ops.historicalArrivalRatePerMin ?? 0);

  const totalCapacity = Math.max(
    1e-6,
    ops.activeCounters * ops.serviceRatePerCounterPerMin
  );
  const currentRho = arrivalRate / totalCapacity;

  const currentMmc = evaluateMMc({
    observedQueueCount: uncertainty.calibratedCount,
    arrivalRate,
    serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
    counters: ops.activeCounters,
  });

  const currentCongestion = classifyCongestion(
    currentMmc.stateConditionedWqMin,
    currentRho,
    ops.slaWaitThresholdMin
  );

  // Enforce Part 7 rule: Do not generate multi-step temporal forecasts from an isolated image without temporal history
  if (!hasTemporalHistory) {
    return {
      isTemporalContextAvailable: false,
      temporalWarning:
        'Isolated static image: multi-step temporal forecast suppressed because dynamic arrival/service history is unavailable without video or time-series records.',
      currentCongestion,
      predictedPeakCongestion: currentCongestion,
      timeToCriticalMinutes: null,
      expectedGrowthPer10Min: 0,
      horizons: [],
      earlyWarningAlerts: [
        'Temporal forecasting requires video input or historical time-series observations.',
      ],
    };
  }

  const horizons: HorizonForecast[] = ([5, 15, 30] as const).map((h) => {
    const dyn = propagateQueueDynamics({
      initialQueueLow: uncertainty.intervalLow,
      initialQueueMid: uncertainty.calibratedCount,
      initialQueueHigh: uncertainty.intervalHigh,
      arrivalRatePerMin: arrivalRate,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: ops.activeCounters,
      horizonMinutes: h,
    });

    const wLow = evaluateMMc({
      observedQueueCount: dyn.projectedQueueLow,
      arrivalRate,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: ops.activeCounters,
    }).stateConditionedWqMin;

    const wMid = evaluateMMc({
      observedQueueCount: dyn.projectedQueueMid,
      arrivalRate,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: ops.activeCounters,
    }).stateConditionedWqMin;

    const wHigh = evaluateMMc({
      observedQueueCount: dyn.projectedQueueHigh,
      arrivalRate,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: ops.activeCounters,
    }).stateConditionedWqMin;

    return {
      horizonMinutes: h,
      predictedQueueMid: dyn.projectedQueueMid,
      predictedQueueLow: dyn.projectedQueueLow,
      predictedQueueHigh: dyn.projectedQueueHigh,
      predictedWaitMidMin: Math.round(wMid * 10) / 10,
      predictedWaitLowMin: Math.round(wLow * 10) / 10,
      predictedWaitHighMin: Math.round(wHigh * 10) / 10,
      expectedArrivalRatePerMin: Math.round(arrivalRate * 100) / 100,
      expectedServiceRatePerMin: Math.round(totalCapacity * 100) / 100,
      congestionLevel: classifyCongestion(
        wMid,
        currentRho,
        ops.slaWaitThresholdMin
      ),
    };
  });

  const severityRank: Record<CongestionLevel, number> = {
    Normal: 0,
    Moderate: 1,
    High: 2,
    Critical: 3,
  };
  let predictedPeakCongestion = currentCongestion;
  for (const hz of horizons) {
    if (severityRank[hz.congestionLevel] > severityRank[predictedPeakCongestion]) {
      predictedPeakCongestion = hz.congestionLevel;
    }
  }

  const netRate = arrivalRate - totalCapacity;
  const criticalQueueThreshold =
    ops.slaWaitThresholdMin * 1.5 * totalCapacity;
  let timeToCriticalMinutes: number | null = null;
  if (uncertainty.calibratedCount >= criticalQueueThreshold) {
    timeToCriticalMinutes = 0;
  } else if (netRate > 0.02) {
    timeToCriticalMinutes = Math.round(
      (criticalQueueThreshold - uncertainty.calibratedCount) / netRate
    );
  }

  const earlyWarningAlerts: string[] = [];
  if (timeToCriticalMinutes !== null && timeToCriticalMinutes <= 30) {
    earlyWarningAlerts.push(
      `EARLY WARNING: Queue projected to reach Critical congestion in ~${timeToCriticalMinutes} min.`
    );
  }
  if (netRate > 0.15) {
    earlyWarningAlerts.push(
      `QUEUE GROWTH: Arrival rate (${arrivalRate.toFixed(2)}/min) exceeds current service capacity (${totalCapacity.toFixed(2)}/min).`
    );
  }
  if (horizons.some((h) => h.predictedWaitHighMin > ops.slaWaitThresholdMin * 1.5)) {
    earlyWarningAlerts.push(
      'UPPER-BOUND SLA RISK: 90% uncertainty upper bound exceeds critical wait threshold.'
    );
  }

  return {
    isTemporalContextAvailable: true,
    temporalWarning: null,
    currentCongestion,
    predictedPeakCongestion,
    timeToCriticalMinutes,
    expectedGrowthPer10Min: Math.round(netRate * 10 * 10) / 10,
    horizons,
    earlyWarningAlerts,
  };
}
