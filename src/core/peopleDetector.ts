import * as tf from '@tensorflow/tfjs';
import * as cocoSsd from '@tensorflow-models/coco-ssd';
import { getAppConfig } from '../config/settings';

export type BoundingBox = [number, number, number, number];
export type Centroid = [number, number];
export type DetectorBaseModel = 'lite_mobilenet_v2' | 'mobilenet_v2';

export interface PersonDetection {
  bbox: BoundingBox;
  centroid: Centroid;
  score: number;
  classLabel: 'person';
}

export interface DetectionResult {
  detections: PersonDetection[];
  boxes: BoundingBox[];
  scores: number[];
  count: number;
  centroids: Centroid[];
  inferenceMs: number;
  modelBase: DetectorBaseModel;
}

export class PeopleDetector {
  private model: cocoSsd.ObjectDetection | null = null;
  private activeBase: DetectorBaseModel = 'lite_mobilenet_v2';
  private loadingPromise: Promise<cocoSsd.ObjectDetection> | null = null;

  getModelStatus(): { loaded: boolean; modelBase: DetectorBaseModel } {
    return { loaded: this.model !== null, modelBase: this.activeBase };
  }

  async setModelBase(base: DetectorBaseModel): Promise<void> {
    if (base !== this.activeBase) {
      this.activeBase = base;
      this.model = null;
      this.loadingPromise = null;
    }
  }

  async ensureLoaded(): Promise<cocoSsd.ObjectDetection> {
    if (this.model) return this.model;
    if (!this.loadingPromise) {
      const targetBase = this.activeBase;
      this.loadingPromise = (async () => {
        await tf.ready();
        const loaded = await cocoSsd.load({ base: targetBase });
        this.model = loaded;
        return loaded;
      })();
    }
    return this.loadingPromise;
  }

  /**
   * Detect people down to a low threshold (e.g., 0.2) so ByteTrack can perform
   * two-stage association (high-confidence primary + low-confidence occlusion recovery).
   */
  async detect(
    input: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
    minFloorScore?: number
  ): Promise<DetectionResult> {
    const t0 = performance.now();
    const model = await this.ensureLoaded();
    const config = getAppConfig();
    const floor = minFloorScore ?? Math.min(0.2, config.YOLO_CONFIDENCE);

    const predictions = await model.detect(input, 100, floor);
    const inferenceMs = Math.max(0.1, performance.now() - t0);

    const detections: PersonDetection[] = [];
    const boxes: BoundingBox[] = [];
    const scores: number[] = [];
    const centroids: Centroid[] = [];

    for (const pred of predictions) {
      if (pred.class === 'person' && pred.score >= floor) {
        const [x, y, w, h] = pred.bbox;
        const bx = Math.round(x);
        const by = Math.round(y);
        const bw = Math.max(1, Math.round(w));
        const bh = Math.max(1, Math.round(h));
        const cx = Math.round(bx + bw / 2);
        const cy = Math.round(by + bh / 2);

        detections.push({
          bbox: [bx, by, bw, bh],
          centroid: [cx, cy],
          score: pred.score,
          classLabel: 'person',
        });
        boxes.push([bx, by, bw, bh]);
        scores.push(pred.score);
        centroids.push([cx, cy]);
      }
    }

    return {
      detections,
      boxes,
      scores,
      count: detections.length,
      centroids,
      inferenceMs,
      modelBase: this.activeBase,
    };
  }
}
