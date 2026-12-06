import React, { useMemo, useState } from 'react';
import { ArrowRight, Users } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { evaluateMMc } from '../../research/queueingTheory';
import {
  HorizontalBarChart,
  TimeSeriesIntervalChart,
  type IntervalSeriesPoint,
} from '../charts/InteractiveCharts';
import { EmptyState, MetricCard, PageHeader, Panel } from '../ui/Primitives';

export const QueueIntelligenceView: React.FC = () => {
  const {
    navigate,
    ops,
    roiConfig,
    analysis,
    liveSnapshot,
    liveStreamActive,
    unifiedState,
    history,
    activeCalibratedCount,
    activeInterval,
    activeArrivalRate,
    activeTrackedEntities,
  } = useWorkspace();

  const [seriesMode, setSeriesMode] = useState<'calibrated' | 'occlusion'>('calibrated');

  const hasObservation = Boolean(analysis || liveSnapshot || (unifiedState && unifiedState.sequenceNumber > 0));
  const useLive = liveStreamActive && liveSnapshot !== null;
  const qState = analysis?.queueState ?? null;
  const backendQ = unifiedState?.queueState ?? null;

  const roleCounts = useMemo(() => {
    if (backendQ && unifiedState && unifiedState.sequenceNumber > 0) {
      return {
        waiting: backendQ.waitingCount,
        entering: backendQ.enteringCount,
        being_served: backendQ.beingServedCount,
        exiting: backendQ.exitingCount,
        walking_through: backendQ.walkingThroughCount,
        unknown: backendQ.unknownCount,
        total: backendQ.totalVisibleCount,
      };
    }
    if (useLive && activeTrackedEntities.length > 0) {
      const counts = {
        waiting: 0,
        entering: 0,
        being_served: 0,
        exiting: 0,
        walking_through: 0,
        unknown: 0,
      };
      for (const ent of activeTrackedEntities) {
        if (ent.role === 'outside') counts.walking_through += 1;
        else if (ent.role in counts) counts[ent.role as keyof typeof counts] += 1;
        else counts.unknown += 1;
      }
      return {
        ...counts,
        total: activeTrackedEntities.length,
      };
    }
    if (qState) {
      const unknown = Math.max(
        0,
        qState.totalVisibleCount -
          (qState.queueCount + qState.beingServedCount + qState.walkingThroughCount)
      );
      return {
        waiting: qState.queueCount,
        entering: 0,
        being_served: qState.beingServedCount,
        exiting: 0,
        walking_through: qState.walkingThroughCount,
        unknown,
        total: qState.totalVisibleCount,
      };
    }
    return {
      waiting: 0,
      entering: 0,
      being_served: 0,
      exiting: 0,
      walking_through: 0,
      unknown: 0,
      total: 0,
    };
  }, [activeTrackedEntities, backendQ, qState, unifiedState, useLive]);

  const effectiveArrival =
    activeArrivalRate > 0 ? activeArrivalRate : (ops.historicalArrivalRatePerMin ?? 0);
  const serviceCapacity = ops.activeCounters * ops.serviceRatePerCounterPerMin;
  const serviceCompletion =
    qState?.serviceCompletionRatePerMin ?? Math.min(serviceCapacity, effectiveArrival);

  const mmc = useMemo(
    () =>
      evaluateMMc({
        observedQueueCount: activeCalibratedCount,
        arrivalRate: effectiveArrival,
        serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
        counters: ops.activeCounters,
      }),
    [activeCalibratedCount, effectiveArrival, ops.activeCounters, ops.serviceRatePerCounterPerMin]
  );

  const densityPerSqM = qState?.queueDensityPerSqM ?? 0;
  const crowdingRegime = !hasObservation
    ? 'Standby'
    : densityPerSqM >= 1.8 || mmc.utilizationRho >= 1.0
      ? 'Dense / Saturated'
      : densityPerSqM >= 0.9 || mmc.utilizationRho >= 0.72
        ? 'Moderate Flow'
        : 'Free Flow';

  const laneBars = useMemo(() => {
    if (qState?.roiSummary?.laneCounts?.length) {
      return qState.roiSummary.laneCounts.map((cnt, idx) => ({
        label: `Queue Lane L${idx + 1}`,
        value: cnt,
        displayValue: `${cnt} waiting`,
        highlight: idx === 0,
        tone: (cnt > 8 ? 'warn' : 'accent') as 'warn' | 'accent',
      }));
    }
    if (activeTrackedEntities.length > 0) {
      const lanes = Array.from({ length: roiConfig.laneCount }, () => 0);
      for (const e of activeTrackedEntities) {
        if (e.role === 'waiting') {
          const idx = Math.max(0, Math.min(lanes.length - 1, e.laneIndex));
          lanes[idx] += 1;
        }
      }
      return lanes.map((cnt, idx) => ({
        label: `Queue Lane L${idx + 1}`,
        value: cnt,
        displayValue: `${cnt} waiting`,
        highlight: idx === 0,
        tone: 'accent' as const,
      }));
    }
    return Array.from({ length: roiConfig.laneCount }, (_, idx) => ({
      label: `Queue Lane L${idx + 1}`,
      value: 0,
      displayValue: '0 waiting',
      tone: 'secondary' as const,
    }));
  }, [activeTrackedEntities, qState, roiConfig.laneCount]);

  const trendPoints: IntervalSeriesPoint[] = useMemo(() => {
    if (analysis && analysis.frameSeries.length > 0) {
      return analysis.frameSeries.map((f) =>
        seriesMode === 'occlusion'
          ? {
              label: `F${f.frameIdx}`,
              value: Math.round(f.occlusionLevel * 100),
              secondaryValue: f.compliance,
            }
          : {
              label: `F${f.frameIdx}`,
              value: f.calibratedCount,
              low: f.intervalLow,
              high: f.intervalHigh,
              secondaryValue: f.waitingCount,
            }
      );
    }
    return history
      .slice(0, 14)
      .reverse()
      .map((h) => ({
        label: h.timestampIso.slice(11, 16),
        value: seriesMode === 'occlusion' ? Math.round((1 - h.reliabilityScore) * 100) : h.calibratedCount,
        low: seriesMode === 'occlusion' ? undefined : h.intervalLow,
        high: seriesMode === 'occlusion' ? undefined : h.intervalHigh,
        secondaryValue: seriesMode === 'occlusion' ? h.reliabilityScore * 100 : h.waitingCount,
      }));
  }, [analysis, history, seriesMode]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Queue Intelligence & Spatial Role Separation"
        subtitle="Separates true waiting customers inside the Queue ROI from being-served individuals and walking-through passersby."
        actions={
          <button
            type="button"
            className="btn-secondary"
            onClick={() => navigate('digital-twin')}
          >
            <Users size={15} /> Inspect Spatial Twin
          </button>
        }
      />

      <div className="kpi-grid-4">
        <MetricCard
          label="Waiting Queue (ROI)"
          value={hasObservation ? `${roleCounts.waiting}` : '—'}
          sub={
            hasObservation
              ? `Calibrated: ${activeCalibratedCount.toFixed(1)} [${activeInterval[0]}, ${activeInterval[1]}] · Occ: ${backendQ ? `${backendQ.occupancyPct.toFixed(0)}%` : '—'}`
              : 'No active frame'
          }
          tone="default"
        />
        <MetricCard
          label="Being Served / Entering / Exiting"
          value={hasObservation ? `${roleCounts.being_served} / ${roleCounts.entering} / ${roleCounts.exiting}` : '—'}
          sub={`Active counters: ${ops.activeCounters} / ${ops.maxCounters} · Avg Dwell: ${backendQ ? `${backendQ.avgDwellTimeSec.toFixed(0)}s` : '—'}`}
          tone="ok"
        />
        <MetricCard
          label="Arrivals / Departures"
          value={backendQ ? `+${backendQ.arrivalCount} / -${backendQ.departureCount}` : hasObservation ? `${roleCounts.walking_through}` : '—'}
          sub={`Net growth: ${backendQ ? `${backendQ.queueGrowth >= 0 ? '+' : ''}${backendQ.queueGrowth}` : '0'} · Passing/Unknown: ${roleCounts.walking_through + roleCounts.unknown}`}
        />
        <MetricCard
          label="Crowding Regime"
          value={crowdingRegime}
          sub={`Density: ${(backendQ?.queueDensityPerSqM ?? densityPerSqM).toFixed(2)} p/m² · Length: ${(backendQ?.queueLengthMeters ?? qState?.queueLengthMeters ?? 0).toFixed(1)} m`}
          tone={crowdingRegime.includes('Dense') ? 'err' : crowdingRegime.includes('Moderate') ? 'warn' : 'ok'}
        />
      </div>

      {!hasObservation && history.length === 0 && (
        <EmptyState
          title="No Queue Frame or Live Stream Available"
          description="Upload an image/video or start the live camera in the Command Centre to measure role separation, spatial density, and lane distribution."
          actionLabel="Open Live Command Centre"
          onAction={() => navigate('live')}
        />
      )}

      <div className="grid-2">
        <Panel
          title="Spatial Role Breakdown"
          subtitle="Track classification inside configured Queue Waiting ROI, Service Zone, and Corridor"
        >
          <HorizontalBarChart
            items={[
              {
                label: 'Waiting Inside Queue ROI',
                value: roleCounts.waiting,
                displayValue: `${roleCounts.waiting} people`,
                highlight: true,
                tone: 'accent',
              },
              {
                label: 'Entering Queue Threshold',
                value: roleCounts.entering,
                displayValue: `${roleCounts.entering} people`,
                tone: 'secondary',
              },
              {
                label: 'Being Served at Counters',
                value: roleCounts.being_served,
                displayValue: `${roleCounts.being_served} people`,
                tone: 'secondary',
              },
              {
                label: 'Exiting Service Area',
                value: roleCounts.exiting,
                displayValue: `${roleCounts.exiting} people`,
                tone: 'pred',
              },
              {
                label: 'Walking Through (Excluded)',
                value: roleCounts.walking_through,
                displayValue: `${roleCounts.walking_through} people`,
                tone: 'warn',
              },
              {
                label: 'Unknown / Low-Confidence State',
                value: roleCounts.unknown,
                displayValue: `${roleCounts.unknown} people`,
                tone: 'warn',
              },
            ]}
          />
          <hr className="divider-line" />
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, fontSize: 12.5, color: 'var(--text-secondary)' }}>
            <span>
              Total Visible Tracks: <strong className="mono-num" style={{ color: 'var(--text-primary)' }}>{roleCounts.total}</strong>
            </span>
            <span>
              Movement Rate: <strong className="mono-num" style={{ color: 'var(--text-primary)' }}>{(qState?.movementRatePxPerFrame ?? 0).toFixed(1)} px/frame</strong>
            </span>
            <span>
              ROI Lanes: <strong className="mono-num" style={{ color: 'var(--accent)' }}>{roiConfig.laneCount}</strong>
            </span>
          </div>
        </Panel>

        <Panel
          title="Arrival vs. Service Capacity & Lane Balance"
          subtitle="Throughput equilibrium and per-lane occupancy"
          actions={
            <button
              type="button"
              className="btn-ghost"
              onClick={() => navigate('forecast')}
            >
              Wait Forecast <ArrowRight size={14} />
            </button>
          }
        >
          <HorizontalBarChart
            items={[
              {
                label: 'Observed / Baseline Arrival Rate (λ)',
                value: effectiveArrival,
                displayValue: `${effectiveArrival.toFixed(2)} /min`,
                tone: effectiveArrival > serviceCapacity ? 'err' : 'secondary',
              },
              {
                label: `Service Capacity (c·μ, c=${ops.activeCounters})`,
                value: serviceCapacity,
                displayValue: `${serviceCapacity.toFixed(2)} /min`,
                highlight: true,
                tone: 'accent',
              },
              {
                label: 'Estimated Service Completion Rate',
                value: serviceCompletion,
                displayValue: `${serviceCompletion.toFixed(2)} /min`,
                tone: 'pred',
              },
            ]}
          />
          <hr className="divider-line" />
          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 10 }}>
            Per-Lane Waiting Occupancy ({roiConfig.laneCount} lanes)
          </div>
          <HorizontalBarChart items={laneBars} />
        </Panel>
      </div>

      <Panel
        title="Temporal Queue & Occlusion Trajectory"
        subtitle="Frame-by-frame analysis or persisted session observations"
        actions={
          <div className="segmented-bar">
            <button
              type="button"
              className={`segmented-btn ${seriesMode === 'calibrated' ? 'active' : ''}`}
              onClick={() => setSeriesMode('calibrated')}
            >
              Queue &amp; Conformal Band
            </button>
            <button
              type="button"
              className={`segmented-btn ${seriesMode === 'occlusion' ? 'active' : ''}`}
              onClick={() => setSeriesMode('occlusion')}
            >
              Occlusion / Compliance %
            </button>
          </div>
        }
      >
        <TimeSeriesIntervalChart
          points={trendPoints}
          yLabel={seriesMode === 'occlusion' ? 'Percent (%)' : 'Queue Count'}
          primaryName={seriesMode === 'occlusion' ? 'Occlusion / Risk (%)' : 'Calibrated Queue Count'}
          secondaryName={seriesMode === 'occlusion' ? 'Distancing Compliance (%)' : 'Raw Waiting ROI'}
        />
      </Panel>
    </div>
  );
};
