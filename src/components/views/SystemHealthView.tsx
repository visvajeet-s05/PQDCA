import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { HISTORY_STORAGE_KEY } from '../../utils/historyStorage';
import { probeWebGLRenderer } from '../../twin/DigitalTwinEngine';
import { MetricCard, PageHeader, Panel } from '../ui/Primitives';

interface HealthProbe {
  apiOk: boolean;
  apiLatencyMs: number | null;
  apiMessage: string;
  checkedAt: string;
}

export const SystemHealthView: React.FC = () => {
  const {
    liveStreamActive,
    lastInferenceFps,
    lastInferenceMs,
    history,
    events,
    detector,
  } = useWorkspace();

  const [probe, setProbe] = useState<HealthProbe>({
    apiOk: false,
    apiLatencyMs: null,
    apiMessage: 'Not checked yet',
    checkedAt: '—',
  });
  const [probing, setProbing] = useState(false);

  const checkApiHealth = useCallback(async () => {
    setProbing(true);
    const t0 = performance.now();
    try {
      const res = await fetch('/api/health');
      const ms = performance.now() - t0;
      if (res.ok) {
        const data = (await res.json()) as { status?: string; uptimeSec?: number };
        setProbe({
          apiOk: true,
          apiLatencyMs: ms,
          apiMessage: `HTTP 200 · ${data.status ?? 'ok'}`,
          checkedAt: new Date().toISOString().slice(11, 19),
        });
      } else {
        setProbe({
          apiOk: false,
          apiLatencyMs: ms,
          apiMessage: `HTTP ${res.status}`,
          checkedAt: new Date().toISOString().slice(11, 19),
        });
      }
    } catch (err) {
      setProbe({
        apiOk: false,
        apiLatencyMs: null,
        apiMessage: err instanceof Error ? err.message : 'Network error',
        checkedAt: new Date().toISOString().slice(11, 19),
      });
    } finally {
      setProbing(false);
    }
  }, []);

  useEffect(() => {
    checkApiHealth();
  }, [checkApiHealth]);

  const gpuInfo = React.useMemo(() => probeWebGLRenderer(), []);

  const perfMem = (
    performance as unknown as {
      memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
    }
  ).memory;

  let storageBytes = 0;
  let storageAvailable = true;
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY) ?? '';
    storageBytes = raw.length * 2;
  } catch {
    storageAvailable = false;
  }

  const errorCount = events.filter((e) => e.severity === 'critical').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="System Health & Measured Runtime Diagnostics"
        subtitle="Real HTTP backend probing, WebGL renderer inspection, browser heap telemetry (when exposed), and persistence checks — no simulated system metrics."
        actions={
          <button
            type="button"
            className="btn-secondary"
            onClick={checkApiHealth}
            disabled={probing}
          >
            <RefreshCw size={14} /> {probing ? 'Probing...' : 'Ping /api/health'}
          </button>
        }
      />

      <div className="kpi-grid-4">
        <MetricCard
          label="Backend API Status"
          value={probe.apiOk ? 'Online' : 'Degraded'}
          sub={
            probe.apiLatencyMs !== null
              ? `${probe.apiMessage} · ${probe.apiLatencyMs.toFixed(1)} ms`
              : probe.apiMessage
          }
          tone={probe.apiOk ? 'ok' : 'err'}
        />
        <MetricCard
          label="WebGL Renderer"
          value={gpuInfo.isSoftware ? 'Software GL' : 'Hardware WebGL'}
          sub={gpuInfo.renderer.slice(0, 42)}
          tone={gpuInfo.isSoftware ? 'warn' : 'ok'}
        />
        <MetricCard
          label="Camera Stream"
          value={liveStreamActive ? 'Streaming' : 'Standby'}
          sub={
            lastInferenceFps > 0
              ? `${lastInferenceFps.toFixed(1)} FPS · ${lastInferenceMs.toFixed(0)} ms`
              : 'No active capture frames yet'
          }
          tone={liveStreamActive ? 'ok' : 'default'}
        />
        <MetricCard
          label="localStorage Persistence"
          value={storageAvailable ? 'Available' : 'Blocked'}
          sub={`${history.length} observations · ${(storageBytes / 1024).toFixed(1)} KB`}
          tone={storageAvailable ? 'ok' : 'err'}
        />
      </div>

      <Panel
        title="Measured Browser & Pipeline Diagnostics"
        subtitle={`Last API probe: ${probe.checkedAt}`}
      >
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Subsystem</th>
                <th>Measured Value / State</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Express + Vite Server (/api/health)</td>
                <td className={probe.apiOk ? 'status-ok' : 'status-err'}>
                  {probe.apiOk ? 'Healthy' : 'Unavailable'}
                </td>
                <td className="mono-num">{probe.apiMessage}</td>
              </tr>
              <tr>
                <td>TensorFlow.js COCO-SSD Detector</td>
                <td className={detector.getModelStatus().loaded ? 'status-ok' : ''}>
                  {detector.getModelStatus().loaded ? 'Initialized' : 'Idle (Loads on demand)'}
                </td>
                <td className="mono-num">
                  {lastInferenceMs > 0
                    ? `${lastInferenceMs.toFixed(1)} ms / ${lastInferenceFps.toFixed(1)} FPS`
                    : 'No frames processed yet'}
                </td>
              </tr>
              <tr>
                <td>WebGL / Three.js Graphics Driver</td>
                <td className={gpuInfo.isSoftware ? 'status-warn' : 'status-ok'}>
                  {gpuInfo.isSoftware ? 'Software Fallback (30 FPS Paced)' : 'Hardware Accelerated'}
                </td>
                <td className="mono-num">{gpuInfo.renderer}</td>
              </tr>
              <tr>
                <td>Browser JS Heap (performance.memory)</td>
                <td className="mono-num">
                  {perfMem
                    ? `${(perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(1)} / ${(perfMem.jsHeapSizeLimit / (1024 * 1024)).toFixed(0)} MB`
                    : 'Unavailable in Browser'}
                </td>
                <td>Only reported when exposed by Chromium runtime</td>
              </tr>
              <tr>
                <td>Critical Timeline Errors</td>
                <td className={errorCount > 0 ? 'status-err' : 'status-ok'}>
                  {errorCount} logged
                </td>
                <td>Session event buffer capacity: {events.length} / 60</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};
