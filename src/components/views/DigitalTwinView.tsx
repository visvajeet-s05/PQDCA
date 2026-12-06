import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Layers, Maximize2, Minimize2, RotateCcw, Tag } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { evaluateMMc } from '../../research/queueingTheory';
import type { TrackedEntitySnapshot } from '../../services/imageProcessor';
import {
  DigitalTwinEngine,
  type TwinCameraPreset,
  type TwinProjectedLabel,
  type TwinSelectionPayload,
} from '../../twin/DigitalTwinEngine';
import { SchematicFallback2D } from '../twin/SchematicFallback2D';
import { PageHeader, Panel } from '../ui/Primitives';

// Deterministic simulation sample entities (used ONLY when user switches to Controlled Simulation Preview)
function buildSimulationEntities(count: number, counters: number): TrackedEntitySnapshot[] {
  const out: TrackedEntitySnapshot[] = [];
  for (let i = 0; i < count; i++) {
    const lane = i % 2;
    const row = Math.floor(i / 2);
    out.push({
      trackId: 101 + i,
      nx: Math.max(0.12, 0.65 - row * 0.085),
      ny: lane === 0 ? 0.38 : 0.62,
      vx: 1.8,
      vy: (lane === 0 ? -0.2 : 0.2),
      role: 'waiting',
      laneIndex: lane,
      score: i % 5 === 4 ? 0.34 : 0.86,
      recoveredLowConf: i % 5 === 4,
    });
  }
  for (let c = 0; c < Math.min(counters, 3); c++) {
    out.push({
      trackId: 201 + c,
      nx: 0.78,
      ny: 0.28 + c * 0.22,
      vx: 0.2,
      vy: 0,
      role: 'being_served',
      laneIndex: 0,
      score: 0.91,
      recoveredLowConf: false,
    });
  }
  return out;
}

