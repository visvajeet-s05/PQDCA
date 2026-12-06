import type { Track } from '../core/byteTracker';
import type { QueueStateEstimate } from '../core/queueStateEstimator';

export type VisibilityCondition =
  | 'Clear'
  | 'Mild Occlusion'
  | 'Moderate Occlusion'
  | 'Severe Occlusion';

export interface UncertaintySourceBreakdown {
  overlapOcclusion: number;
  lowConfidenceRatio: number;
  trackingInstability: number;
  sceneDegradation: number;
}

export interface UncertaintyEstimate {
  rawObservedCount: number;
  calibratedCount: number;
  intervalLow: number;
  intervalHigh: number;
  intervalWidth: number;
  nominalCoverage: number; // e.g. 0.90
  reliabilityScore: number; // calibrated [0..1], NOT raw detector score
  visibilityCondition: VisibilityCondition;
  isReliableForDecision: boolean;
  breakdown: UncertaintySourceBreakdown;
  explanation: string;
}

export interface ConformalResidualSample {
  absResidual: number;
  signedError: number; // y_true - y_hat
  occlusionScore: number;
}

/**
 * Exponentially weighted Non-Exchangeable Conformal Prediction (NEX-CP) quantile
 * following Schlembach et al. (2025) / Barber et al. weighting principle.
 */
export function computeWeightedConformalQuantile(
  residuals: number[],
  alpha = 0.1,
  decay = 0.94
): number {
  if (residuals.length === 0) return 1.5;

  const n = residuals.length;
  const pairs = residuals.map((r, idx) => ({
    r: Math.abs(r),
    w: Math.pow(decay, n - 1 - idx),
  }));

  const totalW = pairs.reduce((s, p) => s + p.w, 0);
  const target = (1 - alpha) * totalW;

  pairs.sort((a, b) => a.r - b.r);
  let cum = 0;
  for (const p of pairs) {
    cum += p.w;
    if (cum >= target) {
      return p.r;
    }
  }
  return pairs[pairs.length - 1].r;
}

export class UncertaintyEngine {
  private historicalResiduals: number[] = [0.8, 1.0, 1.2, 0.9, 1.4, 1.1, 1.5];

  updateResiduals(newAbsResiduals: number[]): void {
    if (newAbsResiduals.length > 0) {
      this.historicalResiduals = [
        ...this.historicalResiduals.slice(-40),
        ...newAbsResiduals,
      ];
    }
  }

