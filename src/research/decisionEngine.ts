import type { OperationalInputs } from './operationalConfig';
import { evaluateMMc } from './queueingTheory';
import type { UncertaintyEstimate } from './uncertaintyEngine';

export type DecisionPolicyTier =
  | 'RECOMMEND'
  | 'CAUTIOUS'
  | 'ABSTAIN'
  | 'MAINTAIN';

export interface CounterAllocationCandidate {
  counters: number;
  expectedWaitMin: number;
  upperBoundWaitMin: number;
  operatingCostPerHr: number;
  slaRiskPenalty: number;
  objectiveScoreJ: number;
  utilizationRho: number;
  waitReductionVsCurrentMin: number;
}

export interface DecisionRecommendation {
  policyTier: DecisionPolicyTier;
  actionTitle: string;
  recommendedCounters: number;
  currentCounters: number;
  confidenceLabel: 'High' | 'Moderate' | 'Low (Unreliable)';
  explanation: string;
  requiresAdminApproval: boolean;
  candidates: CounterAllocationCandidate[];
  comparisonMethods: {
    fixedCounters: number;
    ruleBasedCounters: number;
    deterministicQueueingCounters: number;
    proposedUncertaintyCounters: number;
  };
  estimatedImpact: {
    waitReductionMin: number;
    utilizationPct: number;
    additionalHourlyCost: number;
    riskReductionPct: number;
    impactType: 'Simulated Model Estimate';
  };
}

