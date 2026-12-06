import { evaluateMMc } from './queueingTheory';
import { computeWeightedConformalQuantile } from './uncertaintyEngine';

export interface QueueObservationSample {
  timestampMin: number;
  trueQueueCount: number;
  observedQueueCount: number;
  calibratedQueueCount: number;
  queueLow: number;
  queueHigh: number;
  arrivalRatePerMin: number;
  serviceRatePerCounter: number;
  activeCounters: number;
  occlusionLevel: number;
  trueWaitTimeMin: number;
  futureQueue5m?: number;
  futureQueue15m?: number;
  futureQueue30m?: number;
  futureWait5m?: number;
  futureWait15m?: number;
  futureWait30m?: number;
}

export interface Predictor {
  name: string;
  fit(X: number[][], y: number[]): void;
  predict(x: number[]): number;
}

/**
 * Extract rich feature vector from queue state + queueing-theory analytical signals.
 */
export function buildFeatureVector(
  sample: QueueObservationSample,
  prevSample?: QueueObservationSample,
  includeQueueingFeatures = true,
  useCalibratedCount = true
): number[] {
  const q = useCalibratedCount
    ? sample.calibratedQueueCount
    : sample.observedQueueCount;
  const dq = prevSample
    ? q - (useCalibratedCount ? prevSample.calibratedQueueCount : prevSample.observedQueueCount)
    : 0;
  const cap = Math.max(
    1e-4,
    sample.activeCounters * sample.serviceRatePerCounter
  );
  const rho = sample.arrivalRatePerMin / cap;

  if (!includeQueueingFeatures) {
    return [
      q,
      dq,
      sample.arrivalRatePerMin,
      sample.serviceRatePerCounter,
      sample.activeCounters,
      sample.occlusionLevel,
      Math.sin((2 * Math.PI * (sample.timestampMin % 1440)) / 1440),
    ];
  }

  const mmc = evaluateMMc({
    observedQueueCount: q,
    arrivalRate: sample.arrivalRatePerMin,
    serviceRatePerCounter: sample.serviceRatePerCounter,
    counters: sample.activeCounters,
  });

  return [
    q,
    dq,
    sample.arrivalRatePerMin,
    sample.serviceRatePerCounter,
    sample.activeCounters,
    rho,
    mmc.stateConditionedWqMin,
    mmc.delayProbabilityErlangC,
    sample.occlusionLevel,
    sample.queueHigh - sample.queueLow,
  ];
}

export class HistoricalAverageModel implements Predictor {
  name = 'Historical Average';
  private mean = 0;

  fit(_X: number[][], y: number[]): void {
    this.mean = y.length > 0 ? y.reduce((a, b) => a + b, 0) / y.length : 0;
  }

  predict(_x: number[]): number {
    return Math.max(0, this.mean);
  }
}

export class LinearRegressionModel implements Predictor {
  name = 'Linear Regression (Ridge)';
  private weights: number[] = [];
  private bias = 0;

  constructor(private l2 = 1e-2, private clampNonNegative = true) {}

  fit(X: number[][], y: number[]): void {
    const n = X.length;
    if (n === 0) return;
    const d = X[0].length;
    const dim = d + 1;

    // Build normal equations (X^T X + l2 * I) w = X^T y
    const A: number[][] = Array.from({ length: dim }, () =>
      new Array<number>(dim).fill(0)
    );
    const b = new Array<number>(dim).fill(0);

    for (let i = 0; i < n; i++) {
      const row = [...X[i], 1];
      for (let j = 0; j < dim; j++) {
        b[j] += row[j] * y[i];
        for (let k = 0; k < dim; k++) {
          A[j][k] += row[j] * row[k];
        }
      }
    }

    for (let j = 0; j < d; j++) {
      A[j][j] += this.l2;
    }
    A[d][d] += 1e-6;

    const sol = solveLinearSystem(A, b);
    this.weights = sol.slice(0, d);
    this.bias = sol[d];
  }

  predict(x: number[]): number {
    let sum = this.bias;
    for (let i = 0; i < this.weights.length; i++) {
      sum += this.weights[i] * (x[i] ?? 0);
    }
    return this.clampNonNegative ? Math.max(0, sum) : sum;
  }
}

