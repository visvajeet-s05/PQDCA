import React, { useState } from 'react';
import { getAppConfig } from '../../config/settings';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { DetectorBaseModel } from '../../core/peopleDetector';
import { MetricCard, PageHeader, Panel } from '../ui/Primitives';

export const ModelManagementView: React.FC = () => {
  const { modelBase, changeModelBase, lastInferenceMs, lastInferenceFps, detector } =
    useWorkspace();
  const [switching, setSwitching] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const cfg = getAppConfig();

  const handleSwitch = async (next: DetectorBaseModel) => {
    setSwitching(true);
    setStatusNotice(null);
    try {
      await changeModelBase(next);
      setStatusNotice(`Vision backbone weights switched to ${next}.`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Model switch failed.');
    } finally {
      setSwitching(false);
    }
  };

  const modelReady = detector.getModelStatus().loaded;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Model Management & Pipeline Specs"
        subtitle="Client-side TensorFlow.js COCO-SSD backbone lifecycle, two-stage ByteTrack association thresholds, and Hybrid ML + NEX-CP predictor specifications."
      />

      {statusNotice && <div className="notice-box ok">{statusNotice}</div>}

      <div className="kpi-grid-4">
        <MetricCard
          label="Active Vision Backbone"
          value={modelBase}
          sub={modelReady ? 'Loaded in browser TensorFlow.js' : 'Lazy-loaded on first frame'}
          tone={modelReady ? 'ok' : 'default'}
        />
        <MetricCard
          label="Measured Inference Latency"
          value={lastInferenceMs > 0 ? `${lastInferenceMs.toFixed(1)} ms` : '—'}
          sub="Real wall-clock detector timing"
        />
        <MetricCard
          label="Measured Throughput"
          value={lastInferenceFps > 0 ? `${lastInferenceFps.toFixed(1)} FPS` : '—'}
          sub="Effective frame processing rate"
        />
        <MetricCard
          label="Predictor Architecture"
          value="Hybrid NEX-CP"
          sub="M/M/c + Ridge + GBDT (24 trees)"
          tone="pred"
        />
      </div>

      <div className="grid-2">
        <Panel
          title="COCO-SSD Detector Backbone"
          subtitle="Switch between lightweight real-time inference and higher-capacity MobileNetV2"
        >
          <div className="field-group">
            <label className="field-label">TensorFlow.js COCO-SSD Architecture</label>
            <select
              className="select-control"
              value={modelBase}
              disabled={switching}
              onChange={(e) => handleSwitch(e.target.value as DetectorBaseModel)}
            >
              <option value="lite_mobilenet_v2">
                lite_mobilenet_v2 (Fast CPU/WebGL real-time default)
              </option>
              <option value="mobilenet_v2">
                mobilenet_v2 (Higher accuracy, heavier inference)
              </option>
            </select>
            <div className="field-hint">
              {switching
                ? 'Loading TensorFlow.js model weights...'
                : 'Note: Pre-trained COCO-SSD runs client-side with a <= 0.20 detection floor so ByteTrack Stage 2 can recover partially occluded pedestrians.'}
            </div>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <tbody>
                <tr>
                  <td>Runtime Execution</td>
                  <td>Client-side Browser (TensorFlow.js WebGL/CPU)</td>
                </tr>
                <tr>
                  <td>High-Confidence Threshold (Track Stage 1)</td>
                  <td className="num">{cfg.YOLO_CONFIDENCE.toFixed(2)}</td>
                </tr>
                <tr>
                  <td>Low-Confidence Recovery Floor (Stage 2)</td>
                  <td className="num">0.20</td>
                </tr>
                <tr>
                  <td>Max Unmatched Track Age (Occlusion Memory)</td>
                  <td className="num">18 frames</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title="Hybrid Wait-Time & Uncertainty Specifications"
          subtitle="Analytical queueing features combined with regularized linear & boosted tree residuals"
        >
          <div className="data-table-wrap">
            <table className="data-table">
              <tbody>
                <tr>
                  <td>Queueing Base Model</td>
                  <td>State-conditioned M/M/c + Erlang-C</td>
                </tr>
                <tr>
                  <td>Parametric Residual Component</td>
                  <td>Ridge Linear Regression (L2 = 0.10, weight 0.60)</td>
                </tr>
                <tr>
                  <td>Nonparametric Residual Component</td>
                  <td>Gradient Boosted Stumps (24 trees, lr = 0.12, weight 0.40)</td>
                </tr>
                <tr>
                  <td>Engineered Feature Vector</td>
                  <td className="num">10 features (Q, ΔQ, λ, μ, c, ρ, Wq, C(c,a), occ, span)</td>
                </tr>
                <tr>
                  <td>Interval Calibration</td>
                  <td>Weighted NEX-CP (decay = 0.985, α = 0.10)</td>
                </tr>
                <tr>
                  <td>Target Empirical Coverage</td>
                  <td className="num">90.0%</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
};
