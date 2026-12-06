import type { BoundingBox, Centroid, PersonDetection } from './peopleDetector';

export type TrackState = 'tentative' | 'confirmed' | 'lost';

export interface Track {
  trackId: number;
  bbox: BoundingBox;
  centroid: Centroid;
  score: number;
  vx: number;
  vy: number;
  age: number;
  hits: number;
  timeSinceUpdate: number;
  state: TrackState;
  recoveredLowConf: boolean;
  firstSeenFrame: number;
  lastSeenFrame: number;
}

export interface ByteTrackConfig {
  highThresh: number;
  lowThresh: number;
  matchIouHigh: number;
  matchIouLow: number;
  maxTimeLost: number;
  minConfirmHits: number;
}

export const DEFAULT_BYTETRACK_CONFIG: ByteTrackConfig = {
  highThresh: 0.48,
  lowThresh: 0.2,
  matchIouHigh: 0.25,
  matchIouLow: 0.2,
  maxTimeLost: 8,
  minConfirmHits: 1,
};

export function computeIoU(a: BoundingBox, b: BoundingBox): number {
  const [ax, ay, aw, ah] = a;
  const [bx, by, bw, bh] = b;
  const x1 = Math.max(ax, bx);
  const y1 = Math.max(ay, by);
  const x2 = Math.min(ax + aw, bx + bw);
  const y2 = Math.min(ay + ah, by + bh);

  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;

  const unionArea = aw * ah + bw * bh - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

export class ByteTracker {
  private nextId = 1;
  private tracks: Track[] = [];
  private frameIndex = 0;
  private config: ByteTrackConfig;
  private totalIdSwitches = 0;
  private lowConfRecoveries = 0;

  constructor(config: Partial<ByteTrackConfig> = {}) {
    this.config = { ...DEFAULT_BYTETRACK_CONFIG, ...config };
  }

  reset(): void {
    this.nextId = 1;
    this.tracks = [];
    this.frameIndex = 0;
    this.totalIdSwitches = 0;
    this.lowConfRecoveries = 0;
  }

  getMetrics() {
    return {
      totalTracksCreated: this.nextId - 1,
      activeTracks: this.tracks.filter((t) => t.state !== 'lost').length,
      lostTracks: this.tracks.filter((t) => t.state === 'lost').length,
      lowConfRecoveries: this.lowConfRecoveries,
      idSwitchesEstimated: this.totalIdSwitches,
    };
  }

  update(detections: PersonDetection[]): Track[] {
    this.frameIndex += 1;

    // 1. Predict next state using constant-velocity motion model
    for (const track of this.tracks) {
      const [x, y, w, h] = track.bbox;
      const predX = Math.round(x + track.vx);
      const predY = Math.round(y + track.vy);
      track.bbox = [predX, predY, w, h];
      track.centroid = [Math.round(predX + w / 2), Math.round(predY + h / 2)];
      track.age += 1;
      track.timeSinceUpdate += 1;
    }

    // 2. Partition detections into high-confidence and low-confidence
    const highDets: PersonDetection[] = [];
    const lowDets: PersonDetection[] = [];
    for (const det of detections) {
      if (det.score >= this.config.highThresh) {
        highDets.push(det);
      } else if (det.score >= this.config.lowThresh) {
        lowDets.push(det);
      }
    }

    // 3. Stage 1 Association: match existing tracks with high-confidence detections
    const candidateTrackIndices = this.tracks.map((_, idx) => idx);
    const { matches: highMatches, unmatchedTracks, unmatchedDets } =
      this.associateGreedy(
        candidateTrackIndices,
        highDets,
        this.config.matchIouHigh
      );

    for (const [trackIdx, detIdx] of highMatches) {
      this.updateTrackWithDetection(this.tracks[trackIdx], highDets[detIdx], false);
    }

    // 4. Stage 2 Association (ByteTrack core): match remaining tracks with low-confidence detections
    const activeUnmatched = unmatchedTracks.filter(
      (idx) => this.tracks[idx].timeSinceUpdate <= this.config.maxTimeLost
    );
    const { matches: lowMatches, unmatchedTracks: stillUnmatched } =
      this.associateGreedy(activeUnmatched, lowDets, this.config.matchIouLow);

    for (const [trackIdx, detIdx] of lowMatches) {
      this.updateTrackWithDetection(this.tracks[trackIdx], lowDets[detIdx], true);
      this.lowConfRecoveries += 1;
    }

    // 5. Mark remaining unmatched tracks as lost and prune expired tracks
    for (const idx of stillUnmatched) {
      this.tracks[idx].state = 'lost';
    }

    const lostBeforePrune = this.tracks.filter(
      (t) => t.timeSinceUpdate > this.config.maxTimeLost
    ).length;

    this.tracks = this.tracks.filter(
      (t) => t.timeSinceUpdate <= this.config.maxTimeLost
    );

    // 6. Initialize new tracks for unmatched high-confidence detections
    for (const detIdx of unmatchedDets) {
      const det = highDets[detIdx];
      // Heuristic ID-switch flag if a new track spawns near a recently expired lost track
      if (lostBeforePrune > 0) {
        this.totalIdSwitches += 1;
      }
      const newTrack: Track = {
        trackId: this.nextId++,
        bbox: [...det.bbox],
        centroid: [...det.centroid],
        score: det.score,
        vx: 0,
        vy: 0,
        age: 1,
        hits: 1,
        timeSinceUpdate: 0,
        state: this.config.minConfirmHits <= 1 ? 'confirmed' : 'tentative',
        recoveredLowConf: false,
        firstSeenFrame: this.frameIndex,
        lastSeenFrame: this.frameIndex,
      };
      this.tracks.push(newTrack);
    }

    return this.tracks
      .filter((t) => t.state === 'confirmed' && t.timeSinceUpdate === 0)
      .map((t) => ({ ...t }));
  }

  private updateTrackWithDetection(
    track: Track,
    det: PersonDetection,
    recoveredLowConf: boolean
  ): void {
    const [oldCx, oldCy] = track.centroid;
    const [newCx, newCy] = det.centroid;
    // Exponential smoothing of velocity
    track.vx = 0.6 * (newCx - oldCx) + 0.4 * track.vx;
    track.vy = 0.6 * (newCy - oldCy) + 0.4 * track.vy;
    track.bbox = [...det.bbox];
    track.centroid = [...det.centroid];
    track.score = det.score;
    track.hits += 1;
    track.timeSinceUpdate = 0;
    track.recoveredLowConf = recoveredLowConf;
    track.lastSeenFrame = this.frameIndex;
    if (track.hits >= this.config.minConfirmHits) {
      track.state = 'confirmed';
    }
  }

  private associateGreedy(
    trackIndices: number[],
    dets: PersonDetection[],
    minIou: number
  ): {
    matches: Array<[number, number]>;
    unmatchedTracks: number[];
    unmatchedDets: number[];
  } {
    if (trackIndices.length === 0 || dets.length === 0) {
      return {
        matches: [],
        unmatchedTracks: [...trackIndices],
        unmatchedDets: dets.map((_, i) => i),
      };
    }

    const pairs: Array<{ tIdx: number; dIdx: number; score: number }> = [];
    for (const tIdx of trackIndices) {
      const tBox = this.tracks[tIdx].bbox;
      const tCent = this.tracks[tIdx].centroid;
      for (let dIdx = 0; dIdx < dets.length; dIdx++) {
        const iou = computeIoU(tBox, dets[dIdx].bbox);
        // Combine IoU with normalized center-distance fallback for small fast steps
        const dx = tCent[0] - dets[dIdx].centroid[0];
        const dy = tCent[1] - dets[dIdx].centroid[1];
        const dist = Math.sqrt(dx * dx + dy * dy);
        const normDistSim = Math.max(0, 1 - dist / Math.max(40, tBox[3]));
        const score = Math.max(iou, normDistSim * 0.45);
        if (iou >= minIou || (dist < Math.max(28, tBox[2] * 0.45) && score >= minIou)) {
          pairs.push({ tIdx, dIdx, score });
        }
      }
    }

    pairs.sort((a, b) => b.score - a.score);

    const usedTracks = new Set<number>();
    const usedDets = new Set<number>();
    const matches: Array<[number, number]> = [];

    for (const p of pairs) {
      if (!usedTracks.has(p.tIdx) && !usedDets.has(p.dIdx)) {
        usedTracks.add(p.tIdx);
        usedDets.add(p.dIdx);
        matches.push([p.tIdx, p.dIdx]);
      }
    }

    const unmatchedTracks = trackIndices.filter((i) => !usedTracks.has(i));
    const unmatchedDets = dets
      .map((_, i) => i)
      .filter((i) => !usedDets.has(i));

    return { matches, unmatchedTracks, unmatchedDets };
  }
}
