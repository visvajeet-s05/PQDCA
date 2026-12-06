import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ConfigView } from './components/ConfigView';
import { DatasetView } from './components/DatasetView';
import { ExperimentsView } from './components/ExperimentsView';
import { ForecastAllocationView } from './components/ForecastAllocationView';
import { HistoryView, type SessionHistoryEntry } from './components/HistoryView';
import { LiveCameraPanel } from './components/LiveCameraPanel';
import { MarkdownView } from './components/MarkdownView';
import { ERROR_MESSAGES, QUEUE_TYPES } from './config/constants';
import { getAppConfig, loadRuntimeConfig } from './config/settings';
import { FlowAnalyzer } from './core/flowAnalyzer';
import { HeatmapGenerator } from './core/heatmapGenerator';
import { PeopleDetector, type DetectorBaseModel } from './core/peopleDetector';
import { DEFAULT_ROI_CONFIG, type QueueROIConfig } from './core/queueRoi';
import { SocialDistancingAnalyzer } from './core/socialDistancing';
import {
  DEFAULT_OPERATIONAL_INPUTS,
  type OperationalInputs,
} from './research/operationalConfig';
import { ImageProcessorService, type AnalysisOutput } from './services/imageProcessor';
import { QueueAnalyzerService } from './services/queueAnalyzer';
import { VideoProcessorService } from './services/videoProcessor';
import { AnalyticsGenerator } from './utils/analyticsGenerator';
import { validateFile } from './utils/validators';

type ModuleTab =
  | 'monitor'
  | 'forecast'
  | 'experiments'
  | 'datasets'
  | 'history'
  | 'config';

