import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  DigitalTwinEngine,
  type HeatmapLayerMode,
  type TwinSelectionPayload,
} from '../../twin/DigitalTwinEngine';
import { SchematicFallback2D } from '../twin/SchematicFallback2D';
import { MetricCard, PageHeader, Panel } from '../ui/Primitives';

export const Heatmap3DView: React.FC = () => {
  const {
    ops,
    roiConfig,
    analysis,
    history,
    unifiedState,
    wsConnected,
    stateFreshnessMs,
    isStateStale,
    reportRender3dFps,
    activeTrackedEntities,
    activeCalibratedCount,
    activeArrivalRate,
  } = useWorkspace();

  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DigitalTwinEngine | null>(null);

  const [layerMode, setLayerMode] = useState<HeatmapLayerMode>('live');
  const [use2DFallback, setUse2DFallback] = useState(false);
  const [fullViewport, setFullViewport] = useState(false);
  const [selected, setSelected] = useState<TwinSelectionPayload | null>(null);

  const effectiveArrival =
    activeArrivalRate > 0 ? activeArrivalRate : (ops.historicalArrivalRatePerMin ?? 0.6);

  const densityGrid = useMemo(() => {
    const cols = 24;
    const rows = 16;
    const grid = new Array<number>(cols * rows).fill(0);

    // 1. Live mode uses real tracked entities if present, else zero
    if (layerMode === 'live') {
      for (const e of activeTrackedEntities) {
        const cx = e.nx * cols;
        const cz = e.ny * rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const d2 = (c + 0.5 - cx) ** 2 + (r + 0.5 - cz) ** 2;
            if (d2 < 9) grid[r * cols + c] += Math.exp(-d2 / 2.2);
          }
        }
      }
      const maxV = Math.max(1, ...grid);
      return grid.map((v) => Math.min(1, v / maxV));
    }

    // 2. Historical / Predicted modes map real ROI geometry weighted by persisted history or forecast ratio
    const histLoad =
      history.length > 0
        ? Math.min(
            1,
            history.reduce((s, h) => s + h.calibratedCount, 0) /
              (history.length * Math.max(6, ops.activeCounters * 4))
          )
        : 0;

    const forecastScale =
      layerMode === 'predicted'
        ? Math.min(
            1,
            (activeCalibratedCount +
              Math.max(0, effectiveArrival - ops.activeCounters * ops.serviceRatePerCounterPerMin) *
                15) /
              Math.max(8, ops.activeCounters * 5)
          )
        : histLoad;

    if (forecastScale <= 0.01 && activeTrackedEntities.length === 0) {
      return grid;
    }

    const wx1 = roiConfig.waitingArea.x * cols;
    const wx2 = (roiConfig.waitingArea.x + roiConfig.waitingArea.w) * cols;
    const wy1 = roiConfig.waitingArea.y * rows;
    const wy2 = (roiConfig.waitingArea.y + roiConfig.waitingArea.h) * rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const inWait = c >= wx1 && c <= wx2 && r >= wy1 && r <= wy2;
        if (!inWait) continue;
        // Front of queue near serviceArea tends to accumulate highest density
        const progress = (c - wx1) / Math.max(1, wx2 - wx1);
        const val = forecastScale * (0.35 + 0.65 * progress);
        grid[r * cols + c] = Math.min(1, val);
      }
    }
    return grid;
  }, [
    activeCalibratedCount,
    activeTrackedEntities,
    effectiveArrival,
    history,
    layerMode,
    ops.activeCounters,
    ops.serviceRatePerCounterPerMin,
    roiConfig.waitingArea,
  ]);

  const peakDensity = Math.max(0, ...densityGrid);
  const congestedCells = densityGrid.filter((v) => v > 0.65).length;
  const spilloverCount = activeTrackedEntities.filter(
    (e) =>
      e.role === 'waiting' &&
      (e.nx < roiConfig.waitingArea.x || e.nx > roiConfig.waitingArea.x + roiConfig.waitingArea.w)
  ).length;

  useEffect(() => {
    if (use2DFallback || !mountRef.current) return;
    let engine: DigitalTwinEngine | null = null;
    try {
      engine = new DigitalTwinEngine(mountRef.current, {
        onSelect: (p) => setSelected(p),
        onMetrics: (measuredFps) => reportRender3dFps(measuredFps),
        onContextLost: () => setUse2DFallback(true),
      });
      engine.setCameraPreset('perspective');
      engineRef.current = engine;
    } catch {
      setUse2DFallback(true);
    }
    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, [reportRender3dFps, use2DFallback]);

  useEffect(() => {
    if (!engineRef.current) return;
    engineRef.current.updateState({
      entities: activeTrackedEntities,
      roiConfig,
      activeCounters: ops.activeCounters,
      maxCounters: ops.maxCounters,
      recommendedCounters: ops.activeCounters,
      compareRecommended: false,
      utilizationRho:
        effectiveArrival / Math.max(0.1, ops.activeCounters * ops.serviceRatePerCounterPerMin),
      congestionLevel: peakDensity > 0.72 ? 'High' : peakDensity > 0.4 ? 'Moderate' : 'Nominal',
      showMarkers: true,
      showHeatmap: true,
      showTrails: layerMode === 'flow',
      showCameraFrustum: false,
      heatmapMode: layerMode,
      heatmapGrid: densityGrid,
    });
  }, [
    activeTrackedEntities,
    densityGrid,
    effectiveArrival,
    layerMode,
    ops.activeCounters,
    ops.maxCounters,
    ops.serviceRatePerCounterPerMin,
    peakDensity,
    roiConfig,
  ]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title="3D Spatial Queue Heatmap"
        subtitle="Volumetric 24×16 grid density visualization derived from real tracked queue positions, persisted historical observations, or projected congestion load."
        actions={
          <div className="segmented-bar">
            <button
              type="button"
              className={`segmented-btn ${layerMode === 'live' ? 'active' : ''}`}
              onClick={() => setLayerMode('live')}
            >
              Live Density
            </button>
            <button
              type="button"
              className={`segmented-btn ${layerMode === 'historical' ? 'active' : ''}`}
              onClick={() => setLayerMode('historical')}
            >
              Historical Density
            </button>
            <button
              type="button"
              className={`segmented-btn ${layerMode === 'predicted' ? 'active' : ''}`}
              onClick={() => setLayerMode('predicted')}
            >
              Predicted Congestion
            </button>
            <button
              type="button"
              className={`segmented-btn ${layerMode === 'flow' ? 'active' : ''}`}
              onClick={() => setLayerMode('flow')}
            >
              Movement Flow
            </button>
          </div>
        }
      />

      <div className="kpi-grid-4">
        <MetricCard
          label="Peak Cell Intensity"
          value={`${Math.round(peakDensity * 100)}%`}
          sub={`Active layer: ${layerMode}`}
          tone={peakDensity > 0.72 ? 'err' : peakDensity > 0.42 ? 'warn' : 'ok'}
        />
        <MetricCard
          label="High-Density Grid Cells"
          value={`${congestedCells}`}
          sub="Cells exceeding 65% spatial saturation"
        />
        <MetricCard
          label="ROI Spillover Count"
          value={`${spilloverCount}`}
          sub="Tracked individuals outside waiting box"
        />
        <MetricCard
          label="Spatial Queue Density"
          value={
            analysis?.queueState
              ? `${analysis.queueState.queueDensityPerSqM.toFixed(2)} /m²`
              : `${activeTrackedEntities.length} visible`
          }
          sub={`Crowding: ${analysis?.queueState?.densityEstimate.crowdingRegime ?? 'Standby'}`}
        />
      </div>

      {isStateStale && (
        <div className="notice-box err">
          <strong>STALE STATE WARNING:</strong> Spatial heatmap state is{' '}
          <span className="mono-num">{(stateFreshnessMs / 1000).toFixed(1)}s</span> behind live feed updates.
        </div>
      )}

      <div className={`twin-viewport-shell ${fullViewport ? 'full-viewport' : ''}`}>
        {use2DFallback ? (
          <SchematicFallback2D
            entities={activeTrackedEntities}
            roiConfig={roiConfig}
            activeCounters={ops.activeCounters}
            maxCounters={ops.maxCounters}
            recommendedCounters={ops.activeCounters}
            compareRecommended={false}
            onSelect={(p) => setSelected(p)}
          />
        ) : (
          <div ref={mountRef} className="twin-canvas-host" />
        )}

        <div className="twin-hud-top">
          <div className="twin-hud-badge">
            <strong>Mode: {layerMode.toUpperCase()} · SEQ #{unifiedState?.sequenceNumber ?? 0}</strong>
            <span className="mono-num" style={{ color: wsConnected ? '#34d399' : '#f4b860' }}>
              {wsConnected ? 'WS Sync' : 'HTTP'}
            </span>
            <span>
              <span style={{ color: '#36d6c4' }}>■</span> Nominal
            </span>
            <span>
              <span style={{ color: '#f4b860' }}>■</span> Elevated
            </span>
            <span>
              <span style={{ color: '#f16f78' }}>■</span> Saturated
            </span>
            <span>
              <span style={{ color: '#a78bfa' }}>■</span> Forecast
            </span>
          </div>

          <div className="twin-hud-badge">
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 28, padding: '3px 9px', fontSize: 11.5 }}
              onClick={() => setFullViewport((p) => !p)}
            >
              {fullViewport ? <Minimize2 size={13} /> : <Maximize2 size={13} />}{' '}
              {fullViewport ? 'Exit Fullscreen' : '100% Viewport'}
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 28, padding: '3px 9px', fontSize: 11.5 }}
              onClick={() => setUse2DFallback((p) => !p)}
            >
              {use2DFallback ? '3D WebGL View' : '2D Schematic'}
            </button>
          </div>
        </div>
      </div>

      {selected && (
        <Panel title={selected.title} subtitle="Spatial selection details">
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13 }}>
            {Object.entries(selected.details).map(([k, v]) => (
              <div key={k}>
                <span style={{ color: 'var(--text-muted)' }}>{k}: </span>
                <strong className="mono-num">{String(v)}</strong>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
};
