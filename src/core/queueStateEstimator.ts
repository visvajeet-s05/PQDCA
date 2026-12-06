import type { Track } from './byteTracker';
import type { DensityEstimate } from './densityEstimator';
import type { ROIAnalysisSummary } from './queueRoi';

export interface SceneDiagnostics {
  meanBrightness: number; // [0..255]
  contrastStd: number;
  blurScore: number; // higher = sharper
  lightingCondition: 'Normal' | 'Low Light' | 'Overexposed';
  blurCondition: 'Sharp' | 'Moderate Blur' | 'Severe Blur';
}

export interface QueueStateEstimate {
  queueCount: number; // Actual waiting customers inside Queue ROI
  beingServedCount: number;
  walkingThroughCount: number;
  totalVisibleCount: number;
  queueLengthMeters: number;
  queueDensityPerSqM: number;
  movementRatePxPerFrame: number;
  arrivalRatePerMin: number;
  serviceCompletionRatePerMin: number | null;
  occlusionLevel: number; // [0..1]
  observationQuality: number; // [0..1]
  sceneDiagnostics: SceneDiagnostics;
  densityEstimate: DensityEstimate;
  roiSummary: ROIAnalysisSummary;
}

export function computeSceneDiagnostics(
  canvas: HTMLCanvasElement | HTMLImageElement | null
): SceneDiagnostics {
  if (!canvas) {
    return {
      meanBrightness: 128,
      contrastStd: 45,
      blurScore: 25,
      lightingCondition: 'Normal',
      blurCondition: 'Sharp',
    };
  }

  // Downsample to 160x90 to measure luminance and edge gradient variance fast
  const sampleCanvas = document.createElement('canvas');
  const sw = 160;
  const sh = 90;
  sampleCanvas.width = sw;
  sampleCanvas.height = sh;
  const sctx = sampleCanvas.getContext('2d');
  if (!sctx) {
    return {
      meanBrightness: 128,
      contrastStd: 45,
      blurScore: 25,
      lightingCondition: 'Normal',
      blurCondition: 'Sharp',
    };
  }

  sctx.drawImage(canvas, 0, 0, sw, sh);
  const imgData = sctx.getImageData(0, 0, sw, sh).data;
  const n = sw * sh;
  const luma = new Float32Array(n);

  let sum = 0;
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const y = 0.299 * imgData[p] + 0.587 * imgData[p + 1] + 0.114 * imgData[p + 2];
    luma[i] = y;
    sum += y;
  }
  const meanBrightness = sum / n;

  let varSum = 0;
  for (let i = 0; i < n; i++) {
    const d = luma[i] - meanBrightness;
    varSum += d * d;
  }
  const contrastStd = Math.sqrt(varSum / n);

  // Laplacian-like gradient energy proxy for motion/focus blur
  let lapSum = 0;
  let lapCount = 0;
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const c = luma[y * sw + x];
      const lap =
        luma[(y - 1) * sw + x] +
        luma[(y + 1) * sw + x] +
        luma[y * sw + (x - 1)] +
        luma[y * sw + (x + 1)] -
        4 * c;
      lapSum += Math.abs(lap);
      lapCount++;
    }
  }
  const blurScore = lapCount > 0 ? lapSum / lapCount : 20;

  let lightingCondition: SceneDiagnostics['lightingCondition'] = 'Normal';
  if (meanBrightness < 55) lightingCondition = 'Low Light';
  else if (meanBrightness > 215) lightingCondition = 'Overexposed';

  let blurCondition: SceneDiagnostics['blurCondition'] = 'Sharp';
  if (blurScore < 6) blurCondition = 'Severe Blur';
  else if (blurScore < 12) blurCondition = 'Moderate Blur';

  return {
    meanBrightness,
    contrastStd,
    blurScore,
    lightingCondition,
    blurCondition,
  };
}

