import React, { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import {
  runAllExperiments,
  type ExperimentRow,
  type FullExperimentSuiteReport,
} from '../../research/experiments';
import { HorizontalBarChart } from '../charts/InteractiveCharts';
import { MetricCard, PageHeader, Panel } from '../ui/Primitives';

const ExperimentTablePanel: React.FC<{
  title: string;
  subtitle: string;
  rows: ExperimentRow[];
}> = ({ title, subtitle, rows }) => {
  if (!rows || rows.length === 0) return null;
  const cols = Object.keys(rows[0].metrics);

  return (
    <Panel title={title} subtitle={subtitle}>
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
                className={
                  r.method.includes('Proposed') || r.method.includes('Full Proposed')
                    ? 'row-highlight'
                    : ''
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
    </Panel>
  );
};

export const ResearchLabView: React.FC = () => {
  const [report, setReport] = useState<FullExperimentSuiteReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      await new Promise((r) => window.setTimeout(r, 15));
      setReport(runAllExperiments());
    } catch (err) {
      try {
        setReport(runAllExperiments());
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

  const expDBars = useMemo(() => {
    if (!report) return [];
    return report.experimentD_WaitingTimePrediction.map((r) => {
      const raw = String(r.metrics['MAE (5-seed mean±sd)'] ?? '0');
      const val = parseFloat(raw.split('±')[0]) || 0;
      const isProp = r.method.includes('Proposed');
      return {
        label: r.method
          .replace('Proposed Hybrid (M/M/c + GBDT + NEX-CP)', 'Proposed Hybrid (2.0)')
          .replace('Temporal State-Space (LSTM-equiv)', 'Temporal State-Space'),
        value: val,
        displayValue: `${val.toFixed(2)} min`,
        highlight: isProp,
        tone: (isProp ? 'accent' : 'secondary') as 'accent' | 'secondary',
      };
    });
  }, [report]);

  const expHBars = useMemo(() => {
    if (!report) return [];
    return report.experimentH_Ablation.map((r) => {
      const val = Number(r.metrics.MAE ?? 0);
      const isProp = r.method.includes('Full Proposed');
      return {
        label: r.method
          .replace('Full Proposed Smart-PQTADA 2.0', 'Full Smart-PQTADA 2.0')
          .replace('w/o Occlusion Uncertainty Calibration', 'w/o Occlusion Calib')
          .replace('w/o ML Residual Correction (Pure M/M/c)', 'w/o ML Residual (M/M/c)')
          .replace('w/o Queueing-Theory Features', 'w/o Queueing Features'),
        value: val,
        displayValue: `${val.toFixed(2)} min`,
        highlight: isProp,
        tone: (isProp ? 'accent' : 'pred') as 'accent' | 'pred',
      };
    });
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
      <PageHeader
        title="Research Laboratory — Experiments A–H"
        subtitle="Deterministic multi-seed controlled discrete-event queue simulations, occlusion ablation diagnostics, and paired statistical validation."
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => loadExperiments(true)}
              disabled={loading}
            >
              <RefreshCw size={14} /> {loading ? 'Running...' : 'Re-run Suite Locally'}
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={downloadJson}
              disabled={!report}
            >
              <Download size={14} /> Export JSON Report
            </button>
          </>
        }
      />

      {report && (
        <>
          <div className="kpi-grid-4">
            <MetricCard
              label="Experiment Suites"
              value="A – H (8 Suites)"
              sub={`Evaluated across ${report.seedsEvaluated.length} deterministic seeds`}
            />
            <MetricCard
              label="Reproducible Seeds"
              value={report.seedsEvaluated.join(', ')}
              sub="Chronological 65/15/20 train/cal/test"
            />
            <MetricCard
              label="Best Wait MAE (Exp D)"
              value={
                expDBars.length > 0
                  ? `${Math.min(...expDBars.map((b) => b.value)).toFixed(2)} min`
                  : '—'
              }
              sub="Proposed Hybrid (M/M/c + Ridge + GBDT + NEX-CP)"
              tone="ok"
            />
            <MetricCard
              label="Paired t-Tests"
              value={`${report.statisticalValidation.filter((s) => s.significantAt05).length} / ${report.statisticalValidation.length}`}
              sub="Significant improvements (p < 0.05)"
              tone="pred"
            />
          </div>

          <div className="notice-box warn">
            <strong>Benchmark Scope Disclosure:</strong> {report.disclaimer} Generated:{' '}
            <span className="mono-num">{report.generatedAtIso}</span>
          </div>
        </>
      )}

      {error && <div className="notice-box err">{error}</div>}

      {report && (
        <>
          <div className="grid-2">
            <Panel
              title="Experiment D: Wait-Time MAE (5-Seed Mean)"
              subtitle="Lower error indicates tighter chronological test-set generalization"
            >
              <HorizontalBarChart items={expDBars} />
            </Panel>
            <Panel
              title="Experiment H: Component Ablation MAE"
              subtitle="Error degradation when removing calibration, ML residuals, or queueing features"
            >
              <HorizontalBarChart items={expHBars} />
            </Panel>
          </div>

          <ExperimentTablePanel
            title="Experiment A: Detection & Low-Confidence Recovery Simulation"
            subtitle="Controlled 120-frame crowd simulation comparing v1.0 HOG+SVM characteristics against COCO-SSD + ByteTrack two-stage recovery."
            rows={report.experimentA_DetectionSimulation}
          />
          <ExperimentTablePanel
            title="Experiment B: Queue Count vs. Raw Crowd Count (ByteTrack + ROI)"
            subtitle="Separates waiting customers from passersby outside Queue ROI and preserves occluded queue IDs."
            rows={report.experimentB_QueueEstimation}
          />
          <ExperimentTablePanel
            title="Experiment C: Occlusion-Aware Non-Exchangeable Conformal Calibration"
            subtitle="Compares uncalibrated intervals, exchangeable split conformal, and occlusion-calibrated NEX-CP targeting 90% coverage."
            rows={report.experimentC_Uncertainty}
          />
          <ExperimentTablePanel
            title="Experiment D: Waiting-Time Prediction Models (5-Seed Chronological Eval)"
            subtitle="Chronological evaluation comparing v1.0 linear multiplication, M/M/c, statistical/ML baselines, and Proposed Hybrid."
            rows={report.experimentD_WaitingTimePrediction}
          />
          <ExperimentTablePanel
            title="Experiment E: Multi-Horizon Forecasting (5 / 15 / 30 Minutes)"
            subtitle="Point error, empirical 90% coverage, interval width, and Winkler score across forecast horizons."
            rows={report.experimentE_HorizonForecasting}
          />
          <ExperimentTablePanel
            title="Experiment F: Adaptive Counter Allocation Policies"
            subtitle="Evaluates fixed staffing, threshold rules, deterministic M/M/c, and uncertainty-aware J(x) optimization."
            rows={report.experimentF_CounterAllocation}
          />
          <ExperimentTablePanel
            title="Experiment G: Stress Robustness Under Occlusion & Arrival Surges"
            subtitle="Wait-time MAE and 90% conformal coverage under Clear, Mixed Occlusion + Surge, and Severe Occlusion stress."
            rows={report.experimentG_Robustness}
          />
          <ExperimentTablePanel
            title="Experiment H: Component Ablation Study"
            subtitle="Quantifies individual contributions of queueing-theory features, occlusion calibration, and ML residual correction."
            rows={report.experimentH_Ablation}
          />

          <Panel
            title="Paired Statistical Significance Validation"
            subtitle="5-seed paired t-test, 95% confidence interval, and Cohen's d effect size"
          >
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
          </Panel>
        </>
      )}
    </div>
  );
};
