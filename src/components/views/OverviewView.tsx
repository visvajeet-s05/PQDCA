import React, { useMemo } from 'react';
import { ArrowRight, Box, Radio, ShieldAlert } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { evaluateMMc } from '../../research/queueingTheory';
import {
  HorizontalBarChart,
  TimeSeriesIntervalChart,
  type IntervalSeriesPoint,
} from '../charts/InteractiveCharts';
import { EmptyState, MetricCard, PageHeader, Panel } from '../ui/Primitives';

export const OverviewView: React.FC = () => {
  const {
    navigate,
    ops,
    analysis,
    liveSnapshot,
    liveStreamActive,
    sourceMode,
    history,
    events,
    lastInferenceMs,
    lastInferenceFps,
    unifiedState,
    wsConnected,
    stateFreshnessMs,
    isStateStale,
    activeCalibratedCount,
    activeInterval,
    activeWaitMin,
    activeReliability,
    activeVisibility,
    activePolicyTier,
    activeDecisionTitle,
    activeArrivalRate,
  } = useWorkspace();

  const hasObservation = Boolean(analysis || liveSnapshot);
  const serviceCapacity = ops.activeCounters * ops.serviceRatePerCounterPerMin;
  const effectiveArrival =
    activeArrivalRate > 0 ? activeArrivalRate : (ops.historicalArrivalRatePerMin ?? 0);

  const mmcEval = useMemo(
    () =>
      evaluateMMc({
        observedQueueCount: activeCalibratedCount,
        arrivalRate: effectiveArrival,
        serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
        counters: ops.activeCounters,
      }),
    [activeCalibratedCount, effectiveArrival, ops.activeCounters, ops.serviceRatePerCounterPerMin]
  );

  const congestionStatus = !hasObservation
    ? 'Standby'
    : !mmcEval.isSteadyStateStable || activeWaitMin > ops.slaWaitThresholdMin * 1.5
      ? 'Critical'
      : mmcEval.utilizationRho >= 0.85 || activeWaitMin > ops.slaWaitThresholdMin
        ? 'High'
        : mmcEval.utilizationRho >= 0.65
          ? 'Moderate'
          : 'Nominal';

  const trendPoints: IntervalSeriesPoint[] = useMemo(() => {
    if (analysis && analysis.frameSeries.length > 1) {
      return analysis.frameSeries.map((f) => ({
        label: `F${f.frameIdx}`,
        value: f.calibratedCount,
        low: f.intervalLow,
        high: f.intervalHigh,
        secondaryValue: f.waitingCount,
      }));
    }
    if (history.length > 0) {
      return history
        .slice(0, 14)
        .reverse()
        .map((h) => ({
          label: h.timestampIso.slice(11, 16),
          value: h.calibratedCount,
          low: h.intervalLow,
          high: h.intervalHigh,
          secondaryValue: h.waitTimeMin,
        }));
    }
    return [];
  }, [analysis, history]);

  const policyTone =
    activePolicyTier === 'ABSTAIN'
      ? 'err'
      : activePolicyTier === 'CAUTIOUS'
        ? 'warn'
        : activePolicyTier === 'PROCEED' || activePolicyTier === 'RECOMMEND'
          ? 'ok'
          : 'default';

  const counterBars = useMemo(() => {
    const utilPct = Math.min(100, mmcEval.utilizationRho * 100);
    return Array.from({ length: ops.maxCounters }, (_, idx) => {
      const isActive = idx < ops.activeCounters;
      const load = isActive ? Math.max(8, utilPct * (1 - idx * 0.04)) : 0;
      return {
        label: `Counter C${idx + 1} (${isActive ? 'Active' : 'Inactive'})`,
        value: load,
        displayValue: isActive ? `${load.toFixed(0)}% load` : 'Offline',
        highlight: isActive,
        tone: (load > 85 ? 'err' : load > 65 ? 'warn' : 'accent') as
          | 'err'
          | 'warn'
          | 'accent',
      };
    });
  }, [mmcEval.utilizationRho, ops.activeCounters, ops.maxCounters]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Executive Operations Overview"
        subtitle={`Facility: ${ops.queueType} · SLA Wait Limit <= ${ops.slaWaitThresholdMin} min · Mode: ${sourceMode} · Sync: ${wsConnected ? 'WS Live' : 'HTTP'} (Seq #${unifiedState?.sequenceNumber ?? 0}, ${(stateFreshnessMs / 1000).toFixed(1)}s ago)`}
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => navigate('digital-twin')}
            >
              <Box size={15} /> Open 3D Digital Twin
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate('live')}
            >
              <Radio size={15} /> Live Command Centre
            </button>
          </>
        }
      />

      {unifiedState?.prediction.distributionShiftDetected && (
        <div className="notice-box warn">
          <strong>Distribution Shift Notice:</strong> {unifiedState.prediction.distributionShiftDetail}
        </div>
      )}

      {/* Primary 4-Column Operational Hero Strip */}
      <div className="kpi-grid-4">
        <MetricCard
          label="Calibrated Queue Count"
          value={hasObservation ? activeCalibratedCount.toFixed(1) : '—'}
          sub={
            hasObservation
              ? `90% Conformal Interval: [${activeInterval[0]}, ${activeInterval[1]}]`
              : 'Awaiting image, video, or webcam feed'
          }
          onClickRoute="intelligence"
          onNavigate={navigate}
        />
        <MetricCard
          label="Active Service Counters"
          value={`${ops.activeCounters} / ${ops.maxCounters}`}
          sub={`Staff Pool: ${ops.availableStaff} · Capacity: ${serviceCapacity.toFixed(2)}/min`}
          onClickRoute="allocation"
          onNavigate={navigate}
        />
        <MetricCard
          label="Estimated Wait Time (M/M/c)"
          value={hasObservation ? `${activeWaitMin.toFixed(1)} min` : '—'}
          sub={`SLA Threshold: <= ${ops.slaWaitThresholdMin} min · ρ = ${mmcEval.utilizationRho.toFixed(2)}`}
          tone={
            hasObservation && activeWaitMin > ops.slaWaitThresholdMin
              ? 'warn'
              : 'default'
          }
          onClickRoute="forecast"
          onNavigate={navigate}
        />
        <MetricCard
          label="Observation Reliability"
          value={hasObservation ? `${Math.round(activeReliability * 100)}%` : '—'}
          sub={`Visibility: ${activeVisibility} · Policy: ${activePolicyTier}`}
          tone={policyTone}
          onClickRoute="uncertainty"
          onNavigate={navigate}
        />
      </div>

      {/* Secondary Operational Context Strip */}
      <div className="kpi-grid-5">
        <MetricCard
          label="Arrival Rate (λ)"
          value={`${effectiveArrival.toFixed(2)} /min`}
          sub={
            activeArrivalRate > 0
              ? 'Measured from tracked entries'
              : ops.historicalArrivalRatePerMin !== null
                ? 'Configured baseline rate'
                : 'No temporal arrival rate yet'
          }
          onClickRoute="intelligence"
          onNavigate={navigate}
        />
        <MetricCard
          label="Service Rate (c·μ)"
          value={`${serviceCapacity.toFixed(2)} /min`}
          sub={`μ = ${ops.serviceRatePerCounterPerMin}/min per counter`}
          onClickRoute="allocation"
          onNavigate={navigate}
        />
        <MetricCard
          label="Congestion Status"
          value={congestionStatus}
          sub={`Erlang-C P(wait): ${(mmcEval.delayProbabilityErlangC * 100).toFixed(0)}%`}
          tone={
            congestionStatus === 'Critical'
              ? 'err'
              : congestionStatus === 'High' || congestionStatus === 'Moderate'
                ? 'warn'
                : congestionStatus === 'Nominal'
                  ? 'ok'
                  : 'default'
          }
          onClickRoute="congestion"
          onNavigate={navigate}
        />
        <MetricCard
          label="Vision & Pipeline Latency"
          value={
            unifiedState && unifiedState.latencyMs.endToEnd > 0
              ? `${unifiedState.latencyMs.endToEnd.toFixed(0)} ms`
              : liveStreamActive
                ? `${lastInferenceFps.toFixed(1)} FPS`
                : lastInferenceMs > 0
                  ? `${lastInferenceMs.toFixed(0)} ms`
                  : 'Standby'
          }
          sub={
            unifiedState
              ? `Proc: ${unifiedState.fps.processing.toFixed(1)} FPS · 3D: ${unifiedState.fps.render3d.toFixed(0)} FPS · Drops: ${unifiedState.droppedFrames}`
              : `Source: ${sourceMode}`
          }
          onClickRoute="health"
          onNavigate={navigate}
        />
        <MetricCard
          label="Arrivals / Departures / Dwell"
          value={
            unifiedState
              ? `+${unifiedState.queueState.arrivalCount} / -${unifiedState.queueState.departureCount}`
              : activePolicyTier
          }
          sub={
            unifiedState
              ? `Growth: ${unifiedState.queueState.queueGrowth >= 0 ? '+' : ''}${unifiedState.queueState.queueGrowth} · Dwell: ${unifiedState.queueState.avgDwellTimeSec.toFixed(0)}s · ${activePolicyTier}`
              : activeDecisionTitle
          }
          tone={isStateStale ? 'warn' : policyTone}
          onClickRoute="allocation"
          onNavigate={navigate}
        />
      </div>

      {!hasObservation && history.length === 0 && (
        <EmptyState
          title="No Live Camera or Media Observation Loaded Yet"
          description="To preserve scientific honesty, Smart-PQTADA 2.0 does not fabricate live queue counts. Start a webcam stream or upload a queue image/video in the Live Command Centre, or explore deterministic Experiments A–H in the Research Laboratory."
          actionLabel="Go to Live Command Centre"
          onAction={() => navigate('live')}
        />
      )}

      {/* Main Analytics & Spatial Operational Summary */}
      <div className="grid-2">
        <Panel
          title={
            analysis && analysis.frameSeries.length > 1
              ? 'Analyzed Video Queue & Interval Trajectory'
              : 'Persisted Session Queue Trend'
          }
          subtitle={
            trendPoints.length > 0
              ? 'Hover across points to inspect calibrated queue counts and 90% conformal bounds'
              : 'Analyze a video or log observations to populate historical trends'
          }
          actions={
            <button
              type="button"
              className="btn-ghost"
              onClick={() => navigate('forecast')}
            >
              Forecast Details <ArrowRight size={14} />
            </button>
          }
        >
          <TimeSeriesIntervalChart
            points={trendPoints}
            yLabel="Queue Count"
            primaryName="Calibrated Count"
            secondaryName={
              analysis && analysis.frameSeries.length > 1
                ? 'Raw Waiting'
                : 'Wait Time (min)'
            }
          />
        </Panel>

        <Panel
          title="Counter Utilization & Capacity Envelope"
          subtitle={`Active counters (${ops.activeCounters}) vs. configured facility capacity (${ops.maxCounters})`}
          actions={
            <button
              type="button"
              className="btn-ghost"
              onClick={() => navigate('allocation')}
            >
              Optimize Allocation <ArrowRight size={14} />
            </button>
          }
        >
          <HorizontalBarChart items={counterBars} />
          <hr className="divider-line" />
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              fontSize: 12.5,
              color: 'var(--text-secondary)',
            }}
          >
            <span>
              Arrival λ:{' '}
              <strong className="mono-num" style={{ color: 'var(--text-primary)' }}>
                {effectiveArrival.toFixed(2)}/min
              </strong>
            </span>
            <span>
              Capacity c·μ:{' '}
              <strong className="mono-num" style={{ color: 'var(--accent)' }}>
                {serviceCapacity.toFixed(2)}/min
              </strong>
            </span>
            <span>
              Headroom:{' '}
              <strong
                className={`mono-num ${
                  serviceCapacity - effectiveArrival <= 0 ? 'status-err' : 'status-ok'
                }`}
              >
                {(serviceCapacity - effectiveArrival).toFixed(2)}/min
              </strong>
            </span>
          </div>
        </Panel>
      </div>

      {/* Bottom Row: Operational Events & System Diagnostics */}
      <div className="grid-2">
        <Panel
          title="Recent Operational Events"
          subtitle="Chronological stream from camera, ROI tracker, and allocation approvals"
          actions={
            <button
              type="button"
              className="btn-ghost"
              onClick={() => navigate('history')}
            >
              Full Audit Log ({history.length}) <ArrowRight size={14} />
            </button>
          }
        >
          <div className="timeline-feed">
            {events.slice(0, 6).map((ev) => (
              <div key={ev.id} className="timeline-row">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                    alignItems: 'center',
                  }}
                >
                  <strong
                    style={{
                      color:
                        ev.severity === 'critical'
                          ? 'var(--status-err)'
                          : ev.severity === 'warn'
                            ? 'var(--status-warn)'
                            : 'var(--text-primary)',
                    }}
                  >
                    {ev.title}
                  </strong>
                  <span className="mono-num" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {ev.timestampIso.slice(11, 19)}
                  </span>
                </div>
                <span style={{ color: 'var(--text-secondary)' }}>{ev.detail}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel
          title="Decision Governance & Research Integrity"
          subtitle="Uncertainty-aware abstention status and deterministic validation"
          actions={
            <button
              type="button"
              className="btn-ghost"
              onClick={() => navigate('research')}
            >
              Experiments A–H <ArrowRight size={14} />
            </button>
          }
        >
          <div
            className={`notice-box ${
              activePolicyTier === 'ABSTAIN'
                ? 'err'
                : activePolicyTier === 'CAUTIOUS'
                  ? 'warn'
                  : 'ok'
            }`}
            style={{ marginBottom: 12 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
              <ShieldAlert size={16} /> Policy Tier: {activePolicyTier}
            </div>
            <div style={{ marginTop: 4 }}>{activeDecisionTitle}</div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              fontSize: 13,
              color: 'var(--text-secondary)',
            }}
          >
            <div>
              • Vision predictions separate <code>waiting</code> queue members from{' '}
              <code>being_served</code> and <code>walking_through</code> passersby.
            </div>
            <div>
              • Static images explicitly refuse multi-horizon forecasting unless a temporal
              arrival baseline or multi-frame video sequence is supplied.
            </div>
            <div>
              • Counter adjustments never auto-execute without operator approval.
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
};
