import React, { useMemo } from 'react';
import { AlertTriangle, Sliders } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { generateCongestionForecast } from '../../research/congestionForecaster';
import { evaluateMM1, evaluateMMc } from '../../research/queueingTheory';
import type { UncertaintyEstimate } from '../../research/uncertaintyEngine';
import {
  TimeSeriesIntervalChart,
  type IntervalSeriesPoint,
} from '../charts/InteractiveCharts';
import { MetricCard, PageHeader, Panel } from '../ui/Primitives';

export const WaitingTimeForecastView: React.FC = () => {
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
        explanation: 'Evaluated from active workspace state and operational parameters.',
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

  const mm1 = useMemo(
    () =>
      evaluateMM1({
        observedQueueCount: activeCalibratedCount,
        arrivalRate: effectiveArrival,
        serviceRate: ops.serviceRatePerCounterPerMin,
      }),
    [activeCalibratedCount, effectiveArrival, ops.serviceRatePerCounterPerMin]
  );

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

  const chartPoints: IntervalSeriesPoint[] = useMemo(() => {
    const histPts: IntervalSeriesPoint[] = history
      .slice(0, 6)
      .reverse()
      .map((h) => ({
        label: h.timestampIso.slice(11, 16),
        value: h.waitTimeMin,
        isPrediction: false,
      }));

    if (histPts.length === 0) {
      histPts.push({
        label: 'Now (t=0)',
        value: mmc.stateConditionedWqMin,
        isPrediction: false,
      });
    }

    const predPts: IntervalSeriesPoint[] = forecast.horizons.map((h) => ({
      label: `+${h.horizonMinutes}m`,
      value: h.predictedWaitMidMin,
      low: h.predictedWaitLowMin,
      high: h.predictedWaitHighMin,
      isPrediction: true,
    }));

    return [...histPts, ...predPts];
  }, [forecast.horizons, history, mmc.stateConditionedWqMin]);

  const linearBaselineWaitMin = activeCalibratedCount * (1 / Math.max(0.05, ops.serviceRatePerCounterPerMin));
  const horizon30 = forecast.horizons.find((h) => h.horizonMinutes === 30);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Waiting-Time Forecast & Conformal Intervals"
        subtitle="Multi-horizon waiting-time projection combining M/M/c state-conditioned queueing dynamics with NEX-CP 90% conformal uncertainty bands."
        actions={
          <button
            type="button"
            className="btn-secondary"
            onClick={() => navigate('allocation')}
          >
            <Sliders size={15} /> Adjust Counters
          </button>
        }
      />

      <div className="kpi-grid-4">
        <MetricCard
          label="Current M/M/c Wait (Wq)"
          value={`${mmc.stateConditionedWqMin.toFixed(1)} min`}
          sub={`SLA Limit: <= ${ops.slaWaitThresholdMin} min · c=${ops.activeCounters}`}
          tone={mmc.stateConditionedWqMin > ops.slaWaitThresholdMin ? 'warn' : 'ok'}
        />
        <MetricCard
          label="+15 min Forecast"
          value={
            forecast.horizons[1]
              ? `${forecast.horizons[1].predictedWaitMidMin.toFixed(1)} min`
              : 'Suppressed'
          }
          sub={
            forecast.horizons[1]
              ? `90% Band: [${forecast.horizons[1].predictedWaitLowMin}–${forecast.horizons[1].predictedWaitHighMin}] min`
              : 'Requires temporal history'
          }
          tone="pred"
        />
        <MetricCard
          label="+30 min Horizon"
          value={horizon30 ? `${horizon30.predictedWaitMidMin.toFixed(1)} min` : 'Suppressed'}
          sub={
            horizon30
              ? `90% Band: [${horizon30.predictedWaitLowMin}–${horizon30.predictedWaitHighMin}] min`
              : 'Requires video or arrival baseline'
          }
          tone="pred"
        />
        <MetricCard
          label="Forecast Backbone"
          value="Hybrid NEX-CP"
          sub="M/M/c + Ridge + GBDT · Nominal 90%"
        />
      </div>

      {!forecast.isTemporalContextAvailable && (
        <div className="notice-box warn" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <div>
            <strong>Temporal Guard Active:</strong> {forecast.temporalWarning} Set a historical arrival
            rate baseline in Counter Allocation or analyze a multi-frame video/live webcam stream to unlock +5/+15/+30 min trajectories.
          </div>
        </div>
      )}

      <Panel
        title="Wait-Time Trajectory & 90% Conformal Prediction Interval"
        subtitle="Historical observations (blue) vs. forward forecast horizons (violet dashed + shaded 90% uncertainty band)"
      >
        <TimeSeriesIntervalChart
          points={chartPoints}
          yLabel="Wait Time (min)"
          primaryName="Observed Wait (M/M/c)"
          thresholdValue={ops.slaWaitThresholdMin}
          thresholdLabel={`SLA <= ${ops.slaWaitThresholdMin} min`}
          height={265}
        />
      </Panel>

      <div className="grid-2">
        <Panel
          title="Baseline vs. Proposed Model Comparison"
          subtitle="Why Smart-PQTADA 2.0 replaces v1.0 fixed multiplication with M/M/c + ML + NEX-CP"
        >
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Model</th>
                  <th className="num">Est. Wait (Now)</th>
                  <th className="num">Interval Output</th>
                  <th>Accounts for Multi-Counter c</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>v1.0 Fixed Linear (Q / μ)</td>
                  <td className="num">{linearBaselineWaitMin.toFixed(1)} min</td>
                  <td className="num">Point Only</td>
                  <td className="status-err">No (c=1 implicit)</td>
                </tr>
                <tr>
                  <td>Queueing Baseline (M/M/1)</td>
                  <td className="num">{mm1.stateConditionedWqMin.toFixed(1)} min</td>
                  <td className="num">Point Only</td>
                  <td className="status-warn">No (Single Server)</td>
                </tr>
                <tr>
                  <td>Multi-Server Queueing (M/M/c)</td>
                  <td className="num">{mmc.stateConditionedWqMin.toFixed(1)} min</td>
                  <td className="num">Analytical Mean</td>
                  <td className="status-ok">Yes (c={ops.activeCounters})</td>
                </tr>
                <tr className="row-highlight">
                  <td>
                    <strong>Proposed Hybrid (M/M/c + Ridge + GBDT + NEX-CP)</strong>
                  </td>
                  <td className="num">
                    <strong>
                      {(forecast.horizons[0]?.predictedWaitMidMin ?? mmc.stateConditionedWqMin).toFixed(1)} min
                    </strong>
                  </td>
                  <td className="num">
                    <strong>
                      {forecast.horizons[0]
                        ? `[${forecast.horizons[0].predictedWaitLowMin}–${forecast.horizons[0].predictedWaitHighMin}] min`
                        : '90% Conformal'}
                    </strong>
                  </td>
                  <td className="status-ok">Yes + Occlusion Calibrated</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title="Queueing-Theory Structural Signals"
          subtitle="Analytical features supplied to the Hybrid ML residual model"
        >
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Parameter</th>
                  <th className="num">M/M/1</th>
                  <th className="num">M/M/c (c={mmc.counters})</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Service Capacity (c·μ)</td>
                  <td className="num">{mm1.totalServiceCapacity.toFixed(2)} /min</td>
                  <td className="num">{mmc.totalServiceCapacity.toFixed(2)} /min</td>
                </tr>
                <tr>
                  <td>Traffic Intensity (ρ = λ/cμ)</td>
                  <td className="num">{mm1.utilizationRho.toFixed(2)}</td>
                  <td className="num">{mmc.utilizationRho.toFixed(2)}</td>
                </tr>
                <tr>
                  <td>Erlang-C Delay P(Wait &gt; 0)</td>
                  <td className="num">{(mm1.delayProbabilityErlangC * 100).toFixed(1)}%</td>
                  <td className="num">{(mmc.delayProbabilityErlangC * 100).toFixed(1)}%</td>
                </tr>
                <tr>
                  <td>Total System Time (W = Wq + 1/μ)</td>
                  <td className="num">{mm1.totalSystemTimeWMin.toFixed(1)} min</td>
                  <td className="num">{mmc.totalSystemTimeWMin.toFixed(1)} min</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
};
