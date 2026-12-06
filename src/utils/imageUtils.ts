import type { CustomerRole } from '../../shared/operationalContract';
import { DECISION_COLORS } from '../config/constants';
import type { Track } from '../core/byteTracker';
import type { PersonRole, QueueROIConfig } from '../core/queueRoi';
import type { Centroid } from '../core/peopleDetector';
import type { DistanceViolation } from '../core/socialDistancing';

export function getDecisionColor(waitTime: number): string {
  if (waitTime < 10) return DECISION_COLORS.GO_NOW;
  if (waitTime <= 20) return DECISION_COLORS.MODERATE;
  return DECISION_COLORS.COME_LATER;
}

const ROLE_COLORS: Record<PersonRole | CustomerRole, string> = {
  waiting: '#22C55E',
  entering: '#38BDF8',
  being_served: '#3B82F6',
  exiting: '#A78BFA',
  walking_through: '#F59E0B',
  outside: '#94A3B8',
  unknown: '#94A3B8',
};

export interface AnnotatedFrameOptions {
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement;
  width: number;
  height: number;
  tracks: Track[];
  rolesByTrackId: Map<number, PersonRole | CustomerRole>;
  roi?: QueueROIConfig;
  violations: DistanceViolation[];
  centroids: Centroid[];
  calibratedCount: number;
  intervalLow: number;
  intervalHigh: number;
  waitTimeMin: number;
  decisionSummary: string;
}

export function annotateQueueFrame(opts: AnnotatedFrameOptions): string {
  const {
    source,
    width,
    height,
    tracks,
    rolesByTrackId,
    roi,
    violations,
    centroids,
    calibratedCount,
    intervalLow,
    intervalHigh,
    waitTimeMin,
    decisionSummary,
  } = opts;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.drawImage(source, 0, 0, width, height);

  // Draw Queue ROI zones & entry/exit lines if enabled
  if (roi && roi.enabled) {
    const wa = roi.waitingArea;
    ctx.save();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(wa.x * width, wa.y * height, wa.w * width, wa.h * height);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fillRect(wa.x * width, wa.y * height, wa.w * width, wa.h * height);

    const sa = roi.serviceArea;
    ctx.strokeStyle = '#818CF8';
    ctx.strokeRect(sa.x * width, sa.y * height, sa.w * width, sa.h * height);
    ctx.fillStyle = 'rgba(129, 140, 248, 0.1)';
    ctx.fillRect(sa.x * width, sa.y * height, sa.w * width, sa.h * height);

    ctx.setLineDash([]);
    ctx.font = 'bold 12px Inter, sans-serif';
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('WAITING ROI', wa.x * width + 6, Math.max(14, wa.y * height - 4));
    ctx.fillStyle = '#818CF8';
    ctx.fillText('SERVICE AREA', sa.x * width + 6, Math.max(14, sa.y * height - 4));

    // Entrance & Exit lines
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(roi.entranceLine.x1 * width, roi.entranceLine.y1 * height);
    ctx.lineTo(roi.entranceLine.x2 * width, roi.entranceLine.y2 * height);
    ctx.stroke();

    ctx.strokeStyle = '#F43F5E';
    ctx.beginPath();
    ctx.moveTo(roi.exitLine.x1 * width, roi.exitLine.y1 * height);
    ctx.lineTo(roi.exitLine.x2 * width, roi.exitLine.y2 * height);
    ctx.stroke();
    ctx.restore();
  }

  const violationIndices = new Set<number>();
  for (const [i, j] of violations) {
    violationIndices.add(i);
    violationIndices.add(j);
  }

  ctx.lineWidth = Math.max(2, Math.round(width / 420));
  ctx.font = 'bold 12px monospace';

  tracks.forEach((track, idx) => {
    const [x, y, w, h] = track.bbox;
    const role = rolesByTrackId.get(track.trackId) ?? 'waiting';
    const isViolating = violationIndices.has(idx);
    const color = isViolating ? '#EF4444' : ROLE_COLORS[role];

    ctx.strokeStyle = color;
    ctx.strokeRect(x, y, w, h);

    const roleLabel =
      role === 'being_served'
        ? 'SRV'
        : role === 'entering'
          ? 'ENT'
          : role === 'exiting'
            ? 'EXT'
            : role === 'walking_through'
              ? 'PASS'
              : role === 'outside'
                ? 'OUT'
                : role === 'unknown'
                  ? 'UNK'
                  : 'WAIT';
    const tag = `#${track.trackId} ${roleLabel} ${(track.score * 100).toFixed(0)}%`;
    const textW = ctx.measureText(tag).width + 8;
    const labelY = Math.max(16, y - 4);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(x, labelY - 14, textW, 16);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(tag, x + 4, labelY - 2);
  });

  // Social distancing violation lines
  ctx.font = 'bold 12px monospace';
  for (const [i, j, dist] of violations) {
    const c1 = centroids[i];
    const c2 = centroids[j];
    if (!c1 || !c2) continue;
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(c1[0], c1[1]);
    ctx.lineTo(c2[0], c2[1]);
    ctx.stroke();
    const midX = Math.round((c1[0] + c2[0]) / 2);
    const midY = Math.round((c1[1] + c2[1]) / 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(`${Math.round(dist)}px`, midX, midY);
  }

  // Top contrast scrim header
  const overlayHeight = Math.min(110, Math.max(84, Math.round(height * 0.22)));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.fillRect(0, 0, width, overlayHeight);

  const fontSize = Math.max(14, Math.min(22, Math.round(overlayHeight * 0.22)));
  ctx.font = `600 ${fontSize}px sans-serif`;
  const step = Math.round(overlayHeight / 3.3);

  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(
    `Queue: ${calibratedCount} [${intervalLow}-${intervalHigh}]  |  Visible: ${tracks.length}`,
    12,
    step
  );
  ctx.fillText(`Est. Wait (M/M/c): ${waitTimeMin.toFixed(1)} min`, 12, step * 2);

  ctx.fillStyle = getDecisionColor(waitTimeMin);
  ctx.fillText(`Policy: ${decisionSummary}`, 12, step * 3);

  return canvas.toDataURL('image/png');
}