export class QueueStateEstimator {
  estimate(params: {
    tracks: Track[];
    roiSummary: ROIAnalysisSummary;
    densityEstimate: DensityEstimate;
    sceneDiagnostics: SceneDiagnostics;
    elapsedMinutes: number;
    waitingAreaNormalized: number;
    imageWidth: number;
    imageHeight: number;
  }): QueueStateEstimate {
    const {
      tracks,
      roiSummary,
      densityEstimate,
      sceneDiagnostics,
      elapsedMinutes,
      waitingAreaNormalized,
      imageWidth,
      imageHeight,
    } = params;

    const waitingMembers = roiSummary.members.filter(
      (m) => m.role === 'waiting'
    );

    // Estimate spatial queue length in meters assuming ~0.75m interpersonal spacing baseline
    let queueLengthMeters = 0;
    if (waitingMembers.length >= 2) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const m of waitingMembers) {
        minX = Math.min(minX, m.centroid[0]);
        maxX = Math.max(maxX, m.centroid[0]);
        minY = Math.min(minY, m.centroid[1]);
        maxY = Math.max(maxY, m.centroid[1]);
      }
      const spanPx = Math.sqrt((maxX - minX) ** 2 + (maxY - minY) ** 2);
      const avgBoxH =
        tracks.length > 0
          ? tracks.reduce((s, t) => s + t.bbox[3], 0) / tracks.length
          : imageHeight * 0.35;
      // Reference human height ~1.7m -> convert pixel span to approximate meters
      const pxPerMeter = Math.max(25, avgBoxH / 1.7);
      queueLengthMeters = Math.round((spanPx / pxPerMeter) * 10) / 10;
    } else if (waitingMembers.length === 1) {
      queueLengthMeters = 0.8;
    }

    // Approximate waiting area in m^2 (reference room width ~12m)
    const approxAreaSqM = Math.max(
      4,
      waitingAreaNormalized * 36 * (imageWidth / Math.max(1, imageHeight))
    );
    const queueDensityPerSqM =
      Math.round((roiSummary.waitingCount / approxAreaSqM) * 100) / 100;

    const movementRatePxPerFrame =
      waitingMembers.length > 0
        ? waitingMembers.reduce((s, m) => s + m.speedPxPerFrame, 0) /
          waitingMembers.length
        : 0;

    const safeMinutes = Math.max(0.25, elapsedMinutes);
    const arrivalRatePerMin =
      elapsedMinutes > 0.02
        ? Math.round((roiSummary.entriesDetected / safeMinutes) * 100) / 100
        : 0;

    const serviceCompletionRatePerMin =
      elapsedMinutes > 0.05 && roiSummary.serviceCompletionsDetected > 0
        ? Math.round(
            (roiSummary.serviceCompletionsDetected / safeMinutes) * 100
          ) / 100
        : null;

    // Combine pairwise overlap, low-confidence track recovery ratio, and image degradation
    const lowConfFrac =
      tracks.length > 0
        ? tracks.filter((t) => t.recoveredLowConf || t.score < 0.48).length /
          tracks.length
        : 0;

    const lightingPenalty =
      sceneDiagnostics.lightingCondition === 'Normal' ? 0 : 0.18;
    const blurPenalty =
      sceneDiagnostics.blurCondition === 'Severe Blur'
        ? 0.25
        : sceneDiagnostics.blurCondition === 'Moderate Blur'
          ? 0.1
          : 0;

    const occlusionLevel = Math.min(
      1,
      Math.max(
        0,
        densityEstimate.meanPairwiseOverlap * 1.45 +
          lowConfFrac * 0.35 +
          lightingPenalty +
          blurPenalty
      )
    );

    const observationQuality = Math.max(0.05, 1 - occlusionLevel);

    return {
      queueCount: roiSummary.waitingCount,
      beingServedCount: roiSummary.beingServedCount,
      walkingThroughCount: roiSummary.walkingThroughCount,
      totalVisibleCount: roiSummary.totalVisibleCount,
      queueLengthMeters,
      queueDensityPerSqM,
      movementRatePxPerFrame,
      arrivalRatePerMin,
      serviceCompletionRatePerMin,
      occlusionLevel,
      observationQuality,
      sceneDiagnostics,
      densityEstimate,
      roiSummary,
    };
  }
}