export const DigitalTwinView: React.FC = () => {
  const {
    navigate,
    ops,
    roiConfig,
    analysis,
    liveSnapshot,
    liveStreamActive,
    lastSyncIso,
    unifiedState,
    wsConnected,
    stateFreshnessMs,
    isStateStale,
    cameras,
    activeCameraId,
    selectCamera,
    reportRender3dFps,
    activeTrackedEntities,
    activeCalibratedCount,
    activeInterval,
    activeArrivalRate,
    activePolicyTier,
  } = useWorkspace();

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DigitalTwinEngine | null>(null);

  const [use2DFallback, setUse2DFallback] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [fps, setFps] = useState(0);
  const [isSoftwareGl, setIsSoftwareGl] = useState(false);

  const [sourceFeed, setSourceFeed] = useState<'observed' | 'simulation'>('observed');
  const [simQueueSize, setSimQueueSize] = useState(10);

  const [showMarkers, setShowMarkers] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showTrails, setShowTrails] = useState(true);
  const [showCameraFrustum, setShowCameraFrustum] = useState(true);
  const [showLabels, setShowLabels] = useState(false);
  const [projectedLabels, setProjectedLabels] = useState<TwinProjectedLabel[]>([]);
  const [compareRecommended, setCompareRecommended] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [fullViewport, setFullViewport] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<TwinSelectionPayload | null>(null);

  const effectiveArrival =
    activeArrivalRate > 0 ? activeArrivalRate : (ops.historicalArrivalRatePerMin ?? 0);

  const mmc = useMemo(
    () =>
      evaluateMMc({
        observedQueueCount:
          sourceFeed === 'simulation' ? simQueueSize : activeCalibratedCount,
        arrivalRate: effectiveArrival,
        serviceRatePerCounter: ops.serviceRatePerCounterPerMin,
        counters: ops.activeCounters,
      }),
    [
      activeCalibratedCount,
      effectiveArrival,
      ops.activeCounters,
      ops.serviceRatePerCounterPerMin,
      simQueueSize,
      sourceFeed,
    ]
  );

  const recommendedCounters =
    analysis?.decision?.recommendedCounters ??
    liveSnapshot?.recommendedCounters ??
    Math.min(ops.maxCounters, ops.activeCounters + 1);

  const renderedEntities = useMemo(() => {
    if (sourceFeed === 'simulation') {
      return buildSimulationEntities(simQueueSize, ops.activeCounters);
    }
    return activeTrackedEntities;
  }, [activeTrackedEntities, ops.activeCounters, simQueueSize, sourceFeed]);

  const congestionLabel = !mmc.isSteadyStateStable
    ? 'Critical'
    : mmc.utilizationRho >= 0.85
      ? 'High'
      : mmc.utilizationRho >= 0.65
        ? 'Moderate'
        : 'Nominal';

  useEffect(() => {
    if (use2DFallback || !canvasMountRef.current) return;

    let engine: DigitalTwinEngine | null = null;
    try {
      engine = new DigitalTwinEngine(canvasMountRef.current, {
        onSelect: (payload) => setSelectedTarget(payload),
        onMetrics: (measuredFps, swGl) => {
          setFps(measuredFps);
          setIsSoftwareGl(swGl);
          reportRender3dFps(measuredFps);
        },
        onContextLost: (lost) => setContextLost(lost),
        onLabels: (labels) => setProjectedLabels(labels),
      });
      engine.setShowLabels(showLabels);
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
    engineRef.current?.setShowLabels(showLabels);
    if (!showLabels) setProjectedLabels([]);
  }, [showLabels]);

  useEffect(() => {
    if (!engineRef.current) return;
    engineRef.current.updateState({
      entities: renderedEntities,
      roiConfig,
      activeCounters: ops.activeCounters,
      maxCounters: ops.maxCounters,
      recommendedCounters,
      compareRecommended,
      utilizationRho: mmc.utilizationRho,
      congestionLevel: congestionLabel,
      showMarkers,
      showHeatmap,
      showTrails,
      showCameraFrustum,
      heatmapMode: 'live',
    });
  }, [
    compareRecommended,
    congestionLabel,
    mmc.utilizationRho,
    ops.activeCounters,
    ops.maxCounters,
    recommendedCounters,
    renderedEntities,
    roiConfig,
    showCameraFrustum,
    showHeatmap,
    showMarkers,
    showTrails,
  ]);

  const handlePreset = (preset: TwinCameraPreset) => {
    engineRef.current?.setCameraPreset(preset);
  };

  const seqNumber = unifiedState?.sequenceNumber ?? 0;
  const syncStamp = (unifiedState?.timestampIso ?? lastSyncIso)?.slice(11, 19) ?? 'standby';
  const syncLabel =
    sourceFeed === 'simulation'
      ? 'CONTROLLED SIMULATION PREVIEW'
      : liveStreamActive
        ? `LIVE STREAM SYNC · SEQ #${seqNumber} (${syncStamp})`
        : analysis || seqNumber > 0
          ? `BACKEND STATE SYNC · SEQ #${seqNumber} (${syncStamp})`
          : `STANDBY · SEQ #${seqNumber}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <PageHeader
        title="3D Service Environment Digital Twin"
        subtitle="Interactive architectural hall model synchronized via WebSocket to backend Queue ROI zones, 6-role ByteTrack coordinates, and counter states."
        actions={
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {cameras.length > 0 && (
              <select
                className="select-input"
                aria-label="Select camera driving 3D digital twin"
                value={activeCameraId}
                onChange={(e) => selectCamera(e.target.value)}
                style={{ minHeight: 34, fontSize: 12.5 }}
              >
                {cameras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.sourceType})
                  </option>
                ))}
              </select>
            )}
            <div className="segmented-bar">
              <button
                type="button"
                className={`segmented-btn ${sourceFeed === 'observed' ? 'active' : ''}`}
                onClick={() => setSourceFeed('observed')}
              >
                Real Tracked State ({activeTrackedEntities.length})
              </button>
              <button
                type="button"
                className={`segmented-btn ${sourceFeed === 'simulation' ? 'active' : ''}`}
                onClick={() => setSourceFeed('simulation')}
              >
                Simulation Preview
              </button>
            </div>
          </div>
        }
      />

      {isStateStale && (
        <div className="notice-box err">
          <strong>STALE STATE WARNING:</strong> Authoritative backend state has not updated for{' '}
          <span className="mono-num">{(stateFreshnessMs / 1000).toFixed(1)}s</span> (threshold 5.0s).
          Check WebSocket connectivity or restart stream ingestion.
        </div>
      )}

      {sourceFeed === 'simulation' && (
        <div
          className="notice-box warn"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span>
            <strong>Explicitly Labeled Simulation Preview:</strong> Displaying deterministic
            synthetic queue layout ({simQueueSize} waiting) so you can inspect 3D lanes and
            counters without an active camera.
          </span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <span>Simulated Queue:</span>
            <input
              type="range"
              min={2}
              max={20}
              value={simQueueSize}
              onChange={(e) => setSimQueueSize(Number(e.target.value))}
            />
            <span className="mono-num">{simQueueSize}</span>
          </label>
        </div>
      )}

      {sourceFeed === 'observed' && activeTrackedEntities.length === 0 && (
        <div
          className="notice-box"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <span>
            No tracked people loaded from webcam or uploaded media yet (0 entities shown
            honestly). Upload media in Live Command Centre or switch to Simulation Preview.
          </span>
          <button
            type="button"
            className="btn-primary"
            style={{ minHeight: 34, padding: '5px 12px' }}
            onClick={() => navigate('live')}
          >
            Open Live Command Centre
          </button>
        </div>
      )}

      {/* Main Unobstructed 3D Viewport + Collapsible Bottom Dock */}
      <div className={`twin-viewport-shell ${fullViewport ? 'full-viewport' : ''}`}>
        {use2DFallback || contextLost ? (
          <SchematicFallback2D
            entities={renderedEntities}
            roiConfig={roiConfig}
            activeCounters={ops.activeCounters}
            maxCounters={ops.maxCounters}
            recommendedCounters={recommendedCounters}
            compareRecommended={compareRecommended}
            showLabels={showLabels}
            onSelect={(p) => setSelectedTarget(p)}
          />
        ) : (
          <div style={{ position: 'relative', width: '100%', height: '100%' }}>
            <div ref={canvasMountRef} className="twin-canvas-host" />
            {showLabels && projectedLabels.length > 0 && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'none',
                  overflow: 'hidden',
                }}
              >
                {projectedLabels.map((lbl) => (
                  <div
                    key={lbl.trackId}
                    className="mono-num"
                    style={{
                      position: 'absolute',
                      left: lbl.x,
                      top: lbl.y,
                      transform: 'translate(-50%, -100%)',
                      padding: '1px 5px',
                      borderRadius: 4,
                      background: 'rgba(8, 13, 22, 0.85)',
                      border: `1px solid ${lbl.color}`,
                      color: '#f1f5f9',
                      fontSize: 10,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    #{lbl.trackId} · {lbl.role.replace('_', ' ')}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Top-Left Minimal Synchronization & Telemetry Readout */}
        <div className="twin-hud-top">
          <div className="twin-hud-badge">
            <strong style={{ color: sourceFeed === 'simulation' ? '#f4b860' : isStateStale ? '#f16f78' : '#36d6c4' }}>
              {syncLabel}
            </strong>
            <span className="mono-num">
              Tracked: {renderedEntities.length} · Counters: {ops.activeCounters}/{ops.maxCounters}
            </span>
            <span className="mono-num" style={{ color: wsConnected ? '#34d399' : '#f4b860' }}>
              {wsConnected ? 'WS Connected' : 'HTTP Fallback'}
            </span>
            {!use2DFallback && (
              <span className="mono-num" style={{ color: 'var(--text-secondary)' }}>
                {fps > 0 ? `${fps} FPS` : 'WebGL'} {isSoftwareGl ? '(Software GL)' : ''}
              </span>
            )}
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
              <Layers size={13} /> {use2DFallback ? 'Switch to 3D WebGL' : '2D Schematic Mode'}
            </button>
          </div>
        </div>

        {/* Collapsible Unified Bottom Control Dock */}
        <div className="twin-bottom-dock">
          <button
            type="button"
            className="twin-dock-toggle"
            onClick={() => setDockCollapsed((p) => !p)}
          >
            {dockCollapsed ? '▴ Show 3D Controls' : '▾ Hide 3D Controls'}
          </button>

          {!dockCollapsed && (
            <div className="twin-dock-bar">
              {!use2DFallback && (
                <div className="segmented-bar">
                  <button
                    type="button"
                    className="segmented-btn"
                    onClick={() => handlePreset('perspective')}
                  >
                    Perspective
                  </button>
                  <button
                    type="button"
                    className="segmented-btn"
                    onClick={() => handlePreset('top')}
                  >
                    Top View
                  </button>
                  <button
                    type="button"
                    className="segmented-btn"
                    onClick={() => handlePreset('front')}
                  >
                    Front View
                  </button>
                  <button
                    type="button"
                    className="segmented-btn"
                    onClick={() => handlePreset('camera_pov')}
                  >
                    CCTV POV
                  </button>
                  <button
                    type="button"
                    className="segmented-btn"
                    onClick={() => handlePreset('perspective')}
                    title="Reset Camera"
                  >
                    <RotateCcw size={13} />
                  </button>
                </div>
              )}

              <div className="segmented-bar">
                <button
                  type="button"
                  className={`segmented-btn ${showMarkers ? 'active' : ''}`}
                  onClick={() => setShowMarkers((p) => !p)}
                >
                  {showMarkers ? <Eye size={12} /> : <EyeOff size={12} />} Markers
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${showHeatmap ? 'active' : ''}`}
                  onClick={() => setShowHeatmap((p) => !p)}
                >
                  Heatmap
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${showTrails ? 'active' : ''}`}
                  onClick={() => setShowTrails((p) => !p)}
                >
                  Trails
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${showCameraFrustum ? 'active' : ''}`}
                  onClick={() => setShowCameraFrustum((p) => !p)}
                >
                  Camera Cone
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${showLabels ? 'active' : ''}`}
                  onClick={() => setShowLabels((p) => !p)}
                >
                  <Tag size={12} /> Labels
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${compareRecommended ? 'active' : ''}`}
                  onClick={() => setCompareRecommended((p) => !p)}
                >
                  Compare Proposed ({recommendedCounters})
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Below-Viewport Inspector & Operational Legend */}
      <div className="grid-2">
        <Panel
          title={selectedTarget ? selectedTarget.title : '3D Object Inspector'}
          subtitle={
            selectedTarget
              ? `Selected ${selectedTarget.kind.replace('_', ' ')}`
              : 'Click any counter, waiting zone, or tracked person inside the 3D scene'
          }
        >
          {selectedTarget ? (
            <div className="data-table-wrap">
              <table className="data-table">
                <tbody>
                  {Object.entries(selectedTarget.details).map(([k, v]) => (
                    <tr key={k}>
                      <td>{k}</td>
                      <td className="num">{String(v)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="notice-box">
              No entity selected. Orbit with left-drag, zoom with scroll, pan with right-drag,
              or click an active/inactive counter desk to inspect utilization and state.
            </div>
          )}
        </Panel>

        <Panel
          title="Digital Twin Legend & Queue State Summary"
          subtitle={`Policy: ${activePolicyTier} · Conformal 90% Interval: [${activeInterval[0]}, ${activeInterval[1]}]`}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 10,
              fontSize: 12.5,
              color: 'var(--text-secondary)',
            }}
          >
            <div>
              <span style={{ color: '#36d6c4' }}>●</span> Waiting / Active Counter
            </div>
            <div>
              <span style={{ color: '#38bdf8' }}>●</span> Entering Queue
            </div>
            <div>
              <span style={{ color: '#4ca6ff' }}>●</span> Being Served / Staff Agent
            </div>
            <div>
              <span style={{ color: '#a78bfa' }}>●</span> Exiting / Proposed Counter
            </div>
            <div>
              <span style={{ color: '#64748b' }}>●</span> Walking Through / Outside
            </div>
            <div>
              <span style={{ color: '#f4b860' }}>●</span> Unknown / Recovered Track
            </div>
          </div>
          <hr className="divider-line" />
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 12.5 }}>
            <span>
              Congestion: <strong>{congestionLabel}</strong>
            </span>
            <span className="mono-num">ρ = {(mmc.utilizationRho * 100).toFixed(1)}%</span>
            <span className="mono-num">M/M/c Wq = {mmc.stateConditionedWqMin.toFixed(1)} min</span>
          </div>
        </Panel>
      </div>
    </div>
  );
};