export function App() {
  const [appTitle, setAppTitle] = useState(getAppConfig().APP_TITLE);
  const [activeModule, setActiveModule] = useState<ModuleTab>('monitor');

  // Input source & parameters
  const [inputMode, setInputMode] = useState<'upload' | 'live'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [queueType, setQueueType] = useState<string>(QUEUE_TYPES[0]);
  const [ops, setOps] = useState<OperationalInputs>(
    () => DEFAULT_OPERATIONAL_INPUTS[QUEUE_TYPES[0]]
  );
  const [roiConfig, setRoiConfig] = useState<QueueROIConfig>(() => ({
    ...DEFAULT_ROI_CONFIG,
    waitingArea: { ...DEFAULT_ROI_CONFIG.waitingArea },
    serviceArea: { ...DEFAULT_ROI_CONFIG.serviceArea },
  }));
  const [showAnalytics, setShowAnalytics] = useState<boolean>(
    getAppConfig().ENABLE_ANALYTICS_DEFAULT
  );
  const [isDragging, setIsDragging] = useState(false);

  // Visual output state
  const [visualTab, setVisualTab] = useState<'output' | 'heatmap'>('output');
  const [roiOpen, setRoiOpen] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisOutput | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [approvedNotice, setApprovedNotice] = useState<string | null>(null);

  // Model & live runtime state
  const [modelBase, setModelBase] = useState<DetectorBaseModel>('lite_mobilenet_v2');
  const [lastInferenceMs, setLastInferenceMs] = useState<number>(0);
  const [lastInferenceFps, setLastInferenceFps] = useState<number>(0);

  // Live camera latest snapshot metrics
  const [liveSnapshot, setLiveSnapshot] = useState<{
    waitingCount: number;
    calibratedCount: number;
    intervalLow: number;
    intervalHigh: number;
    reliabilityScore: number;
    visibilityCondition: string;
    waitTimeMin: number;
    decisionTitle: string;
    fps: number;
  } | null>(null);

  // Session audit history
  const [history, setHistory] = useState<SessionHistoryEntry[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const services = useMemo(() => {
    const detector = new PeopleDetector();
    const socialAnalyzer = new SocialDistancingAnalyzer();
    const heatmapGen = new HeatmapGenerator();
    const flowAnalyzer = new FlowAnalyzer();
    const queueAnalyzer = new QueueAnalyzerService();
    const analyticsGen = new AnalyticsGenerator();

    return {
      detector,
      imageProcessor: new ImageProcessorService(
        detector,
        socialAnalyzer,
        heatmapGen,
        queueAnalyzer,
        analyticsGen
      ),
      videoProcessor: new VideoProcessorService(
        detector,
        socialAnalyzer,
        heatmapGen,
        flowAnalyzer,
        queueAnalyzer,
        analyticsGen
      ),
    };
  }, []);

  useEffect(() => {
    loadRuntimeConfig().then((cfg) => {
      setAppTitle(cfg.APP_TITLE);
      setShowAnalytics(cfg.ENABLE_ANALYTICS_DEFAULT);
      document.title = `${cfg.APP_TITLE} — Smart-PQTADA 2.0`;
    });
  }, []);

  const handleQueueTypeChange = (nextType: string) => {
    setQueueType(nextType);
    const preset = DEFAULT_OPERATIONAL_INPUTS[nextType];
    if (preset) {
      setOps({ ...preset });
    }
  };

  const handleFileChange = (files: FileList | null) => {
    if (files && files.length > 0) {
      setSelectedFile(files[0]);
      setStatusError(null);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedFile) {
      setStatusError(ERROR_MESSAGES.NO_FILE);
      return;
    }

    const validation = validateFile(selectedFile);
    if (!validation.isValid) {
      setStatusError(
        `${ERROR_MESSAGES.INVALID_FORMAT} ${validation.errorMessage ?? ''}`
      );
      return;
    }

    setIsAnalyzing(true);
    setStatusError(null);
    setApprovedNotice(null);
    setProgressText('Loading TensorFlow.js COCO-SSD detector...');

    try {
      const result =
        validation.fileType === 'image'
          ? await services.imageProcessor.process(
              selectedFile,
              queueType,
              showAnalytics,
              roiConfig,
              ops
            )
          : await services.videoProcessor.process(
              selectedFile,
              queueType,
              showAnalytics,
              (status) => setProgressText(status),
              roiConfig,
              ops
            );

      if (result.error) {
        setStatusError(result.error);
      }
      setAnalysis(result);
      setLastInferenceMs(result.avgInferenceMs);
      setLastInferenceFps(result.inferenceFps);

      if (!result.error && result.uncertainty && result.queueState && result.decision) {
        const entry: SessionHistoryEntry = {
          id: `${Date.now()}`,
          timestampIso: new Date().toISOString(),
          sourceName: selectedFile.name,
          mode: result.isVideo ? 'Video' : 'Image',
          queueType,
          rawVisible: result.queueState.totalVisibleCount,
          waitingCount: result.queueState.queueCount,
          calibratedCount: result.uncertainty.calibratedCount,
          intervalLow: result.uncertainty.intervalLow,
          intervalHigh: result.uncertainty.intervalHigh,
          reliabilityScore: result.uncertainty.reliabilityScore,
          visibilityCondition: result.uncertainty.visibilityCondition,
          waitTimeMin: result.queueingMMc?.stateConditionedWqMin ?? 0,
          policyTier: result.decision.policyTier,
          decisionTitle: result.decision.actionTitle,
          recommendedCounters: result.decision.recommendedCounters,
          approved: false,
          inferenceMs: result.avgInferenceMs,
        };
        setHistory((prev) => [entry, ...prev]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusError(`${ERROR_MESSAGES.PROCESSING_ERROR}: ${msg}`);
    } finally {
      setIsAnalyzing(false);
      setProgressText(null);
    }
  };

  const handleApproveCounters = (nextCounters: number) => {
    setOps((prev) => ({ ...prev, activeCounters: nextCounters }));
    setApprovedNotice(
      `Administrator approved counter adjustment: active counters updated to ${nextCounters}.`
    );
    setHistory((prev) =>
      prev.length > 0
        ? [{ ...prev[0], approved: true, recommendedCounters: nextCounters }, ...prev.slice(1)]
        : prev
    );
  };

  const handleExportCurrentReport = () => {
    const payload = {
      exportedAtIso: new Date().toISOString(),
      framework: 'Smart-PQTADA 2.0',
      operationalConfig: ops,
      roiConfig,
      latestAnalysis: analysis
        ? {
            isVideo: analysis.isVideo,
            queueState: analysis.queueState,
            uncertainty: analysis.uncertainty,
            queueingMM1: analysis.queueingMM1,
            queueingMMc: analysis.queueingMMc,
            congestionForecast: analysis.congestionForecast,
            decision: analysis.decision,
            inferenceFps: analysis.inferenceFps,
            avgInferenceMs: analysis.avgInferenceMs,
          }
        : null,
      sessionHistoryCount: history.length,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smart_pqtada_2_analysis_report.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleChangeModelBase = async (nextBase: DetectorBaseModel) => {
    await services.detector.setModelBase(nextBase);
    setModelBase(nextBase);
  };

  const activeCalibratedCount =
    inputMode === 'live' && liveSnapshot
      ? liveSnapshot.calibratedCount
      : (analysis?.uncertainty?.calibratedCount ?? 0);

  const activeIntervalLabel =
    inputMode === 'live' && liveSnapshot
      ? `[${liveSnapshot.intervalLow}, ${liveSnapshot.intervalHigh}]`
      : analysis?.uncertainty
        ? `[${analysis.uncertainty.intervalLow}, ${analysis.uncertainty.intervalHigh}]`
        : '—';

  const activeWaitMin =
    inputMode === 'live' && liveSnapshot
      ? liveSnapshot.waitTimeMin
      : (analysis?.queueingMMc?.stateConditionedWqMin ?? 0);

  const activeReliability =
    inputMode === 'live' && liveSnapshot
      ? liveSnapshot.reliabilityScore
      : (analysis?.uncertainty?.reliabilityScore ?? 0);

  const activeVisibility =
    inputMode === 'live' && liveSnapshot
      ? liveSnapshot.visibilityCondition
      : (analysis?.uncertainty?.visibilityCondition ?? 'Pending');

  return (
    <div className="app-shell">
      {/* Left Navigation Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="sidebar-brand-title">Smart-PQTADA 2.0</div>
          <div className="sidebar-brand-sub">Uncertainty-Aware Queue AI</div>
        </div>

        <nav className="sidebar-nav" aria-label="Primary modules">
          <button
            type="button"
            className={`nav-item ${activeModule === 'monitor' ? 'active' : ''}`}
            onClick={() => setActiveModule('monitor')}
          >
            Live Vision Monitor
          </button>
          <button
            type="button"
            className={`nav-item ${activeModule === 'forecast' ? 'active' : ''}`}
            onClick={() => setActiveModule('forecast')}
          >
            Forecast &amp; Allocation
          </button>
          <button
            type="button"
            className={`nav-item ${activeModule === 'experiments' ? 'active' : ''}`}
            onClick={() => setActiveModule('experiments')}
          >
            Experiments &amp; Validation
          </button>
          <button
            type="button"
            className={`nav-item ${activeModule === 'datasets' ? 'active' : ''}`}
            onClick={() => setActiveModule('datasets')}
          >
            Dataset &amp; Benchmarks
          </button>
          <button
            type="button"
            className={`nav-item ${activeModule === 'history' ? 'active' : ''}`}
            onClick={() => setActiveModule('history')}
          >
            History &amp; Reports
          </button>
          <button
            type="button"
            className={`nav-item ${activeModule === 'config' ? 'active' : ''}`}
            onClick={() => setActiveModule('config')}
          >
            Configuration
          </button>
        </nav>

        <div className="sidebar-meta">
          <div>Facility: {ops.queueType}</div>
          <div className="mono-num">
            Counters: {ops.activeCounters}/{ops.maxCounters} · Staff: {ops.availableStaff}
          </div>
          <div className="mono-num">Model: {modelBase}</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-area">
        {/* Strict 3-Zone Top Bar */}
        <header className="topbar">
          <div className="topbar-title">{appTitle}</div>

          <div className="topbar-links">
            <button
              type="button"
              className={`topbar-link ${activeModule === 'monitor' ? 'active' : ''}`}
              onClick={() => setActiveModule('monitor')}
            >
              Monitor
            </button>
            <button
              type="button"
              className={`topbar-link ${activeModule === 'forecast' ? 'active' : ''}`}
              onClick={() => setActiveModule('forecast')}
            >
              Forecast
            </button>
            <button
              type="button"
              className={`topbar-link ${activeModule === 'experiments' ? 'active' : ''}`}
              onClick={() => setActiveModule('experiments')}
            >
              Experiments
            </button>
            <button
              type="button"
              className={`topbar-link ${activeModule === 'datasets' ? 'active' : ''}`}
              onClick={() => setActiveModule('datasets')}
            >
              Datasets
            </button>
            <button
              type="button"
              className={`topbar-link ${activeModule === 'history' ? 'active' : ''}`}
              onClick={() => setActiveModule('history')}
            >
              History ({history.length})
            </button>
          </div>

          <button
            type="button"
            className="topbar-cta"
            onClick={handleExportCurrentReport}
          >
            Export Report
          </button>
        </header>

        <main className="workspace-content">
          {approvedNotice && <div className="notice-box ok">{approvedNotice}</div>}

          {activeModule === 'monitor' && (
            <>
              <div className="page-header">
                <div>
                  <h1>Live Queue Vision &amp; Uncertainty Monitor</h1>
                  <p>
                    ByteTrack multi-object tracking, queue ROI state separation,
                    occlusion-calibrated conformal intervals, and M/M/c wait estimation.
                  </p>
                </div>
                <div className="segmented-bar">
                  <button
                    type="button"
                    className={`segmented-btn ${inputMode === 'upload' ? 'active' : ''}`}
                    onClick={() => setInputMode('upload')}
                  >
                    Image / Video Upload
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn ${inputMode === 'live' ? 'active' : ''}`}
                    onClick={() => setInputMode('live')}
                  >
                    Live Camera Feed
                  </button>
                </div>
              </div>

              {/* 4-Metric KPI Strip */}
              <div className="kpi-strip">
                <div className="kpi-cell">
                  <div className="kpi-label">Calibrated Queue Count</div>
                  <div className="kpi-value">
                    {analysis || liveSnapshot ? activeCalibratedCount.toFixed(1) : '—'}
                  </div>
                  <div className="kpi-sub mono-num">
                    90% Interval: {activeIntervalLabel}
                  </div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">Estimated Wait (M/M/c)</div>
                  <div className="kpi-value">
                    {analysis || liveSnapshot ? `${activeWaitMin.toFixed(1)} min` : '—'}
                  </div>
                  <div className="kpi-sub mono-num">
                    Counters: {ops.activeCounters} · μ={ops.serviceRatePerCounterPerMin}/min
                  </div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">Observation Reliability</div>
                  <div className="kpi-value">
                    {analysis || liveSnapshot
                      ? `${Math.round(activeReliability * 100)}%`
                      : '—'}
                  </div>
                  <div className="kpi-sub">{activeVisibility}</div>
                </div>
                <div className="kpi-cell">
                  <div className="kpi-label">Allocation Policy</div>
                  <div
                    className={`kpi-value ${
                      analysis?.decision?.policyTier === 'ABSTAIN'
                        ? 'status-err'
                        : analysis?.decision?.policyTier === 'CAUTIOUS'
                          ? 'status-warn'
                          : 'status-ok'
                    }`}
                    style={{ fontSize: 17 }}
                  >
                    {analysis?.decision?.policyTier ?? (liveSnapshot ? 'LIVE' : 'STANDBY')}
                  </div>
                  <div className="kpi-sub">
                    {analysis?.decision?.actionTitle ??
                      liveSnapshot?.decisionTitle ??
                      'Awaiting observation'}
                  </div>
                </div>
              </div>

              <div className="split-2col">
                {/* Left Input & ROI Config Rail */}
                <div className="surface-card">
                  <div className="section-title">Input &amp; Queue ROI Parameters</div>

                  {inputMode === 'upload' && (
                    <div className="field-group">
                      <label className="field-label">Upload Image or Video</label>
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
                          Drop JPG/PNG/MP4/MOV here or click to select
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
                            borderRadius: 7,
                            background: 'var(--bg-canvas)',
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12.5,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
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

                  <div className="field-group">
                    <label htmlFor="facility-select" className="field-label">
                      Queue Facility Preset
                    </label>
                    <select
                      id="facility-select"
                      className="select-control"
                      value={queueType}
                      onChange={(e) => handleQueueTypeChange(e.target.value)}
                    >
                      {QUEUE_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <div className="field-hint">
                      Sets operational service capacity, SLA target, and peak schedule.
                    </div>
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
                      <span>Enable Density Heatmap &amp; Analytics Charts</span>
                    </label>
                  </div>

                  {/* Interactive ROI Subpanel */}
                  <div
                    style={{
                      border: '1px solid var(--border-hairline)',
                      borderRadius: 8,
                      padding: 10,
                      marginBottom: 14,
                      background: 'var(--bg-canvas)',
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
                      <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                              max="0.9"
                              className="input-control mono-num"
                              value={roiConfig.waitingArea.x}
                              onChange={(e) =>
                                setRoiConfig({
                                  ...roiConfig,
                                  waitingArea: {
                                    ...roiConfig.waitingArea,
                                    x: Number(e.target.value),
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
                              min="0.1"
                              max="1"
                              className="input-control mono-num"
                              value={roiConfig.waitingArea.w}
                              onChange={(e) =>
                                setRoiConfig({
                                  ...roiConfig,
                                  waitingArea: {
                                    ...roiConfig.waitingArea,
                                    w: Number(e.target.value),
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
                                    x: Number(e.target.value),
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
                                  laneCount: Math.max(1, Number(e.target.value)),
                                })
                              }
                            />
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
                      onClick={handleAnalyze}
                      disabled={isAnalyzing}
                    >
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

                  <hr className="divider-line" />
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    <strong>Pipeline Separation:</strong> Distinguishes{' '}
                    <code>waiting</code> customers inside the queue ROI from{' '}
                    <code>being_served</code>, <code>walking_through</code>, and{' '}
                    <code>outside</code> individuals. Social distancing compliance is tracked
                    independently from queue wait modeling.
                  </div>
                </div>

                {/* Right Vision & Analytical Diagnostics Stage */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {inputMode === 'live' ? (
                    <div className="surface-card">
                      <div className="section-title">Live Camera ByteTrack + ROI Feed</div>
                      <LiveCameraPanel
                        detector={services.detector}
                        roiConfig={roiConfig}
                        ops={ops}
                        onLiveResult={(snap) => {
                          setLiveSnapshot(snap);
                          setLastInferenceFps(snap.fps);
                        }}
                      />
                    </div>
                  ) : (
                    <div className="surface-card">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 12,
                          gap: 12,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div className="section-title" style={{ marginBottom: 0 }}>
                          Visual Detection &amp; Density Stage
                        </div>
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
                            Density Heatmap
                          </button>
                        </div>
                      </div>

                      <div className="media-stage">
                        {visualTab === 'output' ? (
                          analysis?.annotatedImage ? (
                            <img src={analysis.annotatedImage} alt="Annotated Queue Detection" />
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: 13 }}>
                              Upload an image or video and click Analyze Queue
                            </span>
                          )
                        ) : analysis?.heatmap ? (
                          <img src={analysis.heatmap} alt="Queue Crowd Density Heatmap" />
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: 13 }}>
                            Density heatmap appears when analytics are enabled
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Queue State, Uncertainty & Decision Breakdown */}
                  {analysis && analysis.queueState && analysis.uncertainty && (
                    <div className="grid-2">
                      <div className="surface-card">
                        <div className="section-title">Queue State &amp; Uncertainty Breakdown</div>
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
                                <td>Scene Lighting &amp; Blur</td>
                                <td className="num">
                                  {analysis.queueState.sceneDiagnostics.lightingCondition} ·{' '}
                                  {analysis.queueState.sceneDiagnostics.blurCondition}
                                </td>
                              </tr>
                              <tr>
                                <td>Measured Runtime Speed</td>
                                <td className="num">
                                  {analysis.avgInferenceMs.toFixed(1)} ms ({analysis.inferenceFps.toFixed(1)} FPS)
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                        <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                          {analysis.uncertainty.explanation}
                        </p>
                      </div>

                      {analysis.decision && (
                        <div className="surface-card">
                          <div className="section-title">Confidence-Aware Decision Policy</div>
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
                            <div style={{ marginTop: 12, display: 'flex', gap: 10 }}>
                              <button
                                type="button"
                                className="btn-primary"
                                onClick={() =>
                                  handleApproveCounters(analysis.decision!.recommendedCounters)
                                }
                              >
                                Approve &amp; Apply {analysis.decision.recommendedCounters} Counters
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                onClick={() => setActiveModule('forecast')}
                              >
                                Open Optimization View
                              </button>
                            </div>
                          )}

                          {analysis.congestionForecast &&
                            !analysis.congestionForecast.isTemporalContextAvailable && (
                              <div className="notice-box warn" style={{ marginTop: 12 }}>
                                {analysis.congestionForecast.temporalWarning}
                              </div>
                            )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Comprehensive Analytics Chart & Formatted Summary */}
                  {analysis && (
                    <div className="surface-card">
                      <div className="section-title">Detailed Queue &amp; Analytics Output</div>
                      {analysis.charts && (
                        <div className="chart-stage" style={{ marginBottom: 14 }}>
                          <img src={analysis.charts} alt="Queue Comprehensive Analytics" />
                        </div>
                      )}
                      <MarkdownView content={analysis.metrics} />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {activeModule === 'forecast' && (
            <ForecastAllocationView
              ops={ops}
              onChangeOps={setOps}
              observedQueueCount={activeCalibratedCount}
              uncertainty={analysis?.uncertainty ?? null}
              observedArrivalRate={analysis?.queueState?.arrivalRatePerMin ?? 0}
              hasTemporalHistory={Boolean(analysis?.isVideo)}
              onApproveCounters={handleApproveCounters}
            />
          )}

          {activeModule === 'experiments' && <ExperimentsView />}

          {activeModule === 'datasets' && <DatasetView />}

          {activeModule === 'history' && (
            <HistoryView entries={history} onClearHistory={() => setHistory([])} />
          )}

          {activeModule === 'config' && (
            <ConfigView
              modelBase={modelBase}
              onChangeModelBase={handleChangeModelBase}
              lastInferenceMs={lastInferenceMs}
              lastInferenceFps={lastInferenceFps}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
