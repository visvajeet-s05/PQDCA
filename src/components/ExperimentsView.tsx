import React, { useEffect, useRef, useState } from 'react';
import {
  runAllExperiments,
  type ExperimentRow,
  type FullExperimentSuiteReport,
} from '../research/experiments';

function ExperimentTable({
  title,
  subtitle,
  rows,
}: {
  title: string;
  subtitle: string;
  rows: ExperimentRow[];
}) {
  if (!rows || rows.length === 0) return null;
  const cols = Object.keys(rows[0].metrics);

  return (
    <div className="surface-card">
      <div className="section-title">{title}</div>
      <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
        {subtitle}
      </p>
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Method / Regime</th>
              {cols.map((c) => (
                <th key={c} className="num">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr
                key={idx}
                style={
                  r.method.includes('Proposed') || r.method.includes('Full Proposed')
                    ? { background: '#eff6ff', fontWeight: 600 }
                    : undefined
                }
              >
                <td>{r.method}</td>
                {cols.map((c) => (
                  <td key={c} className="num">
                    {String(r.metrics[c] ?? '—')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export const ExperimentsView: React.FC = () => {
  const [report, setReport] = useState<FullExperimentSuiteReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadExperiments = async (forceClientRun = false) => {
    setLoading(true);
    setError(null);
    try {
      if (!forceClientRun) {
        const res = await fetch('/api/experiments');
        if (res.ok) {
          const data = (await res.json()) as FullExperimentSuiteReport;
          setReport(data);
          setLoading(false);
          return;
        }
      }
      await new Promise((r) => window.setTimeout(r, 20));
      const clientReport = runAllExperiments();
      setReport(clientReport);
    } catch (err) {
      try {
        const fallback = runAllExperiments();
        setReport(fallback);
      } catch {
        setError(err instanceof Error ? err.message : 'Failed to run benchmark suite');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExperiments(false);
  }, []);

  useEffect(() => {
    if (!report || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 960;
    const h = 290;
    canvas.width = w;
    canvas.height = h;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    const drawBarGroup = (
      ox: number,
      oy: number,
      pw: number,
      ph: number,
      title: string,
      items: Array<{ label: string; value: number; highlight?: boolean }>
    ) => {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(title, ox, oy - 12);

      const maxVal = Math.max(1, ...items.map((x) => x.value)) * 1.15;
      const rowH = ph / items.length;

      items.forEach((item, idx) => {
        const y = oy + idx * rowH + 6;
        const barH = Math.max(10, rowH - 14);
        const labelW = 175;
        const availW = pw - labelW - 55;
        const bw = (item.value / maxVal) * availW;

        ctx.fillStyle = '#334155';
        ctx.font = '11.5px "DM Sans", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(item.label, ox, y + barH * 0.72);

        ctx.fillStyle = item.highlight ? '#1d4ed8' : '#cbd5e1';
        ctx.fillRect(ox + labelW, y, Math.max(2, bw), barH);

        ctx.fillStyle = '#0f172a';
        ctx.font = '600 11.5px "JetBrains Mono", monospace';
        ctx.fillText(item.value.toFixed(2), ox + labelW + bw + 8, y + barH * 0.72);
      });
    };

    const expDItems = report.experimentD_WaitingTimePrediction.map((r) => {
      const raw = String(r.metrics['MAE (5-seed mean±sd)'] ?? '0');
      const val = parseFloat(raw.split('±')[0]) || 0;
      const shortLabel = r.method
        .replace('Proposed Hybrid (M/M/c + GBDT + NEX-CP)', 'Proposed Hybrid (2.0)')
        .replace('Temporal State-Space (LSTM-equiv)', 'Temporal State-Space')
        .replace('Linear Regression (Ridge)', 'Ridge Linear')
        .replace('Queueing Theory (M/M/c)', 'M/M/c Baseline');
      return {
        label: shortLabel.slice(0, 26),
        value: val,
        highlight: r.method.includes('Proposed'),
      };
    });

    const expHItems = report.experimentH_Ablation.map((r) => ({
      label: r.method
        .replace('Full Proposed Smart-PQTADA 2.0', 'Full Smart-PQTADA 2.0')
        .replace('w/o Occlusion Uncertainty Calibration', 'w/o Occlusion Calib')
        .replace('w/o ML Residual Correction (Pure M/M/c)', 'w/o ML Residual (M/M/c)')
        .replace('w/o Queueing-Theory Features', 'w/o Queueing Features'),
      value: Number(r.metrics.MAE ?? 0),
      highlight: r.method.includes('Full Proposed'),
    }));

    drawBarGroup(24, 38, 440, 230, 'Experiment D: Wait-Time MAE (min, 5-seed mean)', expDItems);
    drawBarGroup(500, 38, 436, 230, 'Experiment H: Ablation Study MAE (min)', expHItems);
  }, [report]);

  const downloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smart_pqtada_2_experiment_results.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header">
        <div>
          <h1>Experiments &amp; Statistical Validation (A–H)</h1>
          <p>
            Deterministic TypeScript execution across multi-seed controlled discrete-event
            queue simulations and synthetic multi-frame ROI scenes.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadExperiments(true)}
            disabled={loading}
          >
            {loading ? 'Running...' : 'Re-run Suite Locally'}
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={downloadJson}
            disabled={!report}
          >
            Export JSON Report
          </button>
        </div>
      </div>

      {report && (
        <div className="notice-box warn">
          <strong>Benchmark Scope Disclosure:</strong> {report.disclaimer} Seeds evaluated:{' '}
          <span className="mono-num">{report.seedsEvaluated.join(', ')}</span> · Generated:{' '}
          <span className="mono-num">{report.generatedAtIso}</span>
        </div>
      )}

      {error && <div className="notice-box err">{error}</div>}

      {report && (
        <>
          <div className="surface-card">
            <div className="section-title">Comparative Error &amp; Ablation Summary</div>
            <div className="chart-stage">
              <canvas ref={canvasRef} style={{ maxWidth: '100%', height: 'auto' }} />
            </div>
          </div>

          <ExperimentTable
            title="Experiment A: Detection & Low-Confidence Recovery Simulation"
            subtitle="Controlled 120-frame crowd simulation comparing v1.0 HOG+SVM characteristics against COCO-SSD + ByteTrack two-stage low-confidence retention."
            rows={report.experimentA_DetectionSimulation}
          />

          <ExperimentTable
            title="Experiment B: Queue Count vs. Raw Crowd Count (ByteTrack + ROI)"
            subtitle="Separates waiting customers from passersby outside the queue ROI and preserves occluded queue IDs."
            rows={report.experimentB_QueueEstimation}
          />

          <ExperimentTable
            title="Experiment C: Occlusion-Aware Non-Exchangeable Conformal Calibration"
            subtitle="Compares uncalibrated fixed intervals, exchangeable split conformal, and occlusion-calibrated NEX-CP targeting 90% empirical coverage."
            rows={report.experimentC_Uncertainty}
          />

          <ExperimentTable
            title="Experiment D: Waiting-Time Prediction Models (5-Seed Chronological Eval)"
            subtitle="Chronological 65/15/20 train/calibration/test evaluation comparing v1.0 linear multiplication, M/M/c, statistical/ML baselines, and Hybrid M/M/c+Ridge+GBDT+NEX-CP."
            rows={report.experimentD_WaitingTimePrediction}
          />

          <ExperimentTable
            title="Experiment E: Multi-Horizon Forecasting (5 / 15 / 30 Minutes)"
            subtitle="Hybrid point error, empirical 90% coverage, interval width, and Winkler interval score across forecast horizons."
            rows={report.experimentE_HorizonForecasting}
          />

          <ExperimentTable
            title="Experiment F: Adaptive Counter Allocation Policies"
            subtitle="Evaluates fixed staffing, threshold rule, deterministic queueing, and uncertainty-aware J(x) optimization with low-reliability abstention."
            rows={report.experimentF_CounterAllocation}
          />

          <ExperimentTable
            title="Experiment G: Stress Robustness Under Occlusion & Arrival Surges"
            subtitle="Tests wait-time MAE and 90% conformal coverage under Clear, Mixed Occlusion + Surge, and Severe Occlusion + Surge stress."
            rows={report.experimentG_Robustness}
          />

          <ExperimentTable
            title="Experiment H: Component Ablation Study"
            subtitle="Measures individual contributions of queueing-theory features, occlusion calibration, and ML residual correction."
            rows={report.experimentH_Ablation}
          />

          <div className="surface-card">
            <div className="section-title">Paired Statistical Significance Validation</div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Comparison</th>
                    <th className="num">Mean Diff (min)</th>
                    <th className="num">Std Diff</th>
                    <th className="num">95% CI</th>
                    <th className="num">Paired t-stat</th>
                    <th className="num">Cohen&apos;s d</th>
                    <th>Significant (p &lt; 0.05)</th>
                  </tr>
                </thead>
                <tbody>
                  {report.statisticalValidation.map((s, idx) => (
                    <tr key={idx}>
                      <td>{s.comparison}</td>
                      <td className="num">{s.meanDiff.toFixed(3)}</td>
                      <td className="num">{s.stdDiff.toFixed(3)}</td>
                      <td className="num">
                        [{s.ci95Low.toFixed(3)}, {s.ci95High.toFixed(3)}]
                      </td>
                      <td className="num">{s.tStat.toFixed(3)}</td>
                      <td className="num">{s.cohensD.toFixed(3)}</td>
                      <td className={s.significantAt05 ? 'status-ok' : 'status-warn'}>
                        {s.significantAt05 ? 'Yes (Significant)' : 'No (Marginal)'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
