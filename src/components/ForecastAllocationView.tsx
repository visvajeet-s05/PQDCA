import React from 'react';
import { QUEUE_TYPES } from '../config/constants';
import { generateCongestionForecast } from '../research/congestionForecaster';
import { AdaptiveDecisionEngine } from '../research/decisionEngine';
import {
  DEFAULT_OPERATIONAL_INPUTS,
  parseOperationalCsv,
  validateOperationalInputs,
  type OperationalInputs,
} from '../research/operationalConfig';
import { evaluateMM1, evaluateMMc } from '../research/queueingTheory';
import type { UncertaintyEstimate } from '../research/uncertaintyEngine';

interface ForecastAllocationViewProps {
  ops: OperationalInputs;
  onChangeOps: (next: OperationalInputs) => void;
  observedQueueCount: number;
  uncertainty: UncertaintyEstimate | null;
  observedArrivalRate: number;
  hasTemporalHistory: boolean;
  onApproveCounters: (nextCounters: number) => void;
}

export const ForecastAllocationView: React.FC<ForecastAllocationViewProps> = ({
  ops,
  onChangeOps,
  observedQueueCount,
  uncertainty,
  observedArrivalRate,
  hasTemporalHistory,
  onApproveCounters,
}) => {
  const validation = validateOperationalInputs(ops);

  const effectiveUncertainty: UncertaintyEstimate = uncertainty ?? {
    rawObservedCount: observedQueueCount,
    calibratedCount: observedQueueCount,
    intervalLow: Math.max(0, observedQueueCount - 2),
    intervalHigh: observedQueueCount + 2,
    intervalWidth: 4,
    nominalCoverage: 0.9,
    reliabilityScore: 0.85,
    visibilityCondition: 'Clear',
    isReliableForDecision: true,
    breakdown: {
      overlapOcclusion: 0.08,
      lowConfidenceRatio: 0.05,
      trackingInstability: 0.02,
      sceneDegradation: 0,
    },
    explanation: 'Using current workspace queue state and operational parameters.',
  };

  const arrivalRate =
    observedArrivalRate > 0
      ? observedArrivalRate
      : (ops.historicalArrivalRatePerMin ?? 0);

  const mm1 = validation.valid
    ? evaluateMM1({
        observedQueueCount: effectiveUncertainty.calibratedCount,
        arrivalRate,
        serviceRate: ops.serviceRatePerCounterPerMin,
      })
    : null;

  const mmc = validation.valid
    ? evaluateMMc({
        observedQueueCount: effectiveUncertainty.calibratedCount,
        arrivalRate,
        serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
        counters: ops.activeCounters,
      })
    : null;

  const forecast = validation.valid
    ? generateCongestionForecast({
        uncertainty: effectiveUncertainty,
        observedArrivalRatePerMin: arrivalRate,
        ops,
        hasTemporalHistory: hasTemporalHistory || ops.historicalArrivalRatePerMin !== null,
      })
    : null;

  const decisionEngine = new AdaptiveDecisionEngine();
  const decision = validation.valid
    ? decisionEngine.evaluate({
        uncertainty: effectiveUncertainty,
        arrivalRatePerMin: arrivalRate,
        ops,
      })
    : null;

  const [csvNotice, setCsvNotice] = React.useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text();
    const parsed = parseOperationalCsv(text);
    if (parsed) {
      onChangeOps({ ...ops, ...parsed });
      setCsvNotice({
        type: 'ok',
        text: `Imported operational parameters from ${f.name}.`,
      });
    } else {
      setCsvNotice({
        type: 'err',
        text: `Could not parse operational parameters from ${f.name}. Expected CSV headers such as queueType,activeCounters,serviceRatePerCounterPerMin.`,
      });
    }
    e.target.value = '';
  };

  const downloadOpsTemplate = () => {
    const sample = [
      'queueType,activeCounters,minCounters,maxCounters,availableStaff,serviceRatePerCounterPerMin,historicalArrivalRatePerMin,hourlyStaffCost,slaWaitThresholdMin',
      `${ops.queueType},${ops.activeCounters},${ops.minCounters},${ops.maxCounters},${ops.availableStaff},${ops.serviceRatePerCounterPerMin},${ops.historicalArrivalRatePerMin ?? ''},${ops.hourlyStaffCost},${ops.slaWaitThresholdMin}`,
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'operational_config_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header">
        <div>
          <h1>Forecasting &amp; Counter Allocation</h1>
          <p>
            M/M/1 vs. M/M/c queueing baselines, 5/15/30-minute horizons, and
            uncertainty-aware counter optimization J(x) = αW(x) + βC(x) + γR(x).
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn-secondary" onClick={downloadOpsTemplate}>
            CSV Template
          </button>
          <label className="btn-secondary" style={{ display: 'inline-flex', alignItems: 'center' }}>
            Import Operational CSV
            <input
              type="file"
              accept=".csv"
              style={{ display: 'none' }}
              onChange={handleCsvImport}
            />
          </label>
        </div>
      </div>

      {csvNotice && (
        <div className={`notice-box ${csvNotice.type}`}>{csvNotice.text}</div>
      )}

      {!validation.valid && (
        <div className="notice-box err">
          <strong>Operational Configuration Error:</strong>{' '}
          {validation.errors.join(' ')}
        </div>
      )}
      {validation.warnings.map((w, i) => (
        <div key={i} className="notice-box warn">
          {w}
        </div>
      ))}

      <div className="grid-2">
        {/* Operational Parameter Entry */}
        <div className="surface-card">
          <div className="section-title">Operational Parameters &amp; Constraints</div>
          <div className="grid-2" style={{ gap: 12 }}>
            <div className="field-group">
              <label className="field-label">Queue Facility Preset</label>
              <select
                className="select-control"
                value={ops.queueType}
                onChange={(e) => {
                  const preset = DEFAULT_OPERATIONAL_INPUTS[e.target.value];
                  if (preset) onChangeOps(preset);
                }}
              >
                {QUEUE_TYPES.map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label className="field-label">Active Counters (c)</label>
              <input
                type="number"
                className="input-control mono-num"
                value={ops.activeCounters}
                onChange={(e) =>
                  onChangeOps({ ...ops, activeCounters: Number(e.target.value) })
                }
              />
            </div>
            <div className="field-group">
              <label className="field-label">Min / Max Counters</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="number"
                  className="input-control mono-num"
                  value={ops.minCounters}
                  onChange={(e) =>
                    onChangeOps({ ...ops, minCounters: Number(e.target.value) })
                  }
                />
                <input
                  type="number"
                  className="input-control mono-num"
                  value={ops.maxCounters}
                  onChange={(e) =>
                    onChangeOps({ ...ops, maxCounters: Number(e.target.value) })
                  }
                />
              </div>
            </div>
            <div className="field-group">
              <label className="field-label">Available Staff</label>
              <input
                type="number"
                className="input-control mono-num"
                value={ops.availableStaff}
                onChange={(e) =>
                  onChangeOps({ ...ops, availableStaff: Number(e.target.value) })
                }
              />
            </div>
            <div className="field-group">
              <label className="field-label">Service Rate / Counter (μ/min)</label>
              <input
                type="number"
                step="0.05"
                className="input-control mono-num"
                value={ops.serviceRatePerCounterPerMin}
                onChange={(e) =>
                  onChangeOps({
                    ...ops,
                    serviceRatePerCounterPerMin: Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="field-group">
              <label className="field-label">Arrival Rate Baseline (λ/min)</label>
              <input
                type="number"
                step="0.05"
                placeholder="Not provided"
                className="input-control mono-num"
                value={ops.historicalArrivalRatePerMin ?? ''}
                onChange={(e) =>
                  onChangeOps({
                    ...ops,
                    historicalArrivalRatePerMin:
                      e.target.value === '' ? null : Number(e.target.value),
                  })
                }
              />
            </div>
            <div className="field-group">
              <label className="field-label">Hourly Staff Cost (units/hr)</label>
              <input
                type="number"
                className="input-control mono-num"
                value={ops.hourlyStaffCost}
                onChange={(e) =>
                  onChangeOps({ ...ops, hourlyStaffCost: Number(e.target.value) })
                }
              />
            </div>
            <div className="field-group">
              <label className="field-label">SLA Wait Limit (min)</label>
              <input
                type="number"
                className="input-control mono-num"
                value={ops.slaWaitThresholdMin}
                onChange={(e) =>
                  onChangeOps({
                    ...ops,
                    slaWaitThresholdMin: Number(e.target.value),
                  })
                }
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 4 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={ops.isWithinOperatingHours}
                onChange={(e) =>
                  onChangeOps({ ...ops, isWithinOperatingHours: e.target.checked })
                }
              />
              <span>Within Operating Hours ({ops.operatingHoursLabel})</span>
            </label>
          </div>
        </div>

        {/* Queueing Theory Baseline Comparison */}
        <div className="surface-card">
          <div className="section-title">Queueing-Theory Comparison (M/M/1 vs. M/M/c)</div>
          {mm1 && mmc ? (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th className="num">M/M/1 (c=1)</th>
                    <th className="num">M/M/c (c={mmc.counters})</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Combined Service Capacity (c·μ)</td>
                    <td className="num">{mm1.totalServiceCapacity.toFixed(2)} /min</td>
                    <td className="num">{mmc.totalServiceCapacity.toFixed(2)} /min</td>
                  </tr>
                  <tr>
                    <td>Utilization (ρ = λ / cμ)</td>
                    <td className="num">{mm1.utilizationRho.toFixed(2)}</td>
                    <td className="num">{mmc.utilizationRho.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td>Erlang-C Delay Probability</td>
                    <td className="num">{(mm1.delayProbabilityErlangC * 100).toFixed(1)}%</td>
                    <td className="num">{(mmc.delayProbabilityErlangC * 100).toFixed(1)}%</td>
                  </tr>
                  <tr>
                    <td>Queue Waiting Time (Wq)</td>
                    <td className="num">{mm1.stateConditionedWqMin.toFixed(1)} min</td>
                    <td className="num">{mmc.stateConditionedWqMin.toFixed(1)} min</td>
                  </tr>
                  <tr>
                    <td>Total System Time (W = Wq + 1/μ)</td>
                    <td className="num">{mm1.totalSystemTimeWMin.toFixed(1)} min</td>
                    <td className="num">{mmc.totalSystemTimeWMin.toFixed(1)} min</td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div className="notice-box err">Fix operational parameter errors to evaluate queueing models.</div>
          )}

          {decision && (
            <div style={{ marginTop: 16 }}>
              <div className="section-title">Decision Policy Recommendation</div>
              <div
                className={`notice-box ${
                  decision.policyTier === 'ABSTAIN'
                    ? 'err'
                    : decision.policyTier === 'CAUTIOUS'
                      ? 'warn'
                      : 'ok'
                }`}
              >
                <div>
                  <strong>{decision.policyTier}</strong> · Confidence: {decision.confidenceLabel}
                </div>
                <div style={{ fontWeight: 600, marginTop: 4 }}>{decision.actionTitle}</div>
                <div style={{ marginTop: 4 }}>{decision.explanation}</div>
                {decision.requiresAdminApproval && (
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => onApproveCounters(decision.recommendedCounters)}
                    >
                      Approve &amp; Apply {decision.recommendedCounters} Counters
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 5, 15, 30-min Horizon Forecast */}
      {forecast && (
        <div className="surface-card">
          <div className="section-title">Multi-Horizon Queue &amp; Congestion Forecast (5 / 15 / 30 min)</div>
          {!forecast.isTemporalContextAvailable ? (
            <div className="notice-box warn">{forecast.temporalWarning}</div>
          ) : (
            <>
              <div style={{ marginBottom: 12, fontSize: 13, color: 'var(--text-secondary)' }}>
                Current Congestion: <strong>{forecast.currentCongestion}</strong>
                {' · '}
                Projected Peak: <strong>{forecast.predictedPeakCongestion}</strong>
                {' · '}
                Expected 10-min Growth: <span className="mono-num">{forecast.expectedGrowthPer10Min}</span> people
                {forecast.timeToCriticalMinutes !== null && (
                  <>
                    {' · '}
                    Time to Critical: <span className="mono-num">{forecast.timeToCriticalMinutes} min</span>
                  </>
                )}
              </div>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Horizon</th>
                      <th className="num">Predicted Queue [90% Int]</th>
                      <th className="num">Predicted Wait [90% Int]</th>
                      <th className="num">Expected Arrival</th>
                      <th className="num">Service Cap</th>
                      <th>Congestion Level</th>
                    </tr>
                  </thead>
                  <tbody>
                    {forecast.horizons.map((h) => (
                      <tr key={h.horizonMinutes}>
                        <td>+{h.horizonMinutes} minutes</td>
                        <td className="num">
                          {h.predictedQueueMid.toFixed(1)} [{h.predictedQueueLow}–{h.predictedQueueHigh}]
                        </td>
                        <td className="num">
                          {h.predictedWaitMidMin.toFixed(1)} min [{h.predictedWaitLowMin}–{h.predictedWaitHighMin}]
                        </td>
                        <td className="num">{h.expectedArrivalRatePerMin}/min</td>
                        <td className="num">{h.expectedServiceRatePerMin}/min</td>
                        <td
                          className={
                            h.congestionLevel === 'Critical' || h.congestionLevel === 'High'
                              ? 'status-err'
                              : h.congestionLevel === 'Moderate'
                                ? 'status-warn'
                                : 'status-ok'
                          }
                        >
                          {h.congestionLevel}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Constrained Counter Allocation Optimization Matrix */}
      {decision && (
        <div className="surface-card">
          <div className="section-title">
            Cost-Constrained Counter Optimization Search Space (J(x) = αW(x) + βC(x) + γR(x))
          </div>
          <div style={{ marginBottom: 10, fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Baseline Comparison — Fixed: <span className="mono-num">{decision.comparisonMethods.fixedCounters}</span>
            {' · '}
            Rule-Based: <span className="mono-num">{decision.comparisonMethods.ruleBasedCounters}</span>
            {' · '}
            Deterministic M/M/c: <span className="mono-num">{decision.comparisonMethods.deterministicQueueingCounters}</span>
            {' · '}
            Proposed Uncertainty-Aware: <strong className="mono-num">{decision.comparisonMethods.proposedUncertaintyCounters}</strong>
            {' · '}
            Impact Estimate ({decision.estimatedImpact.impactType}): Wait Δ{' '}
            <span className="mono-num">{decision.estimatedImpact.waitReductionMin} min</span>, Cost Δ{' '}
            <span className="mono-num">{decision.estimatedImpact.additionalHourlyCost}/hr</span>
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="num">Counters (x)</th>
                  <th className="num">Expected Wait W(x)</th>
                  <th className="num">Upper Wait (Q_high)</th>
                  <th className="num">Utilization ρ</th>
                  <th className="num">Cost / hr</th>
                  <th className="num">SLA Risk R(x)</th>
                  <th className="num">Objective J(x)</th>
                </tr>
              </thead>
              <tbody>
                {decision.candidates.map((c) => (
                  <tr
                    key={c.counters}
                    style={
                      c.counters === decision.recommendedCounters
                        ? { background: '#eff6ff', fontWeight: 600 }
                        : undefined
                    }
                  >
                    <td className="num">
                      {c.counters} {c.counters === decision.currentCounters ? '(current)' : ''}
                    </td>
                    <td className="num">{c.expectedWaitMin.toFixed(1)} min</td>
                    <td className="num">{c.upperBoundWaitMin.toFixed(1)} min</td>
                    <td className="num">{(c.utilizationRho * 100).toFixed(1)}%</td>
                    <td className="num">{c.operatingCostPerHr}</td>
                    <td className="num">{c.slaRiskPenalty.toFixed(2)}</td>
                    <td className="num">{c.objectiveScoreJ.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
