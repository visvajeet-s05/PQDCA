import React, { useState } from 'react';
import {
  DEFAULT_CONFIG,
  getAppConfig,
  updateAppConfig,
  type RuntimeConfig,
} from '../config/settings';
import type { DetectorBaseModel } from '../core/peopleDetector';

interface ConfigViewProps {
  modelBase: DetectorBaseModel;
  onChangeModelBase: (base: DetectorBaseModel) => Promise<void>;
  lastInferenceMs: number;
  lastInferenceFps: number;
}

export const ConfigView: React.FC<ConfigViewProps> = ({
  modelBase,
  onChangeModelBase,
  lastInferenceMs,
  lastInferenceFps,
}) => {
  const [cfg, setCfg] = useState<RuntimeConfig>(() => getAppConfig());
  const [switchingModel, setSwitchingModel] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleApplyConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = updateAppConfig(cfg);
    setCfg(updated);
    setSavedMsg('Runtime detection and analytics parameters updated.');
  };

  const handleResetDefaults = () => {
    const updated = updateAppConfig({ ...DEFAULT_CONFIG });
    setCfg(updated);
    setSavedMsg('Restored default runtime thresholds.');
  };

  const handleModelSwitch = async (next: DetectorBaseModel) => {
    setSwitchingModel(true);
    setSavedMsg(null);
    try {
      await onChangeModelBase(next);
      setSavedMsg(`Detector backbone switched to ${next}.`);
    } finally {
      setSwitchingModel(false);
    }
  };

  const perfMem = (performance as unknown as {
    memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
  }).memory;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header">
        <div>
          <h1>System Configuration &amp; Model Settings</h1>
          <p>
            Select COCO-SSD backbone, detection confidence floor, social-distancing
            threshold, video sampling interval, and view measured browser runtime metrics.
          </p>
        </div>
      </div>

      {savedMsg && <div className="notice-box ok">{savedMsg}</div>}

      <div className="grid-2">
        <div className="surface-card">
          <div className="section-title">Vision Backbone &amp; Measured Performance</div>
          <div className="field-group">
            <label className="field-label">COCO-SSD Detector Architecture</label>
            <select
              className="select-control"
              value={modelBase}
              disabled={switchingModel}
              onChange={(e) => handleModelSwitch(e.target.value as DetectorBaseModel)}
            >
              <option value="lite_mobilenet_v2">
                lite_mobilenet_v2 (Fast CPU/WebGL real-time default)
              </option>
              <option value="mobilenet_v2">
                mobilenet_v2 (Higher accuracy, heavier inference)
              </option>
            </select>
            <div className="field-hint">
              {switchingModel
                ? 'Reloading TensorFlow.js weights...'
                : 'Runs client-side in browser TensorFlow.js with low-confidence detection floor (<=0.20) for ByteTrack Stage 2 recovery.'}
            </div>
          </div>

          <hr className="divider-line" />

          <div className="kpi-strip" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <div className="kpi-cell">
              <div className="kpi-label">Measured Latency</div>
              <div className="kpi-value">
                {lastInferenceMs > 0 ? `${lastInferenceMs.toFixed(1)} ms` : '—'}
              </div>
              <div className="kpi-sub">Per-frame COCO-SSD pass</div>
            </div>
            <div className="kpi-cell">
              <div className="kpi-label">Measured Throughput</div>
              <div className="kpi-value">
                {lastInferenceFps > 0 ? `${lastInferenceFps.toFixed(1)} FPS` : '—'}
              </div>
              <div className="kpi-sub">Actual runtime measurement</div>
            </div>
          </div>

          {perfMem && (
            <div style={{ marginTop: 12, fontSize: 12.5, color: 'var(--text-secondary)' }}>
              JS Heap Usage:{' '}
              <span className="mono-num">
                {(perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(1)} MB
              </span>{' '}
              /{' '}
              <span className="mono-num">
                {(perfMem.jsHeapSizeLimit / (1024 * 1024)).toFixed(0)} MB
              </span>
            </div>
          )}
        </div>

        <form className="surface-card" onSubmit={handleApplyConfig}>
          <div className="section-title">Detection &amp; Spatial Thresholds</div>
          <div className="grid-2" style={{ gap: 12 }}>
            <div className="field-group">
              <label className="field-label">Detection Floor Confidence</label>
              <input
                type="number"
                step="0.05"
                min="0.1"
                max="0.9"
                className="input-control mono-num"
                value={cfg.YOLO_CONFIDENCE}
                onChange={(e) =>
                  setCfg({ ...cfg, YOLO_CONFIDENCE: Number(e.target.value) })
                }
              />
            </div>
            <div className="field-group">
              <label className="field-label">Social Distancing (px)</label>
              <input
                type="number"
                min="20"
                max="400"
                className="input-control mono-num"
                value={cfg.MIN_DISTANCE_THRESHOLD}
                onChange={(e) =>
                  setCfg({ ...cfg, MIN_DISTANCE_THRESHOLD: Number(e.target.value) })
                }
              />
            </div>
            <div className="field-group">
              <label className="field-label">Heatmap Gaussian Sigma</label>
              <input
                type="number"
                min="10"
                max="150"
                className="input-control mono-num"
                value={cfg.HEATMAP_GAUSSIAN_SIGMA}
                onChange={(e) =>
                  setCfg({ ...cfg, HEATMAP_GAUSSIAN_SIGMA: Number(e.target.value) })
                }
              />
            </div>
            <div className="field-group">
              <label className="field-label">Video Sample Interval (frames)</label>
              <input
                type="number"
                min="1"
                max="60"
                className="input-control mono-num"
                value={cfg.VIDEO_SAMPLE_INTERVAL}
                onChange={(e) =>
                  setCfg({ ...cfg, VIDEO_SAMPLE_INTERVAL: Number(e.target.value) })
                }
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button type="submit" className="btn-primary">
              Apply Parameters
            </button>
            <button type="button" className="btn-secondary" onClick={handleResetDefaults}>
              Reset Defaults
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