export class AdaptiveDecisionEngine {
  evaluate(params: {
    uncertainty: UncertaintyEstimate;
    arrivalRatePerMin: number;
    ops: OperationalInputs;
  }): DecisionRecommendation {
    const { uncertainty, arrivalRatePerMin, ops } = params;

    const maxFeasible = Math.max(
      ops.minCounters,
      Math.min(ops.maxCounters, ops.availableStaff)
    );
    const minFeasible = Math.min(ops.minCounters, maxFeasible);
    const currentC = Math.max(minFeasible, Math.min(maxFeasible, ops.activeCounters));

    const currentMmc = evaluateMMc({
      observedQueueCount: uncertainty.calibratedCount,
      arrivalRate: arrivalRatePerMin,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: currentC,
    });

    const candidates: CounterAllocationCandidate[] = [];

    for (let x = minFeasible; x <= maxFeasible; x++) {
      const midEval = evaluateMMc({
        observedQueueCount: uncertainty.calibratedCount,
        arrivalRate: arrivalRatePerMin,
        serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
        counters: x,
      });
      const highEval = evaluateMMc({
        observedQueueCount: uncertainty.intervalHigh,
        arrivalRate: arrivalRatePerMin,
        serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
        counters: x,
      });

      const expectedWaitMin = midEval.stateConditionedWqMin;
      const upperBoundWaitMin = highEval.stateConditionedWqMin;
      const operatingCostPerHr = x * ops.hourlyStaffCost;

      // Tail congestion / SLA violation risk computed using uncertainty upper bound Q_high
      const excessOverSla = Math.max(
        0,
        upperBoundWaitMin - ops.slaWaitThresholdMin
      );
      const instabilityPenalty = highEval.utilizationRho >= 0.98 ? 4.0 : 0;
      const slaRiskPenalty = excessOverSla * 0.6 + instabilityPenalty;

      // J(x) = alpha * W(x) + beta * C(x) + gamma * R(x)
      const normalizedCost = (x - currentC) * (ops.hourlyStaffCost / 15);
      const objectiveScoreJ =
        ops.weights.alphaWait * expectedWaitMin +
        ops.weights.betaCost * Math.max(0, normalizedCost) +
        ops.weights.gammaRisk * slaRiskPenalty;

      candidates.push({
        counters: x,
        expectedWaitMin: Math.round(expectedWaitMin * 10) / 10,
        upperBoundWaitMin: Math.round(upperBoundWaitMin * 10) / 10,
        operatingCostPerHr,
        slaRiskPenalty: Math.round(slaRiskPenalty * 100) / 100,
        objectiveScoreJ: Math.round(objectiveScoreJ * 100) / 100,
        utilizationRho: Math.round(midEval.utilizationRho * 1000) / 1000,
        waitReductionVsCurrentMin:
          Math.round((currentMmc.stateConditionedWqMin - expectedWaitMin) * 10) /
          10,
      });
    }

    // 1. Fixed baseline: always keeps currentC
    const fixedCounters = currentC;

    // 2. Rule-based baseline: add 1 if rawObservedCount > 10
    const ruleBasedCounters =
      uncertainty.rawObservedCount > 10 && currentC < maxFeasible
        ? currentC + 1
        : currentC;

    // 3. Deterministic queueing baseline: minimize J without upper-bound uncertainty R(x)
    let detBestC = currentC;
    let detBestScore = Infinity;
    for (const c of candidates) {
      const detScore =
        ops.weights.alphaWait * c.expectedWaitMin +
        ops.weights.betaCost * Math.max(0, ((c.counters - currentC) * ops.hourlyStaffCost) / 15);
      if (detScore < detBestScore) {
        detBestScore = detScore;
        detBestC = c.counters;
      }
    }

    // 4. Proposed uncertainty-aware optimization: minimize full J(x)
    const bestCandidate = candidates.reduce((best, cur) =>
      cur.objectiveScoreJ < best.objectiveScoreJ ? cur : best
    );
    const currentCandidate =
      candidates.find((c) => c.counters === currentC) ?? candidates[0];

    // Check sensitivity across interval [intervalLow, intervalHigh]
    const lowEvalAtCurrent = evaluateMMc({
      observedQueueCount: uncertainty.intervalLow,
      arrivalRate: arrivalRatePerMin,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: currentC,
    });
    const highEvalAtCurrent = evaluateMMc({
      observedQueueCount: uncertainty.intervalHigh,
      arrivalRate: arrivalRatePerMin,
      serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
      counters: currentC,
    });

    const intervalCrossesSla =
      lowEvalAtCurrent.stateConditionedWqMin < ops.slaWaitThresholdMin &&
      highEvalAtCurrent.stateConditionedWqMin >= ops.slaWaitThresholdMin;

    let policyTier: DecisionPolicyTier = 'MAINTAIN';
    let actionTitle = 'Maintain Current Counter Allocation';
    let confidenceLabel: DecisionRecommendation['confidenceLabel'] = 'High';
    let explanation = '';
    let recommendedCounters = bestCandidate.counters;

    if (!ops.isWithinOperatingHours) {
      policyTier = 'ABSTAIN';
      recommendedCounters = currentC;
      confidenceLabel = 'Low (Unreliable)';
      actionTitle = 'Abstain — Outside Operating Hours';
      explanation =
        'Facility is outside configured operating hours; automated counter activation is disabled.';
    } else if (
      uncertainty.reliabilityScore < 0.42 ||
      (!uncertainty.isReliableForDecision &&
        lowEvalAtCurrent.stateConditionedWqMin < ops.slaWaitThresholdMin)
    ) {
      policyTier = 'ABSTAIN';
      recommendedCounters = currentC;
      confidenceLabel = 'Low (Unreliable)';
      actionTitle =
        'Abstain from Counter Change — Human Verification Required';
      explanation = `Observation reliability is low (${(uncertainty.reliabilityScore * 100).toFixed(0)}%) due to ${uncertainty.visibilityCondition.toLowerCase()} (${uncertainty.explanation}). Lower bound does not confirm SLA breach, so abstaining to avoid unnecessary staffing cost.`;
    } else if (bestCandidate.counters === currentC) {
      policyTier = 'MAINTAIN';
      confidenceLabel = uncertainty.reliabilityScore >= 0.72 ? 'High' : 'Moderate';
      actionTitle = `Maintain ${currentC} Active Counter${currentC > 1 ? 's' : ''}`;
      explanation = `Current ${currentC} counter(s) achieve optimal objective J=${currentCandidate.objectiveScoreJ.toFixed(2)} with expected wait ${currentCandidate.expectedWaitMin} min (90% interval upper wait ${currentCandidate.upperBoundWaitMin} min <= SLA ${ops.slaWaitThresholdMin} min).`;
    } else if (
      uncertainty.reliabilityScore < 0.72 ||
      intervalCrossesSla
    ) {
      policyTier = 'CAUTIOUS';
      confidenceLabel = 'Moderate';
      const delta = bestCandidate.counters - currentC;
      actionTitle =
        delta > 0
          ? `Cautiously Prepare +${delta} Counter (${currentC} → ${bestCandidate.counters})`
          : `Monitor Queue Before Releasing ${Math.abs(delta)} Counter`;
      explanation = `Predicted wait (${currentCandidate.expectedWaitMin}–${currentCandidate.upperBoundWaitMin} min) approaches or exceeds SLA (${ops.slaWaitThresholdMin} min), reducing J from ${currentCandidate.objectiveScoreJ.toFixed(2)} to ${bestCandidate.objectiveScoreJ.toFixed(2)}. Reliability is moderate (${(uncertainty.reliabilityScore * 100).toFixed(0)}%) due to ${uncertainty.visibilityCondition.toLowerCase()}; verify visually before committing staffing.`;
    } else {
      policyTier = 'RECOMMEND';
      confidenceLabel = 'High';
      const delta = bestCandidate.counters - currentC;
      actionTitle =
        delta > 0
          ? `Activate +${delta} Additional Counter (${currentC} → ${bestCandidate.counters})`
          : `Scale Down ${Math.abs(delta)} Counter (${currentC} → ${bestCandidate.counters})`;
      explanation = `Calibrated queue estimate ${uncertainty.calibratedCount} [${uncertainty.intervalLow}–${uncertainty.intervalHigh}] yields expected wait ${currentCandidate.expectedWaitMin} min (upper bound ${currentCandidate.upperBoundWaitMin} min). Adjusting to ${bestCandidate.counters} counters lowers objective J from ${currentCandidate.objectiveScoreJ.toFixed(2)} to ${bestCandidate.objectiveScoreJ.toFixed(2)}.`;
    }

    const chosen =
      candidates.find((c) => c.counters === recommendedCounters) ??
      currentCandidate;
    const riskReductionPct =
      currentCandidate.slaRiskPenalty > 0
        ? Math.max(
            0,
            Math.round(
              ((currentCandidate.slaRiskPenalty - chosen.slaRiskPenalty) /
                currentCandidate.slaRiskPenalty) *
                100
            )
          )
        : 0;

    return {
      policyTier,
      actionTitle,
      recommendedCounters,
      currentCounters: currentC,
      confidenceLabel,
      explanation,
      requiresAdminApproval: recommendedCounters !== currentC,
      candidates,
      comparisonMethods: {
        fixedCounters,
        ruleBasedCounters,
        deterministicQueueingCounters: detBestC,
        proposedUncertaintyCounters: bestCandidate.counters,
      },
      estimatedImpact: {
        waitReductionMin: chosen.waitReductionVsCurrentMin,
        utilizationPct: Math.min(100, Math.round(chosen.utilizationRho * 100)),
        additionalHourlyCost:
          (chosen.counters - currentC) * ops.hourlyStaffCost,
        riskReductionPct,
        impactType: 'Simulated Model Estimate',
      },
    };
  }
}