  estimate(params: {
    queueState: QueueStateEstimate;
    tracks: Track[];
    idSwitchesEstimated: number;
    alpha?: number;
  }): UncertaintyEstimate {
    const { queueState, tracks, idSwitchesEstimated, alpha = 0.1 } = params;
    const rawCount = queueState.queueCount;

    const overlapOcclusion = Math.min(
      1,
      queueState.densityEstimate.meanPairwiseOverlap * 1.8
    );

    const lowConfidenceRatio =
      tracks.length > 0
        ? tracks.filter((t) => t.score < 0.48 || t.recoveredLowConf).length /
          tracks.length
        : 0;

    const trackingInstability =
      tracks.length > 0
        ? Math.min(1, idSwitchesEstimated / Math.max(3, tracks.length * 2))
        : 0;

    const diag = queueState.sceneDiagnostics;
    const sceneDegradation = Math.min(
      1,
      (diag.lightingCondition === 'Normal' ? 0 : 0.45) +
        (diag.blurCondition === 'Severe Blur'
          ? 0.5
          : diag.blurCondition === 'Moderate Blur'
            ? 0.2
            : 0)
    );

    // Weighted observation uncertainty score [0..1]
    const uncertaintyIndex = Math.min(
      1,
      0.42 * overlapOcclusion +
        0.24 * lowConfidenceRatio +
        0.16 * trackingInstability +
        0.18 * sceneDegradation
    );

    const reliabilityScore = Math.round((1 - uncertaintyIndex) * 1000) / 1000;

    // Occlusion undercounting bias correction (Kerner et al. partial-visibility principle):
    // When overlap/degradation rises, visual detectors systematically undercount hidden subjects.
    const biasFactor =
      1 + 0.18 * overlapOcclusion + 0.08 * sceneDegradation;
    const calibratedCount =
      Math.round(rawCount * biasFactor * 10) / 10;

    // Normalized non-exchangeable conformal quantile scaled by local uncertainty regime
    const baseQuantile = computeWeightedConformalQuantile(
      this.historicalResiduals,
      alpha
    );
    const localDifficultyMultiplier =
      0.75 + 1.45 * uncertaintyIndex + 0.05 * Math.sqrt(Math.max(1, rawCount));
    const halfWidth = Math.max(
      rawCount === 0 ? 0 : 1,
      Math.round(baseQuantile * localDifficultyMultiplier)
    );

    const intervalLow = Math.max(0, Math.floor(calibratedCount - halfWidth));
    const intervalHigh = Math.ceil(calibratedCount + halfWidth);

    let visibilityCondition: VisibilityCondition = 'Clear';
    if (uncertaintyIndex >= 0.55) {
      visibilityCondition = 'Severe Occlusion';
    } else if (uncertaintyIndex >= 0.35) {
      visibilityCondition = 'Moderate Occlusion';
    } else if (uncertaintyIndex >= 0.16) {
      visibilityCondition = 'Mild Occlusion';
    }

    const isReliableForDecision = reliabilityScore >= 0.52;

    const reasons: string[] = [];
    if (overlapOcclusion > 0.22) reasons.push('person-to-person overlap');
    if (lowConfidenceRatio > 0.25) reasons.push('low-confidence detections');
    if (trackingInstability > 0.2) reasons.push('track ID switches');
    if (sceneDegradation > 0.15) {
      reasons.push(
        `${diag.lightingCondition.toLowerCase()} / ${diag.blurCondition.toLowerCase()}`
      );
    }

    const explanation =
      reasons.length > 0
        ? `${visibilityCondition} driven by ${reasons.join(', ')}.`
        : 'Clear visual field with stable high-confidence tracking.';

    return {
      rawObservedCount: rawCount,
      calibratedCount,
      intervalLow,
      intervalHigh,
      intervalWidth: intervalHigh - intervalLow,
      nominalCoverage: 1 - alpha,
      reliabilityScore,
      visibilityCondition,
      isReliableForDecision,
      breakdown: {
        overlapOcclusion: Math.round(overlapOcclusion * 1000) / 1000,
        lowConfidenceRatio: Math.round(lowConfidenceRatio * 1000) / 1000,
        trackingInstability: Math.round(trackingInstability * 1000) / 1000,
        sceneDegradation: Math.round(sceneDegradation * 1000) / 1000,
      },
      explanation,
    };
  }
}

export function evaluateCalibrationMetrics(
  yTrue: number[],
  lows: number[],
  highs: number[],
  predictedScores: number[],
  alpha = 0.1
): {
  mae: number;
  rmse: number;
  bias: number;
  coverage: number;
  meanWidth: number;
  ece: number;
  winklerScore: number;
} {
  const n = yTrue.length;
  if (n === 0) {
    return {
      mae: 0,
      rmse: 0,
      bias: 0,
      coverage: 0,
      meanWidth: 0,
      ece: 0,
      winklerScore: 0,
    };
  }

  let absErr = 0;
  let sqErr = 0;
  let signedSum = 0;
  let covered = 0;
  let widthSum = 0;
  let winklerSum = 0;

  for (let i = 0; i < n; i++) {
    const y = yTrue[i];
    const yhat = predictedScores[i];
    const l = lows[i];
    const u = highs[i];
    const w = u - l;

    absErr += Math.abs(y - yhat);
    sqErr += (y - yhat) ** 2;
    signedSum += yhat - y;
    widthSum += w;

    if (y >= l && y <= u) {
      covered += 1;
      winklerSum += w;
    } else if (y < l) {
      winklerSum += w + (2 / alpha) * (l - y);
    } else {
      winklerSum += w + (2 / alpha) * (y - u);
    }
  }

  const coverage = covered / n;
  const ece = Math.abs(coverage - (1 - alpha));

  return {
    mae: absErr / n,
    rmse: Math.sqrt(sqErr / n),
    bias: signedSum / n,
    coverage,
    meanWidth: widthSum / n,
    ece,
    winklerScore: winklerSum / n,
  };
}