interface TreeNode {
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
  value?: number;
}

class DecisionTreeRegressor {
  private root: TreeNode = { value: 0 };

  constructor(
    private maxDepth = 4,
    private minSamplesLeaf = 4,
    private featureSubsetRatio = 1.0,
    private seed = 42
  ) {}

  fit(X: number[][], y: number[]): void {
    const indices = X.map((_, i) => i);
    this.root = this.buildTree(X, y, indices, 0);
  }

  predict(x: number[]): number {
    let node = this.root;
    while (node.value === undefined) {
      const f = node.featureIdx ?? 0;
      const t = node.threshold ?? 0;
      node = (x[f] ?? 0) <= t ? node.left! : node.right!;
    }
    return node.value;
  }

  private buildTree(
    X: number[][],
    y: number[],
    indices: number[],
    depth: number
  ): TreeNode {
    const n = indices.length;
    const mean =
      n > 0 ? indices.reduce((s, i) => s + y[i], 0) / n : 0;

    if (depth >= this.maxDepth || n < this.minSamplesLeaf * 2) {
      return { value: mean };
    }

    const totalFeatures = X[0]?.length ?? 0;
    const candidateFeatures = this.selectFeatures(totalFeatures, depth + n);

    let bestFeature = -1;
    let bestThreshold = 0;
    let bestScore = Infinity;
    let bestLeft: number[] = [];
    let bestRight: number[] = [];

    for (const f of candidateFeatures) {
      const vals = indices.map((i) => X[i][f]).sort((a, b) => a - b);
      // Evaluate up to 10 quantile thresholds per feature for fast exact splits
      const step = Math.max(1, Math.floor(vals.length / 10));
      for (let k = step; k < vals.length - 1; k += step) {
        const thresh = vals[k];
        const left: number[] = [];
        const right: number[] = [];
        let sumL = 0;
        let sumR = 0;

        for (const i of indices) {
          if (X[i][f] <= thresh) {
            left.push(i);
            sumL += y[i];
          } else {
            right.push(i);
            sumR += y[i];
          }
        }

        if (
          left.length < this.minSamplesLeaf ||
          right.length < this.minSamplesLeaf
        ) {
          continue;
        }

        const meanL = sumL / left.length;
        const meanR = sumR / right.length;
        let sse = 0;
        for (const i of left) sse += (y[i] - meanL) ** 2;
        for (const i of right) sse += (y[i] - meanR) ** 2;

        if (sse < bestScore) {
          bestScore = sse;
          bestFeature = f;
          bestThreshold = thresh;
          bestLeft = left;
          bestRight = right;
        }
      }
    }

    if (bestFeature === -1) {
      return { value: mean };
    }

    return {
      featureIdx: bestFeature,
      threshold: bestThreshold,
      left: this.buildTree(X, y, bestLeft, depth + 1),
      right: this.buildTree(X, y, bestRight, depth + 1),
    };
  }

  private selectFeatures(total: number, salt: number): number[] {
    if (this.featureSubsetRatio >= 0.99) {
      return Array.from({ length: total }, (_, i) => i);
    }
    const count = Math.max(1, Math.round(total * this.featureSubsetRatio));
    const indices = Array.from({ length: total }, (_, i) => i);
    // Deterministic Fisher-Yates shuffle
    let s = (this.seed + salt * 2654435761) >>> 0;
    for (let i = indices.length - 1; i > 0; i--) {
      s = (1664525 * s + 1013904223) >>> 0;
      const j = s % (i + 1);
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    return indices.slice(0, count);
  }
}

export class RandomForestRegressor implements Predictor {
  name = 'Random Forest';
  private trees: DecisionTreeRegressor[] = [];

  constructor(private nTrees = 18, private maxDepth = 4) {}

  fit(X: number[][], y: number[]): void {
    this.trees = [];
    const n = X.length;
    if (n === 0) return;

    let rng = 1337;
    for (let t = 0; t < this.nTrees; t++) {
      const sampleX: number[][] = [];
      const sampleY: number[] = [];
      for (let i = 0; i < n; i++) {
        rng = (1664525 * rng + 1013904223) >>> 0;
        const idx = rng % n;
        sampleX.push(X[idx]);
        sampleY.push(y[idx]);
      }
      const tree = new DecisionTreeRegressor(this.maxDepth, 3, 0.7, t + 7);
      tree.fit(sampleX, sampleY);
      this.trees.push(tree);
    }
  }

