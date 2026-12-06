import React, { useMemo } from 'react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { generateCongestionForecast } from '../../research/congestionForecaster';
import type { UncertaintyEstimate } from '../../research/uncertaintyEngine';
import {
  TimeSeriesIntervalChart,
  type IntervalSeriesPoint,
} from '../charts/InteractiveCharts';
import { MetricCard, PageHeader, Panel } from '../ui/Primitives';

export const CongestionPredictionView: React.FC = () => {
  const {
    navigate,
    ops,
    analysis,
    liveSnapshot,
    liveStreamActive,
    history,
    activeCalibratedCount,
    activeInterval,
    activeReliability,
    activeVisibility,
    activeArrivalRate,
  } = useWorkspace();

  const effectiveArrival =
    activeArrivalRate > 0 ? activeArrivalRate : (ops.historicalArrivalRatePerMin ?? 0);
  const serviceCap = ops.activeCounters * ops.serviceRatePerCounterPerMin;

  const hasTemporalHistory = Boolean(
    (analysis && analysis.isVideo) ||
      liveStreamActive ||
      ops.historicalArrivalRatePerMin !== null ||
      history.length >= 2
  );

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
        explanation: 'Active queue observation state.',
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

  const forecast = useMemo(
    () =>
      generateCongestionForecast({
        uncertainty: effectiveUncertainty,
        observedArrivalRatePerMin: effectiveArrival,
        ops,
        hasTemporalHistory,
      }),
    [effectiveArrival, effectiveUncertainty, hasTemporalHistory, ops]
  );

  const arrivalPoints: IntervalSeriesPoint[] = useMemo(() => {
    const base: IntervalSeriesPoint[] = [
      {
        label: 'Now (t=0)',
        value: effectiveArrival,
        secondaryValue: serviceCap,
        isPrediction: false,
      },
    ];
    for (const h of forecast.horizons) {
      base.push({
        label: `+${h.horizonMinutes}m`,
        value: h.expectedArrivalRatePerMin,
        secondaryValue: h.expectedServiceRatePerMin,
        isPrediction: true,
      });
    }
    return base;
  }, [effectiveArrival, forecast.horizons, serviceCap]);

  const queuePoints: IntervalSeriesPoint[] = useMemo(() => {
    const base: IntervalSeriesPoint[] = [
      {
        label: 'Now (t=0)',
        value: activeCalibratedCount,
        low: activeInterval[0],
        high: activeInterval[1],
        isPrediction: false,
      },
    ];
    for (const h of forecast.horizons) {
      base.push({
        label: `+${h.horizonMinutes}m`,
        value: h.predictedQueueMid,
        low: h.predictedQueueLow,
        high: h.predictedQueueHigh,
        isPrediction: true,
      });
    }
    return base;
  }, [activeCalibratedCount, activeInterval, forecast.horizons]);

  const toneForLevel = (lvl: string): 'ok' | 'warn' | 'err' =>
    lvl === 'Critical' || lvl === 'High' ? 'err' : lvl === 'Moderate' ? 'warn' : 'ok';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Congestion Prediction & Saturation Envelope"
        subtitle="Compares projected arrival flow λ(t) against total service capacity c·μ to identify SLA breach onset before queues spill out."
        actions={
          <button
            type="button"
            className="btn-primary"
            onClick={() => navigate('allocation')}
          >
            Open Counter Allocation <ArrowRight size={15} />
          </button>
        }
      />

      <div className="kpi-grid-4">
        <MetricCard
          label="Current Congestion"
          value={forecast.currentCongestion}
          sub={`Active capacity: ${serviceCap.toFixed(2)} /min`}
          tone={toneForLevel(forecast.currentCongestion)}
        />
        <MetricCard
          label="Predicted Peak Regime"
          value={forecast.predictedPeakCongestion}
          sub={`Across +5 / +15 / +30 min horizon`}
          tone={toneForLevel(forecast.predictedPeakCongestion)}
        />
        <MetricCard
          label="Expected 10-min Growth"
          value={`${forecast.expectedGrowthPer10Min >= 0 ? '+' : ''}${forecast.expectedGrowthPer10Min.toFixed(1)}`}
          sub="People / 10 minutes net accumulation"
          tone={forecast.expectedGrowthPer10Min > 2 ? 'warn' : 'ok'}
        />
        <MetricCard
          label="Time to Critical"
          value={
            forecast.timeToCriticalMinutes !== null
              ? `${forecast.timeToCriticalMinutes} min`
              : 'Safe Margin'
          }
          sub={`SLA threshold: ${ops.slaWaitThresholdMin} min wait`}
          tone={forecast.timeToCriticalMinutes !== null ? 'err' : 'ok'}
        />
      </div>

      {!forecast.isTemporalContextAvailable && (
        <div className="notice-box warn" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <div>{forecast.temporalWarning}</div>
        </div>
      )}

      <div className="grid-2">
        <Panel
          title="Arrival Rate (λ) vs. Service Capacity Envelope (c·μ)"
          subtitle="Congestion builds rapidly whenever projected λ exceeds the dashed amber capacity threshold"
        >
          <TimeSeriesIntervalChart
            points={arrivalPoints}
            yLabel="Rate (people/min)"
            primaryName="Arrival Rate λ(t)"
            secondaryName="Service Capacity (c·μ)"
            thresholdValue={serviceCap}
            thresholdLabel={`Capacity ${serviceCap.toFixed(2)}/min`}
          />
        </Panel>

        <Panel
          title="Projected Queue Length & 90% Interval"
          subtitle="Propagated from calibrated occupancy and flow balance"
        >
          <TimeSeriesIntervalChart
            points={queuePoints}
            yLabel="Queue Length (people)"
            primaryName="Observed Queue"
          />
        </Panel>
      </div>

      <Panel
        title="Horizon Congestion Breakdown & Early-Warning Alerts"
        subtitle="Multi-horizon diagnostic table"
      >
        {forecast.earlyWarningAlerts.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            {forecast.earlyWarningAlerts.map((alert, i) => (
              <div key={i} className="notice-box warn">
                {alert}
              </div>
            ))}
          </div>
        )}

        {forecast.horizons.length > 0 && (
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
                    <td className="num">{h.expectedArrivalRatePerMin.toFixed(2)} /min</td>
                    <td className="num">{h.expectedServiceRatePerMin.toFixed(2)} /min</td>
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
        )}
      </Panel>
    </div>
  );
};
