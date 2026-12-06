import { getAppConfig } from '../config/settings';
import type { Centroid } from './peopleDetector';

export type DistanceViolation = [number, number, number];

export interface SocialDistancingResult {
  isCompliant: boolean;
  compliance: number;
  violations: DistanceViolation[];
}

export class SocialDistancingAnalyzer {
  analyze(centroids: Centroid[]): SocialDistancingResult {
    const minDistanceThreshold = getAppConfig().MIN_DISTANCE_THRESHOLD;

    if (centroids.length < 2) {
      return { isCompliant: true, compliance: 100.0, violations: [] };
    }

    const violations: DistanceViolation[] = [];
    let totalPairs = 0;

    for (let i = 0; i < centroids.length; i++) {
      for (let j = i + 1; j < centroids.length; j++) {
        const dx = centroids[i][0] - centroids[j][0];
        const dy = centroids[i][1] - centroids[j][1];
        const dist = Math.sqrt(dx * dx + dy * dy);
        totalPairs++;

        if (dist < minDistanceThreshold) {
          violations.push([i, j, dist]);
        }
      }
    }

    const compliance =
      totalPairs > 0
        ? ((totalPairs - violations.length) / totalPairs) * 100
        : 100.0;

    return {
      isCompliant: violations.length === 0,
      compliance,
      violations,
    };
  }
}
