import { getAppConfig } from '../config/settings';
import type { Centroid } from './peopleDetector';

function jetColorMap(value: number): [number, number, number] {
  // OpenCV COLORMAP_JET approximation for [0..255]
  const v = Math.max(0, Math.min(255, value)) / 255;
  const r = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * v - 3)));
  const g = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * v - 2)));
  const b = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * v - 1)));
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

export class HeatmapGenerator {
  generate(
    width: number,
    height: number,
    centroids: Centroid[]
  ): string {
    const sigma = getAppConfig().HEATMAP_GAUSSIAN_SIGMA;

    // Work at capped resolution for fast Gaussian evaluation, then scale smoothly
    const maxWorkWidth = 480;
    const scale = width > maxWorkWidth ? maxWorkWidth / width : 1;
    const workW = Math.max(1, Math.round(width * scale));
    const workH = Math.max(1, Math.round(height * scale));
    const scaledSigma = Math.max(1, sigma * scale);
    const twoSigmaSq = 2 * scaledSigma * scaledSigma;

    const grid = new Float32Array(workW * workH);
    let maxVal = 0;

    for (const [cx, cy] of centroids) {
      const scx = cx * scale;
      const scy = cy * scale;
      for (let y = 0; y < workH; y++) {
        const dy = y - scy;
        const dySq = dy * dy;
        const rowOffset = y * workW;
        for (let x = 0; x < workW; x++) {
          const dx = x - scx;
          const val = Math.exp(-(dx * dx + dySq) / twoSigmaSq);
          const idx = rowOffset + x;
          const next = grid[idx] + val;
          grid[idx] = next;
          if (next > maxVal) maxVal = next;
        }
      }
    }

    const workCanvas = document.createElement('canvas');
    workCanvas.width = workW;
    workCanvas.height = workH;
    const workCtx = workCanvas.getContext('2d')!;
    const imgData = workCtx.createImageData(workW, workH);
    const data = imgData.data;

    for (let i = 0; i < grid.length; i++) {
      const normalized = maxVal > 0 ? Math.round((grid[i] / maxVal) * 255) : 0;
      const [r, g, b] = jetColorMap(normalized);
      const p = i * 4;
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }

    workCtx.putImageData(imgData, 0, 0);

    if (scale === 1) {
      return workCanvas.toDataURL('image/png');
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;
    const outCtx = outCanvas.getContext('2d')!;
    outCtx.imageSmoothingEnabled = true;
    outCtx.drawImage(workCanvas, 0, 0, width, height);
    return outCanvas.toDataURL('image/png');
  }
}
