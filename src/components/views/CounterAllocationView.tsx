import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, Sliders, Upload, XCircle } from 'lucide-react';
import { QUEUE_TYPES } from '../../config/constants';
import { useWorkspace } from '../../context/WorkspaceContext';
import { AdaptiveDecisionEngine } from '../../research/decisionEngine';
import {
  DEFAULT_OPERATIONAL_INPUTS,
  parseOperationalCsv,
  validateOperationalInputs,
} from '../../research/operationalConfig';
import { evaluateMMc } from '../../research/queueingTheory';
import type { UncertaintyEstimate } from '../../research/uncertaintyEngine';
import { ConfirmDialog, MetricCard, PageHeader, Panel } from '../ui/Primitives';

export const CounterAllocationView: React.FC = () => {
  const {
    navigate,
    ops,
    updateOps,
    analysis,
    liveSnapshot,
    unifiedState,
    activeCalibratedCount,
    activeInterval,
    activeReliability,
    activeVisibility,
    activeArrivalRate,
    approveCounters,
    rejectRecommendation,
  } = useWorkspace();

  const [csvNotice, setCsvNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [confirmMode, setConfirmMode] = useState<'approve' | 'modify' | 'reject' | null>(null);
  const [customCounters, setCustomCounters] = useState<number>(ops.activeCounters);
  const [rejectReason, setRejectReason] = useState('');

  const validation = useMemo(() => validateOperationalInputs(ops), [ops]);
  const arrivalRate =
    activeArrivalRate > 0 ? activeArrivalRate : (ops.historicalArrivalRatePerMin ?? 0);

  const effectiveUncertainty: UncertaintyEstimate = useMemo(
    () =>
      analysis?.uncertainty ?? {
        rawObservedCount: liveSnapshot?.rawVisible ?? activeCalibratedCount,
        calibratedCount: activeCalibratedCount,
        intervalLow: activeInterval[0],
        intervalHigh: activeInterval[1],
        intervalWidth: Math.max(0, activeInterval[1] - activeInterval[0]),
        nominalCoverage: 0.9,
        reliabilityScore: activeReliability || 0.85,
        visibilityCondition: (activeVisibility as UncertaintyEstimate['visibilityCondition']) || 'Clear',
        isReliableForDecision: (activeReliability || 0.85) >= 0.5,
        breakdown: {
          overlapOcclusion: 0.08,
          lowConfidenceRatio: 0.05,
          trackingInstability: 0.02,
          sceneDegradation: 0,
        },
        explanation: 'Using current workspace queue state and operational parameters.',
      },
    [
      activeCalibratedCount,
      activeInterval,
      activeReliability,
      activeVisibility,
      analysis?.uncertainty,
      liveSnapshot?.rawVisible,
    ]
  );

  const decision = useMemo(() => {
    if (!validation.valid) return null;
    const engine = new AdaptiveDecisionEngine();
    return engine.evaluate({
      uncertainty: effectiveUncertainty,
      arrivalRatePerMin: arrivalRate,
      ops,
    });
  }, [arrivalRate, effectiveUncertainty, ops, validation.valid]);

  const currentMmc = useMemo(
    () =>
      evaluateMMc({
        observedQueueCount: activeCalibratedCount,
        arrivalRate,
        serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
        counters: ops.activeCounters,
      }),
    [activeCalibratedCount, arrivalRate, ops.activeCounters, ops.serviceRatePerCounterPerMin]
  );

  const recommendedMmc = useMemo(
    () =>
      evaluateMMc({
        observedQueueCount: activeCalibratedCount,
        arrivalRate,
        serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
        counters: decision?.recommendedCounters ?? ops.activeCounters,
      }),
    [
      activeCalibratedCount,
      arrivalRate,
      decision?.recommendedCounters,
      ops.activeCounters,
      ops.serviceRatePerCounterPerMin,
    ]
  );

  const handleCsvImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text();
    const parsed = parseOperationalCsv(text);
    if (parsed) {
      updateOps({ ...ops, ...parsed });
      setCsvNotice({ type: 'ok', text: `Imported operational parameters from ${f.name}.` });
    } else {
      setCsvNotice({
        type: 'err',
        text: `Could not parse operational CSV from ${f.name}. Expected headers: queueType,activeCounters,serviceRatePerCounterPerMin.`,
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

  const recCounters = unifiedState?.recommendation.recommendedCounters ?? decision?.recommendedCounters ?? ops.activeCounters;
  const counterSlots =
    unifiedState && unifiedState.counters.length > 0
      ? unifiedState.counters.map((c) => {
          const isActive = c.status === 'active';
          const isRecommended = c.status === 'recommended_open' || c.index <= recCounters;
          return {
            id: c.index,
            isActive,
            isRecommended,
            stateLabel:
              c.status === 'active'
                ? 'Active'
                : c.status === 'recommended_open'
                  ? 'Recommended Open'
                  : 'Standby',
            loadPct: c.utilizationPct,
          };
        })
      : Array.from({ length: Math.max(1, ops.maxCounters) }, (_, i) => {
          const id = i + 1;
          const isActive = id <= ops.activeCounters;
          const isRecommended = id <= recCounters;
          const utilPct = Math.min(100, currentMmc.utilizationRho * 100);
          return {
            id,
            isActive,
            isRecommended,
            stateLabel: isActive
              ? 'Active'
              : isRecommended
                ? 'Recommended Open'
                : 'Standby',
            loadPct: isActive ? Math.max(6, utilPct * (1 - i * 0.04)) : 0,
          };
        });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Counter Allocation & Staffing Optimizer"
        subtitle="Constrained uncertainty-aware counter optimization J(x) = αW(x) + βC(x) + γR(x) with mandatory operator confirmation."
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={downloadOpsTemplate}>
              <Download size={14} /> CSV Template
            </button>
            <label className="btn-secondary" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Import Operational CSV
              <input type="file" accept=".csv" style={{ display: 'none' }} onChange={handleCsvImport} />
            </label>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => navigate('digital-twin')}
            >
              Preview in 3D Twin
            </button>
          </>
        }
      />

      {csvNotice && <div className={`notice-box ${csvNotice.type}`}>{csvNotice.text}</div>}
      {!validation.valid && (
        <div className="notice-box err">
          <strong>Configuration Error:</strong> {validation.errors.join(' ')}
        </div>
      )}
      {validation.warnings.map((w, i) => (
        <div key={i} className="notice-box warn">
          {w}
        </div>
      ))}

      <div className="kpi-grid-4">
        <MetricCard
          label="Current Active Counters"
          value={`${ops.activeCounters} / ${ops.maxCounters}`}
          sub={`Staff available: ${ops.availableStaff} · Cost: ${ops.activeCounters * ops.hourlyStaffCost}/hr`}
        />
        <MetricCard
          label="Recommended Counters"
          value={decision ? `${decision.recommendedCounters}` : '—'}
          sub={
            decision
              ? `Tier: ${decision.policyTier} · Approval: ${(unifiedState?.recommendation.status ?? 'pending').toUpperCase()}`
              : 'Invalid constraints'
          }
          tone={
            decision?.policyTier === 'ABSTAIN'
              ? 'err'
              : decision?.policyTier === 'CAUTIOUS'
                ? 'warn'
                : 'ok'
          }
        />
        <MetricCard
          label="Wait Impact Estimate"
          value={
            decision
              ? `${decision.estimatedImpact.waitReductionMin >= 0 ? '-' : '+'}${Math.abs(decision.estimatedImpact.waitReductionMin).toFixed(1)} min`
              : '—'
          }
          sub={`${decision?.estimatedImpact.impactType ?? 'Model Estimate'}`}
          tone="pred"
        />
        <MetricCard
          label="Net Operating Cost Δ"
          value={
            decision
              ? `${decision.estimatedImpact.additionalHourlyCost >= 0 ? '+' : ''}${decision.estimatedImpact.additionalHourlyCost}/hr`
              : '—'
          }
          sub={`Current ρ=${(currentMmc.utilizationRho * 100).toFixed(0)}% → Post ${(recommendedMmc.utilizationRho * 100).toFixed(0)}%`}
        />
      </div>

      {/* Counter Grid Status Cards */}
      <Panel
        title="Service Counter Status Grid"
        subtitle="Real-time active status vs. optimizer staffing proposal (no automatic hardware changes without approval)"
        actions={
          decision && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {decision.requiresAdminApproval && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setConfirmMode('approve')}
                >
                  <CheckCircle2 size={15} /> Approve &amp; Apply ({decision.recommendedCounters})
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setCustomCounters(decision.recommendedCounters);
                  setConfirmMode('modify');
                }}
              >
                <Sliders size={14} /> Modify Counters
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  setRejectReason('');
                  setConfirmMode('reject');
                }}
              >
                <XCircle size={14} /> Defer / Reject
              </button>
            </div>
          )
        }
      >
        <div className="grid-counters">
          {counterSlots.map((slot) => (
            <div
              key={slot.id}
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--radius-control)',
                border: `1px solid ${
                  slot.isActive
                    ? 'var(--border-accent)'
                    : slot.isRecommended
                      ? 'rgba(167,139,250,0.45)'
                      : 'var(--border-hairline)'
                }`,
                background: slot.isActive
                  ? 'var(--accent-soft)'
                  : slot.isRecommended
                    ? 'var(--accent-prediction-soft)'
                    : 'var(--bg-secondary)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 13.5 }}>Counter C{slot.id}</strong>
                <span
                  className={
                    slot.isActive
                      ? 'status-ok'
                      : slot.isRecommended
                        ? 'status-pred'
                        : ''
                  }
                  style={{ fontSize: 12 }}
                >
                  {slot.stateLabel}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Load:{' '}
                <span className="mono-num">
                  {slot.isActive ? `${slot.loadPct.toFixed(0)}%` : '0%'}
                </span>{' '}
                · Rate: <span className="mono-num">{ops.serviceRatePerCounterPerMin}/min</span>
              </div>
            </div>
          ))}
        </div>

        {decision && (
          <div
            className={`notice-box ${
              decision.policyTier === 'ABSTAIN'
                ? 'err'
                : decision.policyTier === 'CAUTIOUS'
                  ? 'warn'
                  : 'ok'
            }`}
            style={{ marginTop: 14 }}
          >
            <strong>
              {decision.policyTier} · {decision.actionTitle}
            </strong>
            <div style={{ marginTop: 4 }}>{decision.explanation}</div>
          </div>
        )}
      </Panel>

      <div className="grid-2">
        <Panel title="Operational Constraints & Facility Inputs">
          <div className="grid-2" style={{ gap: 12 }}>
            <div className="field-group">
              <label className="field-label">Queue Facility Preset</label>
              <select
                className="select-control"
                value={ops.queueType}
                onChange={(e) => {
                  const preset = DEFAULT_OPERATIONAL_INPUTS[e.target.value];
                  if (preset) updateOps({ ...preset });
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
                  updateOps({ ...ops, activeCounters: Number(e.target.value) })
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
                    updateOps({ ...ops, minCounters: Number(e.target.value) })
                  }
                />
                <input
                  type="number"
                  className="input-control mono-num"
                  value={ops.maxCounters}
                  onChange={(e) =>
                    updateOps({ ...ops, maxCounters: Number(e.target.value) })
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
                  updateOps({ ...ops, availableStaff: Number(e.target.value) })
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
                  updateOps({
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
                  updateOps({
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
                  updateOps({ ...ops, hourlyStaffCost: Number(e.target.value) })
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
                  updateOps({
                    ...ops,
                    slaWaitThresholdMin: Number(e.target.value),
                  })
                }
              />
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
            <input
              type="checkbox"
              checked={ops.isWithinOperatingHours}
              onChange={(e) =>
                updateOps({ ...ops, isWithinOperatingHours: e.target.checked })
              }
            />
            <span>Within Operating Hours ({ops.operatingHoursLabel})</span>
          </label>
        </Panel>

        <Panel
          title="Before vs. After & Policy Baselines"
          subtitle="Side-by-side operational effect of adopting recommended counter staffing"
        >
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th className="num">Current (c={ops.activeCounters})</th>
                  <th className="num">Proposed (c={recCounters})</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Service Capacity (c·μ)</td>
                  <td className="num">{currentMmc.totalServiceCapacity.toFixed(2)} /min</td>
                  <td className="num">{recommendedMmc.totalServiceCapacity.toFixed(2)} /min</td>
                </tr>
                <tr>
                  <td>Expected Queue Wait (Wq)</td>
                  <td className="num">{currentMmc.stateConditionedWqMin.toFixed(1)} min</td>
                  <td className="num">{recommendedMmc.stateConditionedWqMin.toFixed(1)} min</td>
                </tr>
                <tr>
                  <td>Traffic Intensity (ρ)</td>
                  <td className="num">{(currentMmc.utilizationRho * 100).toFixed(1)}%</td>
                  <td className="num">{(recommendedMmc.utilizationRho * 100).toFixed(1)}%</td>
                </tr>
                <tr>
                  <td>Hourly Staffing Cost</td>
                  <td className="num">{ops.activeCounters * ops.hourlyStaffCost}</td>
                  <td className="num">{recCounters * ops.hourlyStaffCost}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {decision && (
            <div style={{ marginTop: 14, fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div>
                <strong>Baseline Method Comparison:</strong>
              </div>
              <div>
                Fixed Policy: <span className="mono-num">{decision.comparisonMethods.fixedCounters}</span> ·
                Rule-Based: <span className="mono-num">{decision.comparisonMethods.ruleBasedCounters}</span> ·
                Deterministic M/M/c: <span className="mono-num">{decision.comparisonMethods.deterministicQueueingCounters}</span> ·
                Uncertainty-Aware J(x): <strong className="mono-num" style={{ color: 'var(--accent)' }}>{decision.comparisonMethods.proposedUncertaintyCounters}</strong>
              </div>
            </div>
          )}
        </Panel>
      </div>

      {decision && (
        <Panel
          title="Counter Optimization Search Space — J(x) = αW(x) + βC(x) + γR(x)"
          subtitle="Minimizes expected wait, staffing cost, and upper-bound conformal SLA violation risk"
        >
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
                    className={c.counters === decision.recommendedCounters ? 'row-highlight' : ''}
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
        </Panel>
      )}

      <ConfirmDialog
        open={confirmMode === 'approve' && Boolean(decision)}
        title="Confirm Counter Allocation Change"
        message={`Update active service counters from ${ops.activeCounters} to ${decision?.recommendedCounters ?? ops.activeCounters}? This updates live queueing predictions, Digital Twin staff counters, and logs approval to the audit history.`}
        confirmLabel={`Apply ${decision?.recommendedCounters ?? ops.activeCounters} Counters`}
        onConfirm={() => {
          if (decision) {
            approveCounters(decision.recommendedCounters);
          }
          setConfirmMode(null);
        }}
        onCancel={() => setConfirmMode(null)}
      />

      <ConfirmDialog
        open={confirmMode === 'modify'}
        title="Set Custom Active Counters"
        message={`Select an active counter count within [${ops.minCounters}, ${Math.min(ops.maxCounters, ops.availableStaff)}] staffed constraints.`}
        confirmLabel="Apply Custom Allocation"
        onConfirm={() => {
          approveCounters(
            customCounters,
            `Operator manually overrode active counters to ${customCounters}.`,
            'modify'
          );
          setConfirmMode(null);
        }}
        onCancel={() => setConfirmMode(null)}
      >
        <div className="field-group" style={{ marginBottom: 0 }}>
          <label className="field-label">Target Active Counters</label>
          <input
            type="number"
            min={ops.minCounters}
            max={Math.min(ops.maxCounters, ops.availableStaff)}
            className="input-control mono-num"
            value={customCounters}
            onChange={(e) => setCustomCounters(Number(e.target.value))}
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmMode === 'reject'}
        title="Defer Allocation Recommendation"
        message="Keep current staffing unchanged and log the deferral reason to the event timeline."
        confirmLabel="Log Deferral"
        danger
        onConfirm={() => {
          rejectRecommendation(rejectReason);
          setConfirmMode(null);
        }}
        onCancel={() => setConfirmMode(null)}
      >
        <div className="field-group" style={{ marginBottom: 0 }}>
          <label className="field-label">Reason (Optional)</label>
          <input
            type="text"
            placeholder="e.g., Shift changeover in 5 minutes"
            className="input-control"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
};
