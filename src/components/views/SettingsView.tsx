import React, { useState } from 'react';
import {
  DEFAULT_CONFIG,
  getAppConfig,
  updateAppConfig,
  type RuntimeConfig,
} from '../../config/settings';
import { useWorkspace } from '../../context/WorkspaceContext';
import { PageHeader, Panel } from '../ui/Primitives';

export const SettingsView: React.FC = () => {
  const { roiConfig, setRoiConfig, resetRoi, navigate } = useWorkspace();
  const [cfg, setCfg] = useState<RuntimeConfig>(() => getAppConfig());
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleApplyConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = updateAppConfig(cfg);
    setCfg(updated);
    setSavedMsg('Runtime detection and analytics parameters saved.');
  };

  const handleResetDefaults = () => {
    const updated = updateAppConfig({ ...DEFAULT_CONFIG });
    setCfg(updated);
    setSavedMsg('Restored default runtime detection thresholds.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Settings & Spatial Queue ROI Configuration"
        subtitle="Configure client-side detection thresholds, heatmap smoothing, video sampling cadence, and default Queue ROI geometry."
      />

      {savedMsg && <div className="notice-box ok">{savedMsg}</div>}

      <div className="grid-2">
        <Panel
          title="Detection, Social Distancing & Heatmap Parameters"
          subtitle="Applied immediately to subsequent frame and video inference passes"
        >
          <form onSubmit={handleApplyConfig}>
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
        </Panel>

        <Panel
          title="Default Queue & Service ROI Geometry"
          subtitle="Normalized frame bounds [0.0 – 1.0] mapped both to 2D video overlay and 3D Digital Twin"
          actions={
            <button
              type="button"
              className="btn-ghost"
              onClick={() => navigate('digital-twin')}
            >
              Preview in 3D Twin
            </button>
          }
        >
          <div className="grid-2" style={{ gap: 12 }}>
            <div className="field-group">
              <label className="field-label">Waiting ROI X / Width</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="0.9"
                  className="input-control mono-num"
                  value={roiConfig.waitingArea.x}
                  onChange={(e) =>
                    setRoiConfig((p) => ({
                      ...p,
                      waitingArea: { ...p.waitingArea, x: Number(e.target.value) },
                    }))
                  }
                />
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  max="1"
                  className="input-control mono-num"
                  value={roiConfig.waitingArea.w}
                  onChange={(e) =>
                    setRoiConfig((p) => ({
                      ...p,
                      waitingArea: { ...p.waitingArea, w: Number(e.target.value) },
                    }))
                  }
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">Waiting ROI Y / Height</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="0.9"
                  className="input-control mono-num"
                  value={roiConfig.waitingArea.y}
                  onChange={(e) =>
                    setRoiConfig((p) => ({
                      ...p,
                      waitingArea: { ...p.waitingArea, y: Number(e.target.value) },
                    }))
                  }
                />
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  max="1"
                  className="input-control mono-num"
                  value={roiConfig.waitingArea.h}
                  onChange={(e) =>
                    setRoiConfig((p) => ({
                      ...p,
                      waitingArea: { ...p.waitingArea, h: Number(e.target.value) },
                    }))
                  }
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">Queue Lane Count</label>
              <input
                type="number"
                min="1"
                max="8"
                className="input-control mono-num"
                value={roiConfig.laneCount}
                onChange={(e) =>
                  setRoiConfig((p) => ({
                    ...p,
                    laneCount: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
              />
            </div>

            <div className="field-group">
              <label className="field-label">Service Zone X Start</label>
              <input
                type="number"
                step="0.05"
                min="0.1"
                max="0.95"
                className="input-control mono-num"
                value={roiConfig.serviceArea.x}
                onChange={(e) =>
                  setRoiConfig((p) => ({
                    ...p,
                    serviceArea: { ...p.serviceArea, x: Number(e.target.value) },
                  }))
                }
              />
            </div>
          </div>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              resetRoi();
              setSavedMsg('Restored default Queue ROI bounds.');
            }}
          >
            Reset ROI Defaults
          </button>
        </Panel>
      </div>
    </div>
  );
};