  predict(x: number[]): number {
    if (this.trees.length === 0) return 0;
    const sum = this.trees.reduce((s, tree) => s + tree.predict(x), 0);
    return Math.max(0, sum / this.trees.length);
  }
}

export class GradientBoostedRegressor implements Predictor {
  name = 'Gradient Boosted Trees (XGBoost-style)';
  private basePred = 0;
  private trees: DecisionTreeRegressor[] = [];

  constructor(
    private nEstimators = 25,
    private learningRate = 0.14,
    private maxDepth = 3
  ) {}

  fit(X: number[][], y: number[]): void {
    const n = X.length;
    if (n === 0) return;
    this.basePred = y.reduce((a, b) => a + b, 0) / n;
    const preds = new Array<number>(n).fill(this.basePred);
    this.trees = [];

    for (let m = 0; m < this.nEstimators; m++) {
      const residuals = y.map((yi, i) => yi - preds[i]);
      const tree = new DecisionTreeRegressor(this.maxDepth, 4, 0.85, m + 99);
      tree.fit(X, residuals);
      this.trees.push(tree);
      for (let i = 0; i < n; i++) {
        preds[i] += this.learningRate * tree.predict(X[i]);
      }
    }
  }

  predict(x: number[]): number {
    let pred = this.basePred;
    for (const tree of this.trees) {
      pred += this.learningRate * tree.predict(x);
    }
    return Math.max(0, pred);
  }
}

/**
 * Temporal State-Space ARX Sequence Predictor (LSTM-equivalent sequence baseline).
 */
export class TemporalSequenceModel implements Predictor {
  name = 'Temporal State-Space (LSTM-equiv)';
  private linear = new LinearRegressionModel(0.05);

  fit(X: number[][], y: number[]): void {
    const augX = X.map((row, idx) => {
      const prev1 = idx > 0 ? X[idx - 1][0] : row[0];
      const prev2 = idx > 1 ? X[idx - 2][0] : prev1;
      const ema = 0.5 * row[0] + 0.3 * prev1 + 0.2 * prev2;
      return [...row, prev1, prev2, ema];
    });
    this.linear.fit(augX, y);
  }

  predict(x: number[], prev1Q?: number, prev2Q?: number): number {
    const p1 = prev1Q ?? x[0];
    const p2 = prev2Q ?? p1;
    const ema = 0.5 * x[0] + 0.3 * p1 + 0.2 * p2;
    return this.linear.predict([...x, p1, p2, ema]);
  }
}

export interface HybridPredictionOutput {
  predictedWaitMin: number;
  waitIntervalLow: number;
  waitIntervalHigh: number;
  predictedQueueCount: number;
  queueingBaselineMin: number;
}

export class HybridQueuePredictor {
  private linearResidual = new LinearRegressionModel(0.1, false);
  private treeResidual = new GradientBoostedRegressor(24, 0.12, 3);
  private normalizedCalResiduals: number[] = [];

  fit(
    trainSamples: QueueObservationSample[],
    calSamples: QueueObservationSample[],
    targetSelector: (s: QueueObservationSample) => number
  ): void {
    const XTrain: number[][] = [];
    const residualTargets: number[] = [];

    for (let i = 0; i < trainSamples.length; i++) {
      const s = trainSamples[i];
      const prev = i > 0 ? trainSamples[i - 1] : undefined;
      const features = buildFeatureVector(s, prev, true, true);
      const mmc = evaluateMMc({
        observedQueueCount: s.calibratedQueueCount,
        arrivalRate: s.arrivalRatePerMin,
        serviceRatePerCounter: s.serviceRatePerCounter,
        counters: s.activeCounters,
      });
      XTrain.push(features);
      residualTargets.push(targetSelector(s) - mmc.stateConditionedWqMin);
    }

    this.linearResidual.fit(XTrain, residualTargets);
    this.treeResidual.fit(XTrain, residualTargets);

    // Compute normalized conformal residuals strictly on chronological calibration split
    this.normalizedCalResiduals = [];
    for (let i = 0; i < calSamples.length; i++) {
      const s = calSamples[i];
      const prev = i > 0 ? calSamples[i - 1] : undefined;
      const pred = this.predictPoint(s, prev);
      const scale = this.uncertaintyScale(s);
      this.normalizedCalResiduals.push(Math.abs(targetSelector(s) - pred) / scale);
    }
  }

