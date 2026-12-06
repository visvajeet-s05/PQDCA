import type { Centroid } from './peopleDetector';
import type { Track } from './byteTracker';

export interface NormalizedBox {
  x: number; // [0..1]
  y: number; // [0..1]
  w: number; // [0..1]
  h: number; // [0..1]
}

export interface NormalizedLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface QueueROIConfig {
  waitingArea: NormalizedBox;
  serviceArea: NormalizedBox;
  entranceLine: NormalizedLine;
  exitLine: NormalizedLine;
  laneCount: number;
  enabled: boolean;
}

export const DEFAULT_ROI_CONFIG: QueueROIConfig = {
  waitingArea: { x: 0.08, y: 0.22, w: 0.64, h: 0.7 },
  serviceArea: { x: 0.72, y: 0.2, w: 0.22, h: 0.65 },
  entranceLine: { x1: 0.08, y1: 0.22, x2: 0.08, y2: 0.92 },
  exitLine: { x1: 0.94, y1: 0.2, x2: 0.94, y2: 0.85 },
  laneCount: 1,
  enabled: true,
};

export type PersonRole =
  | 'waiting'
  | 'being_served'
  | 'walking_through'
  | 'outside';

export interface ClassifiedMember {
  trackId: number;
  role: PersonRole;
  laneIndex: number;
  centroid: Centroid;
  speedPxPerFrame: number;
}

export interface ROIAnalysisSummary {
  members: ClassifiedMember[];
  waitingCount: number;
  beingServedCount: number;
  walkingThroughCount: number;
  outsideCount: number;
  totalVisibleCount: number;
  entriesDetected: number;
  exitsDetected: number;
  serviceCompletionsDetected: number;
  laneCounts: number[];
}

function pointInBox(
  nx: number,
  ny: number,
  box: NormalizedBox
): boolean {
  return (
    nx >= box.x &&
    nx <= box.x + box.w &&
    ny >= box.y &&
    ny <= box.y + box.h
  );
}

function ccw(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  return (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
}

function segmentsIntersect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  l: NormalizedLine
): boolean {
  return (
    ccw(x1, y1, l.x1, l.y1, l.x2, l.y2) !==
      ccw(x2, y2, l.x1, l.y1, l.x2, l.y2) &&
    ccw(x1, y1, x2, y2, l.x1, l.y1) !== ccw(x1, y1, x2, y2, l.x2, l.y2)
  );
}

export class QueueROIAnalyzer {
  private prevPositions = new Map<number, { nx: number; ny: number; role: PersonRole }>();
  private enteredIds = new Set<number>();
  private exitedIds = new Set<number>();
  private servedCompletedIds = new Set<number>();

  reset(): void {
    this.prevPositions.clear();
    this.enteredIds.clear();
    this.exitedIds.clear();
    this.servedCompletedIds.clear();
  }

  analyzeFrame(
    tracks: Track[],
    imageWidth: number,
    imageHeight: number,
    roi: QueueROIConfig
  ): ROIAnalysisSummary {
    const laneCounts = new Array<number>(Math.max(1, roi.laneCount)).fill(0);
    const members: ClassifiedMember[] = [];
    let waitingCount = 0;
    let beingServedCount = 0;
    let walkingThroughCount = 0;
    let outsideCount = 0;

    for (const track of tracks) {
      const nx = track.centroid[0] / Math.max(1, imageWidth);
      const ny = track.centroid[1] / Math.max(1, imageHeight);
      const speedPx = Math.sqrt(track.vx * track.vx + track.vy * track.vy);

      let role: PersonRole = 'outside';
      let laneIndex = 0;

      if (!roi.enabled) {
        role = 'waiting';
      } else if (pointInBox(nx, ny, roi.serviceArea)) {
        role = 'being_served';
      } else if (pointInBox(nx, ny, roi.waitingArea)) {
        // Distinguish stationary/slowly moving waiters from fast cross-traffic
        const isFastPasserby = speedPx > 18 && track.hits <= 3;
        role = isFastPasserby ? 'walking_through' : 'waiting';
        if (role === 'waiting') {
          const relY = Math.max(
            0,
            Math.min(0.999, (ny - roi.waitingArea.y) / Math.max(0.01, roi.waitingArea.h))
          );
          laneIndex = Math.floor(relY * Math.max(1, roi.laneCount));
        }
      } else {
        role = speedPx > 4 ? 'walking_through' : 'outside';
      }

      const prev = this.prevPositions.get(track.trackId);
      if (prev) {
        if (
          (segmentsIntersect(prev.nx, prev.ny, nx, ny, roi.entranceLine) ||
            (prev.role !== 'waiting' && role === 'waiting')) &&
          !this.enteredIds.has(track.trackId)
        ) {
          this.enteredIds.add(track.trackId);
        }

        if (
          (segmentsIntersect(prev.nx, prev.ny, nx, ny, roi.exitLine) ||
            (prev.role === 'being_served' && role !== 'being_served')) &&
          !this.exitedIds.has(track.trackId)
        ) {
          this.exitedIds.add(track.trackId);
          if (prev.role === 'being_served') {
            this.servedCompletedIds.add(track.trackId);
          }
        }
      } else if (role === 'waiting') {
        this.enteredIds.add(track.trackId);
      }

      this.prevPositions.set(track.trackId, { nx, ny, role });

      if (role === 'waiting') {
        waitingCount++;
        laneCounts[laneIndex] = (laneCounts[laneIndex] ?? 0) + 1;
      } else if (role === 'being_served') {
        beingServedCount++;
      } else if (role === 'walking_through') {
        walkingThroughCount++;
      } else {
        outsideCount++;
      }

      members.push({
        trackId: track.trackId,
        role,
        laneIndex,
        centroid: track.centroid,
        speedPxPerFrame: speedPx,
      });
    }

    return {
      members,
      waitingCount,
      beingServedCount,
      walkingThroughCount,
      outsideCount,
      totalVisibleCount: tracks.length,
      entriesDetected: this.enteredIds.size,
      exitsDetected: this.exitedIds.size,
      serviceCompletionsDetected: this.servedCompletedIds.size,
      laneCounts,
    };
  }
}
