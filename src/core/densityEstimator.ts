import type { BoundingBox } from './peopleDetector';

export interface DensityEstimate {
  rawDetectionCount: number;
  occlusionCorrectedCount: number;
  meanPairwiseOverlap: number;
  densityPer10kPx: number;
  crowdingRegime: 'Sparse' | 'Moderate' | 'Dense';
  methodRecommendation: string;
}

function pairIoU(a: BoundingBox, b: BoundingBox): number {
  const [ax, ay, aw, ah] = a;
  const [bx, by, bw, bh] = b;
  const x1 = Math.max(ax, bx);
  const y1 = Math.max(ay, by);
  const x2 = Math.min(ax + aw, bx + bw);
  const y2 = Math.min(ay + ah, by + bh);
  const iw = Math.max(0, x2 - x1);
  const ih = Math.max(0, y2 - y1);
  const inter = iw * ih;
  if (inter <= 0) return 0;
  const union = aw * ah + bw * bh - inter;
  return union > 0 ? inter / union : 0;
}

export class DensityEstimator {
  estimate(
    boxes: BoundingBox[],
    roiAreaPx: number
  ): DensityEstimate {
    const count = boxes.length;
    if (count === 0) {
      return {
        rawDetectionCount: 0,
        occlusionCorrectedCount: 0,
        meanPairwiseOverlap: 0,
        densityPer10kPx: 0,
        crowdingRegime: 'Sparse',
        methodRecommendation:
          'Detection-based counting sufficient (no overlap detected).',
      };
    }

    // Measure maximum pairwise overlap per person as an occlusion proxy
    let maxIoUSum = 0;
    for (let i = 0; i < count; i++) {
      let maxIou = 0;
      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const iou = pairIoU(boxes[i], boxes[j]);
        if (iou > maxIou) maxIou = iou;
      }
      maxIoUSum += maxIou;
    }

    const meanOverlap = maxIoUSum / count;
    // Mild empirical overlap correction when bounding boxes overlap heavily (>0.18)
    const correctionFactor =
      meanOverlap > 0.18 ? 1 + Math.min(0.35, (meanOverlap - 0.18) * 1.1) : 1.0;
    const corrected = Math.round(count * correctionFactor * 10) / 10;

    const safeArea = Math.max(10000, roiAreaPx);
    const densityPer10kPx = (count / safeArea) * 10000;

    let crowdingRegime: 'Sparse' | 'Moderate' | 'Dense' = 'Sparse';
    let methodRecommendation =
      'Detection-based counting (COCO-SSD + ByteTrack) is well suited for this scene.';

    if (meanOverlap >= 0.25 || count >= 20) {
      crowdingRegime = 'Dense';
      methodRecommendation =
        'High overlap regime: point/density-map refinement (e.g. P2PNet/CSRNet) advised when occlusion exceeds 25%.';
    } else if (meanOverlap >= 0.12 || count >= 10) {
      crowdingRegime = 'Moderate';
      methodRecommendation =
        'Moderate overlap: ByteTrack low-confidence recovery + occlusion uncertainty interval active.';
    }

    return {
      rawDetectionCount: count,
      occlusionCorrectedCount: corrected,
      meanPairwiseOverlap: meanOverlap,
      densityPer10kPx,
      crowdingRegime,
      methodRecommendation,
    };
  }
}