  private uncertaintyScale(s: QueueObservationSample): number {
    const obsSpan = Math.max(1, s.queueHigh - s.queueLow);
    const cap = Math.max(0.1, s.activeCounters * s.serviceRatePerCounter);
    return Math.max(0.6, 0.6 + 0.18 * (obsSpan / cap) + 0.6 * s.occlusionLevel);
  }

  predictPoint(
    sample: QueueObservationSample,
    prevSample?: QueueObservationSample
  ): number {
    const mmc = evaluateMMc({
      observedQueueCount: sample.calibratedQueueCount,
      arrivalRate: sample.arrivalRatePerMin,
      serviceRatePerCounter: sample.serviceRatePerCounter,
      counters: sample.activeCounters,
    });
    const features = buildFeatureVector(sample, prevSample, true, true);
    const linRes = this.linearResidual.predict(features);
    const treeRes = this.treeResidual.predict(features);
    // Blend parametric linear extrapolation with nonparametric tree correction
    return Math.max(0, mmc.stateConditionedWqMin + 0.6 * linRes + 0.4 * treeRes);
  }

  predictWithUncertainty(
    sample: QueueObservationSample,
    prevSample?: QueueObservationSample,
    alpha = 0.1
  ): HybridPredictionOutput {
    const midWait = this.predictPoint(sample, prevSample);

    const mmcLow = evaluateMMc({
      observedQueueCount: sample.queueLow,
      arrivalRate: sample.arrivalRatePerMin,
      serviceRatePerCounter: sample.serviceRatePerCounter,
      counters: sample.activeCounters,
    });
    const mmcMid = evaluateMMc({
      observedQueueCount: sample.calibratedQueueCount,
      arrivalRate: sample.arrivalRatePerMin,
      serviceRatePerCounter: sample.serviceRatePerCounter,
      counters: sample.activeCounters,
    });
    const mmcHigh = evaluateMMc({
      observedQueueCount: sample.queueHigh,
      arrivalRate: sample.arrivalRatePerMin,
      serviceRatePerCounter: sample.serviceRatePerCounter,
      counters: sample.activeCounters,
    });

    const conformalQ = computeWeightedConformalQuantile(
      this.normalizedCalResiduals,
      alpha,
      0.985
    );
    const scaledConformal = conformalQ * this.uncertaintyScale(sample);

    const obsPropLow = Math.max(0, mmcMid.stateConditionedWqMin - mmcLow.stateConditionedWqMin);
    const obsPropHigh = Math.max(0, mmcHigh.stateConditionedWqMin - mmcMid.stateConditionedWqMin);

    const waitIntervalLow = Math.max(
      0,
      Math.round((midWait - Math.sqrt(scaledConformal ** 2 + obsPropLow ** 2)) * 10) / 10
    );
    const waitIntervalHigh =
      Math.round((midWait + Math.sqrt(scaledConformal ** 2 + obsPropHigh ** 2)) * 10) / 10;

    return {
      predictedWaitMin: Math.round(midWait * 10) / 10,
      waitIntervalLow,
      waitIntervalHigh,
      predictedQueueCount: sample.calibratedQueueCount,
      queueingBaselineMin: Math.round(mmcMid.stateConditionedWqMin * 10) / 10,
    };
  }
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) {
        pivotRow = r;
      }
    }
    [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
    const diag = M[col][col];
    if (Math.abs(diag) < 1e-12) continue;
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

export function pinballLoss(yTrue: number[], yPred: number[], quantile: number): number {
  if (yTrue.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < yTrue.length; i++) {
    const diff = yTrue[i] - yPred[i];
    sum += diff >= 0 ? quantile * diff : (quantile - 1) * diff;
  }
  return sum / yTrue.length;
}
