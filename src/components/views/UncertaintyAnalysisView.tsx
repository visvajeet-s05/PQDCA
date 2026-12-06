import React, { useMemo } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { runAllExperiments } from '../../research/experiments';
import { HorizontalBarChart } from '../charts/InteractiveCharts';
import { EmptyState, MetricCard, PageHeader, Panel } from '../ui/Primitives';

export const UncertaintyAnalysisView: React.FC = () => {
  const {
    navigate,
    analysis,
    liveSnapshot,
    activeCalibratedCount,
    activeInterval,
    activeReliability,
    activeVisibility,
    activePolicyTier,
  } = useWorkspace();

  const expReport = useMemo(() => runAllExperiments(), []);
  const unc = analysis?.uncertainty ?? null;
  const diag = analysis?.queueState?.sceneDiagnostics ?? null;
  const hasObservation = Boolean(analysis || liveSnapshot);

  const width = Math.max(0, activeInterval[1] - activeInterval[0]);
  const breakdownItems = useMemo(() => {
    const b = unc?.breakdown ?? {
      overlapOcclusion: 0.08,
      lowConfidenceRatio: 0.05,
      trackingInstability: 0.02,
      sceneDegradation: 0,
    };
    return [
      {
        label: 'Pairwise Bounding-Box Overlap (Occlusion)',
        value: b.overlapOcclusion * 100,
        displayValue: `${(b.overlapOcclusion * 100).toFixed(1)}%`,
        tone: (b.overlapOcclusion > 0.35 ? 'err' : b.overlapOcclusion > 0.18 ? 'warn' : 'accent') as
          | 'err'
          | 'warn'
          | 'accent',
      },
      {
        label: 'Low-Confidence Detection Ratio (ByteTrack Stage 2)',
        value: b.lowConfidenceRatio * 100,
        displayValue: `${(b.lowConfidenceRatio * 100).toFixed(1)}%`,
        tone: (b.lowConfidenceRatio > 0.35 ? 'warn' : 'secondary') as 'warn' | 'secondary',
      },
      {
        label: 'Tracking Instability / ID Switch Proxy',
        value: b.trackingInstability * 100,
        displayValue: `${(b.trackingInstability * 100).toFixed(1)}%`,
        tone: 'pred' as const,
      },
      {
        label: 'Scene Illumination / Blur Degradation',
        value: b.sceneDegradation * 100,
        displayValue: `${(b.sceneDegradation * 100).toFixed(1)}%`,
        tone: (b.sceneDegradation > 0.3 ? 'err' : 'accent') as 'err' | 'accent',
      },
    ];
  }, [unc?.breakdown]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Uncertainty Analysis & Conformal Calibration"
        subtitle="Non-exchangeable conformal prediction (NEX-CP) interval diagnostics, occlusion attribution, and low-reliability abstention governance."
        actions={
          <button
            type="button"
            className="btn-secondary"
            onClick={() => navigate('research')}
          >
            Full Benchmark Suite A–H
          </button>
        }
      />

      <div className="kpi-grid-4">
        <MetricCard
          label="Calibrated Queue [90% Int]"
          value={hasObservation ? activeCalibratedCount.toFixed(1) : '—'}
          sub={
            hasObservation
              ? `Interval: [${activeInterval[0]}, ${activeInterval[1]}] (width ${width})`
              : 'Awaiting media or live observation'
          }
          tone="pred"
        />
        <MetricCard
          label="Observation Reliability"
          value={hasObservation ? `${Math.round(activeReliability * 100)}%` : '—'}
          sub={`Condition: ${activeVisibility}`}
          tone={activeReliability < 0.5 ? 'err' : activeReliability < 0.72 ? 'warn' : 'ok'}
        />
        <MetricCard
          label="Nominal Conformal Coverage"
          value="90.0%"
          sub="Target 1 - α = 0.90 (exponentially weighted NEX-CP)"
        />
        <MetricCard
          label="Abstention Policy Tier"
          value={activePolicyTier}
          sub={
            activePolicyTier === 'ABSTAIN'
              ? 'Counter changes suppressed until feed clarifies'
              : 'Uncertainty bounds propagated to J(x)'
          }
          tone={activePolicyTier === 'ABSTAIN' ? 'err' : activePolicyTier === 'CAUTIOUS' ? 'warn' : 'ok'}
        />
      </div>

      {!hasObservation && (
        <EmptyState
          title="Showing Deterministic Calibration Benchmarks (No Active Media)"
          description="Live uncertainty decomposition updates automatically when an image, video, or webcam feed is processed. Deterministic Experiments C and G remain inspectable below."
          actionLabel="Analyze Media in Command Centre"
          onAction={() => navigate('live')}
        />
      )}

      <div className="notice-box warn" style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Detector Confidence ≠ Queue Estimate Reliability:</strong> Raw COCO-SSD bounding-box scores
          only measure single-object visual confidence for visible detections. True queue-estimate reliability
          also accounts for hidden crowd occlusion, Stage-2 recovered tracks, tracking ID switches, and frame
          lighting/blur degradation.
        </div>
      </div>

      <div className="grid-2">
        <Panel
          title="Uncertainty Penalty Attribution"
          subtitle="Weighted penalty contributions inflating conformal interval width and lowering reliability"
        >
          <HorizontalBarChart items={breakdownItems} unit="%" />
          {unc && (
            <div className="notice-box" style={{ marginTop: 14 }}>
              <strong>Calibrator Explanation:</strong> {unc.explanation}
            </div>
          )}
        </Panel>

        <Panel
          title="Scene Illumination & Focus Diagnostics"
          subtitle="Measured pixel-level luminance and Laplacian edge energy from latest frame"
        >
          {diag ? (
            <div className="data-table-wrap">
              <table className="data-table">
                <tbody>
                  <tr>
                    <td>Mean Luminance (0–255)</td>
                    <td className="num">{diag.meanBrightness.toFixed(1)}</td>
                  </tr>
                  <tr>
                    <td>Contrast Std Dev</td>
                    <td className="num">{diag.contrastStd.toFixed(1)}</td>
                  </tr>
                  <tr>
                    <td>Laplacian Sharpness Score</td>
                    <td className="num">{diag.blurScore.toFixed(1)}</td>
                  </tr>
                  <tr>
                    <td>Lighting Regime</td>
                    <td className={diag.lightingCondition === 'Normal' ? 'status-ok' : 'status-warn'}>
                      {diag.lightingCondition}
                    </td>
                  </tr>
                  <tr>
                    <td>Blur Condition</td>
                    <td className={diag.blurCondition === 'Sharp' ? 'status-ok' : 'status-err'}>
                      {diag.blurCondition}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div className="notice-box">
              Process an image or video frame to display live pixel luminance, contrast, and blur metrics.
            </div>
          )}
        </Panel>
      </div>

      <div className="grid-2">
        <Panel
          title="Experiment C: Conformal Calibration Comparison"
          subtitle="Synthetic 90% empirical coverage across standard vs. occlusion-aware NEX-CP"
        >
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Method</th>
                  {Object.keys(expReport.experimentC_Uncertainty[0]?.metrics ?? {}).map((col) => (
                    <th key={col} className="num">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {expReport.experimentC_Uncertainty.map((row, i) => (
                  <tr key={i} className={row.method.includes('NEX-CP') ? 'row-highlight' : ''}>
                    <td>{row.method}</td>
                    {Object.values(row.metrics).map((val, vi) => (
                      <td key={vi} className="num">
                        {String(val)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title="Experiment G: Occlusion & Arrival Surge Stress"
          subtitle="Empirical coverage and wait-time MAE under mild vs. severe occlusion stress"
        >
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Stress Regime</th>
                  {Object.keys(expReport.experimentG_Robustness[0]?.metrics ?? {}).map((col) => (
                    <th key={col} className="num">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {expReport.experimentG_Robustness.map((row, i) => (
                  <tr key={i}>
                    <td>{row.method}</td>
                    {Object.values(row.metrics).map((val, vi) => (
                      <td key={vi} className="num">
                        {String(val)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
};
