import React, { useMemo, useRef, useState } from 'react';
import { Box, CheckCircle2, Play, Radio, RotateCcw, Upload, Wifi } from 'lucide-react';
import { QUEUE_TYPES } from '../../config/constants';
import { useWorkspace, type CameraProbeResponse } from '../../context/WorkspaceContext';
import { LiveCameraPanel } from '../LiveCameraPanel';
import { MarkdownView } from '../MarkdownView';
import { PageHeader, Panel } from '../ui/Primitives';

export const LiveCommandCentreView: React.FC = () => {
  const {
    navigate,
    inputMode,
    setInputMode,
    cameras,
    activeCameraId,
    selectCamera,
    registerCamera,
    probeCamera,
    unifiedState,
    wsConnected,
    selectedFile,
    setSelectedFile,
    queueType,
    setQueueTypePreset,
    ops,
    roiConfig,
    setRoiConfig,
    resetRoi,
    showAnalytics,
    setShowAnalytics,
    isAnalyzing,
    progressText,
    statusError,
    setStatusError,
    analysis,
    liveSnapshot,
    events,
    pushEvent,
    detector,
    analyzeSelectedFile,
    ingestLiveFrame,
    handleLiveResult,
    captureLiveSnapshot,
    setLiveStreamActive,
    approveCounters,
    activeCalibratedCount,
    activeInterval,
    activeWaitMin,
    activeReliability,
    activeVisibility,
    lastInferenceMs,
    lastInferenceFps,
  } = useWorkspace();

  const [isDragging, setIsDragging] = useState(false);
  const [roiOpen, setRoiOpen] = useState(false);
  const [visualTab, setVisualTab] = useState<'output' | 'heatmap'>('output');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Network / RTSP configuration state
  const [rtspName, setRtspName] = useState('Lobby RTSP Camera');
  const [rtspUrl, setRtspUrl] = useState('rtsp://operator:pass@192.168.1.50:554/stream1');
  const [probeResult, setProbeResult] = useState<CameraProbeResponse | null>(null);
  const [probing, setProbing] = useState(false);

  const workspaceCameras = useMemo(
    () => cameras.filter((c) => c.sourceType === 'WORKSPACE_VIDEO'),
    [cameras]
  );

  const activeWorkspaceCam = useMemo(
    () =>
      workspaceCameras.find((c) => c.id === activeCameraId) ??
      workspaceCameras[0] ??
      null,
    [activeCameraId, workspaceCameras]
  );

  const networkCameras = useMemo(
    () => cameras.filter((c) => c.sourceType === 'RTSP_NETWORK'),
    [cameras]
  );

  const handleFileChange = (files: FileList | null) => {
    if (files && files.length > 0) {
      setSelectedFile(files[0]);
      setStatusError(null);
    }
  };

  const handleProbeAndSaveRtsp = async (e: React.FormEvent) => {
    e.preventDefault();
    setProbing(true);
    setProbeResult(null);
    try {
      const probe = await probeCamera(rtspUrl);
      setProbeResult(probe);
      await registerCamera({
        name: rtspName,
        sourceType: 'RTSP_NETWORK',
        rawUrl: rtspUrl,
        resolution: '1280x720',
      });
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Network camera probe failed.');
    } finally {
      setProbing(false);
    }
  };

  const qMetrics = unifiedState?.queueState;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Live Vision Command Centre"
        subtitle="Multi-source video ingestion (Workspace MP4 feeds, Webcam, Local Upload, RTSP config) synchronized via /ws/state to Backend Queue Engine & 3D Digital Twin."
        actions={
          <>
            <div className="segmented-bar">
              <button
                type="button"
                className={`segmented-btn ${inputMode === 'workspace' ? 'active' : ''}`}
                onClick={() => setInputMode('workspace')}
              >
                Workspace Streams
              </button>
              <button
                type="button"
                className={`segmented-btn ${inputMode === 'webcam' ? 'active' : ''}`}
                onClick={() => setInputMode('webcam')}
              >
                Live Webcam
              </button>
              <button
                type="button"
                className={`segmented-btn ${inputMode === 'upload' ? 'active' : ''}`}
                onClick={() => setInputMode('upload')}
              >
                Local File Upload
              </button>
              <button
                type="button"
                className={`segmented-btn ${inputMode === 'rtsp' ? 'active' : ''}`}
                onClick={() => setInputMode('rtsp')}
              >
                Network / RTSP
              </button>
            </div>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => navigate('digital-twin')}
            >
              <Box size={15} /> Inspect in 3D Twin
            </button>
          </>
        }
      />

      <div className="split-sidebar-stage">
        {/* Left Configuration & ROI Rail */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Panel
            title="Source & Queue ROI Controls"
            subtitle={
              wsConnected
                ? `WS /ws/state Connected · Seq #${unifiedState?.sequenceNumber ?? 0}`
                : 'WS Reconnecting (REST fallback active)'
            }
          >
            {inputMode === 'workspace' && (
              <div className="field-group">
                <label htmlFor="workspace-cam-select" className="field-label">
                  Active Workspace Video Camera
                </label>
                <select
                  id="workspace-cam-select"
                  className="select-control"
                  value={activeWorkspaceCam?.id ?? ''}
                  onChange={(e) => {
                    void selectCamera(e.target.value);
                  }}
                >
                  {workspaceCameras.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.resolution})
                    </option>
                  ))}
                </select>
                <div className="field-hint">
                  Streams real workspace MP4 video frames through COCO-SSD + ByteTrack + backend SQLite persistence.
                </div>
              </div>
            )}

            {inputMode === 'upload' && (
              <div className="field-group">
                <label className="field-label">Upload Queue Image or Video</label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleFileChange(e.target.files)}
                />
                {!selectedFile ? (
                  <div
                    className={`dropzone ${isDragging ? 'dragging' : ''}`}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      handleFileChange(e.dataTransfer.files);
                    }}
                  >
                    <Upload size={18} style={{ marginBottom: 6 }} />
                    <div>Drop JPG/PNG/MP4/MOV here or click to browse</div>
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 10px',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 'var(--radius-control)',
                      background: 'var(--bg-input)',
                    }}
                  >
                    <span className="truncate-line" style={{ fontSize: 12.5 }}>
                      {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
                    </span>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ minHeight: 28, padding: '4px 10px', fontSize: 12 }}
                      onClick={() => {
                        setSelectedFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
            )}

            {inputMode === 'rtsp' && (
              <form onSubmit={handleProbeAndSaveRtsp} style={{ marginBottom: 14 }}>
                <div className="field-group">
                  <label className="field-label">Camera Name</label>
                  <input
                    type="text"
                    className="input-control"
                    value={rtspName}
                    onChange={(e) => setRtspName(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Stream URL (Credentials Masked in DB)</label>
                  <input
                    type="text"
                    className="input-control mono-num"
                    value={rtspUrl}
                    onChange={(e) => setRtspUrl(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ width: '100%' }}
                  disabled={probing}
                >
                  <Wifi size={14} /> {probing ? 'Probing Endpoint...' : 'Probe & Register Camera'}
                </button>
                {probeResult && (
                  <div
                    className={`notice-box ${probeResult.status === 'ready' ? 'ok' : 'warn'}`}
                    style={{ marginTop: 10, fontSize: 12.5 }}
                  >
                    <div>
                      <strong>{probeResult.status.toUpperCase()}</strong> ·{' '}
                      <span className="mono-num">{probeResult.maskedUrl}</span>
                    </div>
                    <div style={{ marginTop: 4 }}>{probeResult.message}</div>
                  </div>
                )}
              </form>
            )}

            <div className="field-group">
              <label htmlFor="live-facility-select" className="field-label">
                Service Environment Preset
              </label>
              <select
                id="live-facility-select"
                className="select-control"
                value={queueType}
                onChange={(e) => setQueueTypePreset(e.target.value)}
              >
                {QUEUE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                <input
                  type="checkbox"
                  checked={showAnalytics}
                  onChange={(e) => setShowAnalytics(e.target.checked)}
                />
                <span>Generate Density Heatmap &amp; Analytics Snapshot</span>
              </label>
            </div>

            {/* Collapsible Queue ROI Bounds */}
            <div
              style={{
                border: '1px solid var(--border-hairline)',
                borderRadius: 'var(--radius-control)',
                padding: 10,
                marginBottom: 14,
                background: 'var(--bg-secondary)',
              }}
            >
              <button
                type="button"
                onClick={() => setRoiOpen((p) => !p)}
                style={{
                  width: '100%',
                  background: 'none',
                  border: 'none',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontWeight: 600,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  color: 'var(--text-primary)',
                  padding: 0,
                }}
              >
                <span>Queue ROI &amp; Multi-Lane Settings</span>
                <span>{roiOpen ? '▾' : '▸'}</span>
              </button>

              {roiOpen && (
                <div
                  style={{
                    marginTop: 10,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                    <input
                      type="checkbox"
                      checked={roiConfig.enabled}
                      onChange={(e) =>
                        setRoiConfig({ ...roiConfig, enabled: e.target.checked })
                      }
                    />
                    <span>Separate Waiting ROI vs. Passersby</span>
                  </label>
                  <div className="grid-2" style={{ gap: 8 }}>
                    <div>
                      <div className="field-hint">Wait X (0–1)</div>
                      <input
                        type="number"
                        step="0.02"
                        min="0"
                        max="0.95"
                        className="input-control mono-num"
                        value={roiConfig.waitingArea.x}
                        onChange={(e) =>
                          setRoiConfig({
                            ...roiConfig,
                            waitingArea: {
                              ...roiConfig.waitingArea,
                              x: Math.min(0.95, Math.max(0, Number(e.target.value) || 0)),
                            },
                          })
                        }
                      />
                    </div>
                    <div>
                      <div className="field-hint">Wait Y (0–1)</div>
                      <input
                        type="number"
                        step="0.02"
                        min="0"
                        max="0.95"
                        className="input-control mono-num"
                        value={roiConfig.waitingArea.y}
                        onChange={(e) =>
                          setRoiConfig({
                            ...roiConfig,
                            waitingArea: {
                              ...roiConfig.waitingArea,
                              y: Math.min(0.95, Math.max(0, Number(e.target.value) || 0)),
                            },
                          })
                        }
                      />
                    </div>
                    <div>
                      <div className="field-hint">Wait W (0–1)</div>
                      <input
                        type="number"
                        step="0.02"
                        min="0.05"
                        max="1"
                        className="input-control mono-num"
                        value={roiConfig.waitingArea.w}
                        onChange={(e) =>
                          setRoiConfig({
                            ...roiConfig,
                            waitingArea: {
                              ...roiConfig.waitingArea,
                              w: Math.min(1, Math.max(0.05, Number(e.target.value) || 0.1)),
                            },
                          })
                        }
                      />
                    </div>
                    <div>
                      <div className="field-hint">Wait H (0–1)</div>
                      <input
                        type="number"
                        step="0.02"
                        min="0.05"
                        max="1"
                        className="input-control mono-num"
                        value={roiConfig.waitingArea.h}
                        onChange={(e) =>
                          setRoiConfig({
                            ...roiConfig,
                            waitingArea: {
                              ...roiConfig.waitingArea,
                              h: Math.min(1, Math.max(0.05, Number(e.target.value) || 0.1)),
                            },
                          })
                        }
                      />
                    </div>
                    <div>
                      <div className="field-hint">Service X (0–1)</div>
                      <input
                        type="number"
                        step="0.02"
                        min="0"
                        max="0.95"
                        className="input-control mono-num"
                        value={roiConfig.serviceArea.x}
                        onChange={(e) =>
                          setRoiConfig({
                            ...roiConfig,
                            serviceArea: {
                              ...roiConfig.serviceArea,
                              x: Math.min(0.95, Math.max(0, Number(e.target.value) || 0)),
                            },
                          })
                        }
                      />
                    </div>
                    <div>
                      <div className="field-hint">Service W (0–1)</div>
                      <input
                        type="number"
                        step="0.02"
                        min="0.05"
                        max="1"
                        className="input-control mono-num"
                        value={roiConfig.serviceArea.w}
                        onChange={(e) =>
                          setRoiConfig({
                            ...roiConfig,
                            serviceArea: {
                              ...roiConfig.serviceArea,
                              w: Math.min(1, Math.max(0.05, Number(e.target.value) || 0.1)),
                            },
                          })
                        }
                      />
                    </div>
                    <div>
                      <div className="field-hint">Queue Lanes</div>
                      <input
                        type="number"
                        min="1"
                        max="6"
                        className="input-control mono-num"
                        value={roiConfig.laneCount}
                        onChange={(e) =>
                          setRoiConfig({
                            ...roiConfig,
                            laneCount: Math.max(1, Math.min(6, Number(e.target.value) || 1)),
                          })
                        }
                      />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ width: '100%', minHeight: 38, fontSize: 12 }}
                        onClick={resetRoi}
                      >
                        <RotateCcw size={13} /> Reset ROI
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {inputMode === 'upload' && (
              <button
                type="button"
                className="btn-primary"
                style={{ width: '100%' }}
                onClick={analyzeSelectedFile}
                disabled={isAnalyzing}
              >
                <Play size={14} />
                {isAnalyzing ? 'Running Vision Pipeline...' : 'Analyze Queue'}
              </button>
            )}

            {progressText && (
              <div className="notice-box" style={{ marginTop: 10 }}>
                {progressText}
              </div>
            )}
            {statusError && (
              <div className="notice-box err" style={{ marginTop: 10 }}>
                {statusError}
              </div>
            )}
          </Panel>

          {/* Role Color Key & Real-Time Event Timeline */}
          <Panel
            title="Real-Time Event Timeline"
            subtitle="Authoritative queue transitions, distribution shifts, and policy alerts"
          >
            <div
              style={{
                display: 'flex',
                gap: 10,
                flexWrap: 'wrap',
                fontSize: 11.5,
                color: 'var(--text-secondary)',
                marginBottom: 10,
              }}
            >
              <span>
                <span style={{ color: '#36d6c4' }}>■</span> Waiting
              </span>
              <span>
                <span style={{ color: '#38bdf8' }}>■</span> Entering
              </span>
              <span>
                <span style={{ color: '#4ca6ff' }}>■</span> Served
              </span>
              <span>
                <span style={{ color: '#a78bfa' }}>■</span> Exiting
              </span>
              <span>
                <span style={{ color: '#f4b860' }}>■</span> Unknown/Low-Conf
              </span>
              <span>
                <span style={{ color: '#7e8fa4' }}>■</span> Passing
              </span>
            </div>

            <div className="timeline-feed">
              {events.slice(0, 14).map((ev) => (
                <div key={ev.id} className="timeline-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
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
                    <span className="mono-num" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {ev.timestampIso.slice(11, 19)}
                    </span>
                  </div>
                  <span style={{ color: 'var(--text-secondary)' }}>{ev.detail}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        {/* Right Primary Video / Image Stage & Telemetry */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Compact Live Metrics Bar */}
          <div className="kpi-grid-4">
            <div className="kpi-card">
              <div className="kpi-label">Waiting (Calibrated)</div>
              <div className="kpi-value">
                {(unifiedState && unifiedState.sequenceNumber > 0) || analysis || liveSnapshot
                  ? activeCalibratedCount.toFixed(1)
                  : '—'}
              </div>
              <div className="kpi-sub mono-num">
                {(unifiedState && unifiedState.sequenceNumber > 0) || analysis || liveSnapshot
                  ? `[${activeInterval[0]}, ${activeInterval[1]}] · Seq #${unifiedState?.sequenceNumber ?? 0}`
                  : 'No active frame'}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Served / Visible</div>
              <div className="kpi-value">
                {qMetrics && unifiedState && unifiedState.sequenceNumber > 0
                  ? `${qMetrics.beingServedCount} / ${qMetrics.totalVisibleCount}`
                  : liveSnapshot
                    ? `${liveSnapshot.beingServedCount ?? 0} / ${liveSnapshot.rawVisible}`
                    : analysis?.queueState
                      ? `${analysis.queueState.beingServedCount} / ${analysis.queueState.totalVisibleCount}`
                      : '—'}
              </div>
              <div className="kpi-sub">
                {qMetrics
                  ? `Ent:${qMetrics.enteringCount} Ext:${qMetrics.exitingCount} Dwell:${qMetrics.avgDwellTimeSec}s`
                  : '6-role ROI separation'}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">M/M/c Wait</div>
              <div className="kpi-value">
                {(unifiedState && unifiedState.sequenceNumber > 0) || analysis || liveSnapshot
                  ? `${activeWaitMin.toFixed(1)} min`
                  : '—'}
              </div>
              <div className="kpi-sub mono-num">Counters: {ops.activeCounters}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Latency &amp; Reliability</div>
              <div className="kpi-value">
                {(unifiedState && unifiedState.sequenceNumber > 0) || analysis || liveSnapshot
                  ? `${Math.round(activeReliability * 100)}%`
                  : '—'}
              </div>
              <div className="kpi-sub mono-num">
                {lastInferenceMs > 0
                  ? `${lastInferenceMs.toFixed(0)} ms · ${lastInferenceFps.toFixed(1)} FPS`
                  : activeVisibility}
              </div>
            </div>
          </div>

          {inputMode === 'workspace' && activeWorkspaceCam && (
            <Panel
              title={`Workspace Stream: ${activeWorkspaceCam.name}`}
              subtitle={`Source: ${activeWorkspaceCam.maskedUrl} · Real MP4 video processed frame-by-frame into unified backend state`}
            >
              <LiveCameraPanel
                cameraId={activeWorkspaceCam.id}
                sourceType="WORKSPACE_VIDEO"
                streamUrl={activeWorkspaceCam.maskedUrl}
                sourceLabel={activeWorkspaceCam.name}
                detector={detector}
                roiConfig={roiConfig}
                ops={ops}
                onStreamStateChange={setLiveStreamActive}
                onLiveResult={handleLiveResult}
                onIngestFrame={ingestLiveFrame}
                onCaptureSnapshot={captureLiveSnapshot}
                onCameraEvent={pushEvent}
              />
            </Panel>
          )}

          {inputMode === 'webcam' && (
            <Panel title="Live Webcam ByteTrack + ROI Feed">
              <LiveCameraPanel
                cameraId="cam-webcam-1"
                sourceType="WEBCAM"
                detector={detector}
                roiConfig={roiConfig}
                ops={ops}
                onStreamStateChange={setLiveStreamActive}
                onLiveResult={handleLiveResult}
                onIngestFrame={ingestLiveFrame}
                onCaptureSnapshot={captureLiveSnapshot}
                onCameraEvent={pushEvent}
              />
            </Panel>
          )}

          {inputMode === 'rtsp' && (
            <Panel
              title="Registered Network & RTSP Cameras"
              subtitle="Credentials are masked prior to SQLite persistence. Browser RTSP requires an edge WebRTC/MJPEG relay."
            >
              {networkCameras.length === 0 ? (
                <div className="notice-box">
                  No network or RTSP cameras registered yet. Use the form on the left to probe and register a camera URL.
                </div>
              ) : (
                <div className="data-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Masked URL</th>
                        <th>Status</th>
                        <th>Credentials</th>
                      </tr>
                    </thead>
                    <tbody>
                      {networkCameras.map((c) => (
                        <tr key={c.id}>
                          <td>{c.name}</td>
                          <td className="mono-num">{c.maskedUrl}</td>
                          <td>{c.status}</td>
                          <td>{c.hasCredentials ? 'Masked (***)' : 'None'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="notice-box warn" style={{ marginTop: 12 }}>
                <Radio size={15} style={{ display: 'inline', marginRight: 6 }} />
                Browser security blocks raw TCP/UDP RTSP decoding. Use an edge relay (MediaMTX / FFmpeg) or select one of the real workspace MP4 feeds under <strong>Workspace Streams</strong> for immediate live tracking.
              </div>
            </Panel>
          )}

          {inputMode === 'upload' && (
            <Panel
              title="Visual Detection & Density Stage"
              actions={
                <div className="segmented-bar">
                  <button
                    type="button"
                    className={`segmented-btn ${visualTab === 'output' ? 'active' : ''}`}
                    onClick={() => setVisualTab('output')}
                  >
                    Annotated Output
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${visualTab === 'heatmap' ? 'active' : ''}`}
                    onClick={() => setVisualTab('heatmap')}
                  >
                    2D Density Heatmap
                  </button>
                </div>
              }
            >
              <div className="media-stage">
                {visualTab === 'output' ? (
                  analysis?.annotatedImage ? (
                    <img src={analysis.annotatedImage} alt="Annotated Queue Detection" />
                  ) : (
                    <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                      Upload a queue image or video and click Analyze Queue
                    </span>
                  )
                ) : analysis?.heatmap ? (
                  <img src={analysis.heatmap} alt="Queue Crowd Density Heatmap" />
                ) : (
                  <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                    Density heatmap renders when analytics are enabled and people are detected
                  </span>
                )}
              </div>
            </Panel>
          )}

          {analysis && analysis.queueState && analysis.uncertainty && (
            <div className="grid-2">
              <Panel title="Queue State & Scene Quality">
                <div className="data-table-wrap">
                  <table className="data-table">
                    <tbody>
                      <tr>
                        <td>Waiting / Served / Walk-Through / Visible</td>
                        <td className="num">
                          {analysis.queueState.queueCount} /{' '}
                          {analysis.queueState.beingServedCount} /{' '}
                          {analysis.queueState.walkingThroughCount} /{' '}
                          {analysis.queueState.totalVisibleCount}
                        </td>
                      </tr>
                      <tr>
                        <td>Queue Length / Density</td>
                        <td className="num">
                          {analysis.queueState.queueLengthMeters.toFixed(1)} m ·{' '}
                          {analysis.queueState.queueDensityPerSqM.toFixed(2)} /m²
                        </td>
                      </tr>
                      <tr>
                        <td>Overlap Occlusion / Low-Conf Ratio</td>
                        <td className="num">
                          {(analysis.uncertainty.breakdown.overlapOcclusion * 100).toFixed(1)}%
                          {' / '}
                          {(analysis.uncertainty.breakdown.lowConfidenceRatio * 100).toFixed(1)}%
                        </td>
                      </tr>
                      <tr>
                        <td>Lighting &amp; Blur Diagnostics</td>
                        <td className="num">
                          {analysis.queueState.sceneDiagnostics.lightingCondition} ·{' '}
                          {analysis.queueState.sceneDiagnostics.blurCondition}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  {analysis.uncertainty.explanation}
                </p>
              </Panel>

              {analysis.decision && (
                <Panel title="Confidence-Aware Decision Policy">
                  <div
                    className={`notice-box ${
                      analysis.decision.policyTier === 'ABSTAIN'
                        ? 'err'
                        : analysis.decision.policyTier === 'CAUTIOUS'
                          ? 'warn'
                          : 'ok'
                    }`}
                  >
                    <div>
                      <strong>{analysis.decision.policyTier}</strong> ·{' '}
                      {analysis.decision.confidenceLabel}
                    </div>
                    <div style={{ fontWeight: 600, marginTop: 4 }}>
                      {analysis.decision.actionTitle}
                    </div>
                    <div style={{ marginTop: 4, fontSize: 12.5 }}>
                      {analysis.decision.explanation}
                    </div>
                  </div>

                  {analysis.decision.requiresAdminApproval && (
                    <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() =>
                          approveCounters(analysis.decision!.recommendedCounters)
                        }
                      >
                        <CheckCircle2 size={15} /> Approve &amp; Apply{' '}
                        {analysis.decision.recommendedCounters} Counters
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => navigate('allocation')}
                      >
                        Compare in Allocation View
                      </button>
                    </div>
                  )}

                  {analysis.congestionForecast &&
                    !analysis.congestionForecast.isTemporalContextAvailable && (
                      <div className="notice-box warn" style={{ marginTop: 12 }}>
                        {analysis.congestionForecast.temporalWarning}
                      </div>
                    )}
                </Panel>
              )}
            </div>
          )}

          {analysis && (
            <Panel title="Operational Summary Readout">
              <MarkdownView content={analysis.metrics} />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
};
