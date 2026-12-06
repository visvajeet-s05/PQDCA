import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  CameraConfigRecord,
  ClientWsMessage,
  FrameIngestionPayload,
  OperationalEventRecord,
  OperatorRole,
  PersistedObservationRow,
  ServerWsMessage,
  SourceType,
  UnifiedOperationalState,
} from '../../shared/operationalContract';
import type { SessionHistoryEntry } from '../components/HistoryView';
import type { LiveCameraSnapshot } from '../components/LiveCameraPanel';
import { ERROR_MESSAGES, QUEUE_TYPES } from '../config/constants';
import { getAppConfig, loadRuntimeConfig } from '../config/settings';
import { FlowAnalyzer } from '../core/flowAnalyzer';
import { HeatmapGenerator } from '../core/heatmapGenerator';
import { PeopleDetector, type DetectorBaseModel } from '../core/peopleDetector';
import { DEFAULT_ROI_CONFIG, type QueueROIConfig } from '../core/queueRoi';
import { SocialDistancingAnalyzer } from '../core/socialDistancing';
import {
  DEFAULT_OPERATIONAL_INPUTS,
  type OperationalInputs,
} from '../research/operationalConfig';
import {
  ImageProcessorService,
  type AnalysisOutput,
  type TrackedEntitySnapshot,
} from '../services/imageProcessor';
import { QueueAnalyzerService } from '../services/queueAnalyzer';
import { VideoProcessorService } from '../services/videoProcessor';
import { AnalyticsGenerator } from '../utils/analyticsGenerator';
import {
  clearHistoryStorage,
  loadHistoryFromStorage,
  saveHistoryToStorage,
} from '../utils/historyStorage';
import { downloadStructuredPdfReport } from '../utils/pdfReportGenerator';
import { validateFile } from '../utils/validators';

export type RouteId =
  | 'overview'
  | 'live'
  | 'digital-twin'
  | 'heatmap-3d'
  | 'intelligence'
  | 'forecast'
  | 'congestion'
  | 'uncertainty'
  | 'allocation'
  | 'history'
  | 'copilot'
  | 'decision-gate'
  | 'doc-search'
  | 'research'
  | 'datasets'
  | 'models'
  | 'health'
  | 'settings';

export const ROUTE_META: Record<
  RouteId,
  { title: string; group: string; subtitle: string }
> = {
  overview: {
    title: 'Overview',
    group: 'Operations',
    subtitle: 'Operational situational awareness across live/analyzed queue state, capacity, and risk.',
  },
  live: {
    title: 'Live Command Centre',
    group: 'Operations',
    subtitle: 'Real-time TensorFlow.js COCO-SSD + ByteTrack ROI monitoring, workspace feeds, upload analysis, and event timeline.',
  },
  'digital-twin': {
    title: '3D Digital Twin',
    group: 'Operations',
    subtitle: 'Interactive WebGL service-hall model synchronized directly to backend tracked queue entities and counters.',
  },
  'heatmap-3d': {
    title: '3D Queue Heatmap',
    group: 'Operations',
    subtitle: 'Spatial crowd density columns, spillover diagnostics, and directional flow vectors.',
  },
  intelligence: {
    title: 'Queue Intelligence',
    group: 'Intelligence & Prediction',
    subtitle: 'Role separation, arrival/departure balance, dwell dynamics, and crowding regime telemetry.',
  },
  forecast: {
    title: 'Waiting-Time Forecast',
    group: 'Intelligence & Prediction',
    subtitle: 'Multi-horizon predictions with shaded 90% NEX-CP uncertainty intervals and baseline comparison.',
  },
  congestion: {
    title: 'Congestion Prediction',
    group: 'Intelligence & Prediction',
    subtitle: 'Projected arrival vs. service capacity saturation and time-to-critical horizon analysis.',
  },
  uncertainty: {
    title: 'Uncertainty Analysis',
    group: 'Intelligence & Prediction',
    subtitle: 'Conformal calibration diagnostics, occlusion breakdown, scene degradation, and abstention policy.',
  },
  allocation: {
    title: 'Counter Allocation',
    group: 'Decision & History',
    subtitle: 'Constrained cost-risk counter optimizer J(x) = αW(x) + βC(x) + γR(x) with administrator confirmation.',
  },
  history: {
    title: 'Historical Analytics',
    group: 'Decision & History',
    subtitle: 'SQLite-backed & localStorage-synced trends, searchable audit table, and PDF/CSV/JSON/Markdown exports.',
  },
  copilot: {
    title: 'Gemini Copilot',
    group: 'AI & Decision Intelligence',
    subtitle: 'Multi-turn operational assistant with role presets, telemetry attachment, and web search citations.',
  },
  'decision-gate': {
    title: 'Decisions Calibrator',
    group: 'AI & Decision Intelligence',
    subtitle: 'Zero-output-token calibrated probability gates, routing choices, and congestion rubric scoring.',
  },
  'doc-search': {
    title: 'Docs & Semantic Match',
    group: 'AI & Decision Intelligence',
    subtitle: 'Document extraction (.pdf/.docx/.xlsx/.pptx) and multimodal embedding similarity search.',
  },
  research: {
    title: 'Research Laboratory',
    group: 'Research & Platform',
    subtitle: 'Deterministic Experiments A–H, ablation diagnostics, and paired statistical significance tests.',
  },
  datasets: {
    title: 'Dataset Management',
    group: 'Research & Platform',
    subtitle: 'Custom CCTV CSV schema auditing, leakage prevention, and controlled trajectory benchmarks.',
  },
  models: {
    title: 'Model Management',
    group: 'Research & Platform',
    subtitle: 'COCO-SSD vision backbone lifecycle, ByteTrack parameters, Hybrid predictor specs, and latency.',
  },
  health: {
    title: 'System Health',
    group: 'Research & Platform',
    subtitle: 'Measured API, SQLite, WebSocket, WebGL/TF.js runtime diagnostics, and end-to-end latency breakdown.',
  },
  settings: {
    title: 'Settings',
    group: 'Research & Platform',
    subtitle: 'Detection confidence floor, social-distancing threshold, heatmap sigma, RBAC role, and Queue ROI defaults.',
  },
};

export interface OperationalEventItem {
  id: string;
  timestampIso: string;
  category: 'queue' | 'service' | 'policy' | 'system' | 'camera' | 'audit';
  severity: 'info' | 'warn' | 'critical';
  title: string;
  detail: string;
  routeHint?: RouteId;
}

export interface AuditLogItem {
  id: string;
  timestampIso: string;
  actorRole: string;
  action: string;
  target: string;
  detail: Record<string, unknown>;
}

export type SourceModeLabel =
  | 'LIVE WEBCAM'
  | 'WORKSPACE STREAM'
  | 'MEDIA ANALYSIS'
  | 'CONTROLLED SIM'
  | 'STANDBY';

export type LiveFeedTab = 'workspace' | 'webcam' | 'upload' | 'rtsp';

export interface CameraProbeResponse {
  reachable: boolean;
  maskedUrl: string;
  protocol: string;
  latencyMs: number | null;
  status: 'ready' | 'relay_required' | 'blocked' | 'unreachable';
  message: string;
}

export interface WorkspaceState {
  route: RouteId;
  navigate: (next: RouteId) => void;
  appTitle: string;
  operatorRole: OperatorRole;
  setOperatorRole: (role: OperatorRole) => void;
  wsConnected: boolean;
  unifiedState: UnifiedOperationalState | null;
  stateFreshnessMs: number;
  isStateStale: boolean;
  cameras: CameraConfigRecord[];
  activeCameraId: string;
  selectCamera: (cameraId: string) => Promise<void>;
  registerCamera: (params: {
    name: string;
    sourceType: SourceType;
    rawUrl: string;
    resolution?: string;
  }) => Promise<CameraConfigRecord | null>;
  probeCamera: (rawUrl: string) => Promise<CameraProbeResponse>;
  auditLogs: AuditLogItem[];
  refreshAuditLogs: () => Promise<void>;
  queueType: string;
  setQueueTypePreset: (nextType: string) => void;
  ops: OperationalInputs;
  updateOps: (next: OperationalInputs) => void;
  roiConfig: QueueROIConfig;
  setRoiConfig: React.Dispatch<React.SetStateAction<QueueROIConfig>>;
  resetRoi: () => void;
  showAnalytics: boolean;
  setShowAnalytics: (v: boolean) => void;
  inputMode: LiveFeedTab;
  setInputMode: (mode: LiveFeedTab) => void;
  selectedFile: File | null;
  setSelectedFile: (file: File | null) => void;
  isAnalyzing: boolean;
  progressText: string | null;
  statusError: string | null;
  setStatusError: (msg: string | null) => void;
  approvedNotice: string | null;
  setApprovedNotice: (msg: string | null) => void;
  analysis: AnalysisOutput | null;
  liveSnapshot: LiveCameraSnapshot | null;
  liveStreamActive: boolean;
  setLiveStreamActive: (active: boolean) => void;
  modelBase: DetectorBaseModel;
  changeModelBase: (next: DetectorBaseModel) => Promise<void>;
  lastInferenceMs: number;
  lastInferenceFps: number;
  lastSyncIso: string | null;
  sourceMode: SourceModeLabel;
  history: SessionHistoryEntry[];
  events: OperationalEventItem[];
  pushEvent: (ev: Omit<OperationalEventItem, 'id' | 'timestampIso'>) => void;
  analyzeSelectedFile: () => Promise<void>;
  ingestLiveFrame: (payload: FrameIngestionPayload) => void;
  reportRender3dFps: (fps: number) => void;
  handleLiveResult: (snap: LiveCameraSnapshot) => void;
  captureLiveSnapshot: (snap: LiveCameraSnapshot) => void;
  approveCounters: (nextCounters: number, note?: string, action?: 'approve' | 'modify') => void;
  rejectRecommendation: (reason: string) => void;
  clearHistory: () => void;
  exportPdf: () => void;
  exportCsv: () => void;
  exportJson: () => void;
  exportMarkdown: () => void;
  activeTrackedEntities: TrackedEntitySnapshot[];
  activeCalibratedCount: number;
  activeInterval: [number, number];
  activeWaitMin: number;
  activeReliability: number;
  activeVisibility: string;
  activePolicyTier: string;
  activeDecisionTitle: string;
  activeArrivalRate: number;
  detector: PeopleDetector;
}

const WorkspaceContext = createContext<WorkspaceState | null>(null);

function cloneDefaultRoi(): QueueROIConfig {
  return {
    ...DEFAULT_ROI_CONFIG,
    waitingArea: { ...DEFAULT_ROI_CONFIG.waitingArea },
    serviceArea: { ...DEFAULT_ROI_CONFIG.serviceArea },
    entranceLine: { ...DEFAULT_ROI_CONFIG.entranceLine },
    exitLine: { ...DEFAULT_ROI_CONFIG.exitLine },
  };
}

function parseHashRoute(): RouteId {
  if (typeof window === 'undefined') return 'overview';
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (raw && raw in ROUTE_META) {
    return raw as RouteId;
  }
  return 'overview';
}

function mapRowToHistoryEntry(row: PersistedObservationRow): SessionHistoryEntry {
  return {
    id: row.id,
    timestampIso: row.timestampIso,
    sourceName: row.sourceName,
    mode: row.mode,
    queueType: row.queueType,
    rawVisible: row.rawVisible,
    waitingCount: row.waitingCount,
    calibratedCount: row.calibratedCount,
    intervalLow: row.intervalLow,
    intervalHigh: row.intervalHigh,
    reliabilityScore: row.reliabilityScore,
    visibilityCondition: row.visibilityCondition,
    waitTimeMin: row.waitTimeMin,
    policyTier: row.policyTier,
    decisionTitle: row.decisionTitle,
    recommendedCounters: row.recommendedCounters,
    approved: row.approved,
    inferenceMs: row.inferenceMs,
  };
}

function mapEventRecord(ev: OperationalEventRecord): OperationalEventItem {
  const hintMap: Record<OperationalEventRecord['category'], RouteId> = {
    queue: 'intelligence',
    service: 'allocation',
    policy: 'allocation',
    system: 'health',
    camera: 'live',
    audit: 'health',
  };
  return {
    id: ev.id,
    timestampIso: ev.timestampIso,
    category: ev.category,
    severity: ev.severity,
    title: ev.title,
    detail: ev.detail,
    routeHint: hintMap[ev.category],
  };
}

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [route, setRoute] = useState<RouteId>(() => parseHashRoute());
  const [appTitle, setAppTitle] = useState(getAppConfig().APP_TITLE);
  const [operatorRole, setOperatorRole] = useState<OperatorRole>('admin');
  const [wsConnected, setWsConnected] = useState(false);
  const [unifiedState, setUnifiedState] = useState<UnifiedOperationalState | null>(null);
  const [stateFreshnessMs, setStateFreshnessMs] = useState(0);
  const [cameras, setCameras] = useState<CameraConfigRecord[]>([]);
  const [activeCameraId, setActiveCameraId] = useState('cam-data-college-rush');
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  const [inputMode, setInputMode] = useState<LiveFeedTab>('workspace');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [queueType, setQueueType] = useState<string>(QUEUE_TYPES[0]);
  const [ops, setOps] = useState<OperationalInputs>(() => ({
    ...DEFAULT_OPERATIONAL_INPUTS[QUEUE_TYPES[0]],
  }));
  const [roiConfig, setRoiConfigState] = useState<QueueROIConfig>(() => cloneDefaultRoi());
  const [showAnalytics, setShowAnalytics] = useState<boolean>(
    getAppConfig().ENABLE_ANALYTICS_DEFAULT
  );

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [approvedNotice, setApprovedNotice] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisOutput | null>(null);
  const [liveSnapshot, setLiveSnapshot] = useState<LiveCameraSnapshot | null>(null);
  const [liveStreamActive, setLiveStreamActive] = useState(false);

  const [modelBase, setModelBase] = useState<DetectorBaseModel>('lite_mobilenet_v2');
  const [lastInferenceMs, setLastInferenceMs] = useState(0);
  const [lastInferenceFps, setLastInferenceFps] = useState(0);
  const [lastSyncIso, setLastSyncIso] = useState<string | null>(null);

  const [history, setHistory] = useState<SessionHistoryEntry[]>(() =>
    loadHistoryFromStorage()
  );
  const [events, setEvents] = useState<OperationalEventItem[]>(() => [
    {
      id: 'init-1',
      timestampIso: new Date().toISOString(),
      category: 'system',
      severity: 'info',
      title: 'Command Centre Connecting',
      detail: 'Synchronizing authoritative queue state via /ws/state and SQLite.',
      routeHint: 'live',
    },
  ]);

  const wsRef = useRef<WebSocket | null>(null);
  const lastSeqRef = useRef<number>(-1);
  const clientFrameSeqRef = useRef<number>(1);
  const roleRef = useRef<OperatorRole>(operatorRole);
  roleRef.current = operatorRole;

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

  const pushEvent = useCallback(
    (ev: Omit<OperationalEventItem, 'id' | 'timestampIso'>) => {
      const next: OperationalEventItem = {
        ...ev,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestampIso: new Date().toISOString(),
      };
      setEvents((prev) => [next, ...prev].slice(0, 60));
    },
    []
  );

  const applyAuthoritativeState = useCallback((nextState: UnifiedOperationalState) => {
    if (nextState.sequenceNumber < lastSeqRef.current) {
      return; // Enforce monotonic ordering
    }
    lastSeqRef.current = nextState.sequenceNumber;
    setUnifiedState(nextState);
    setActiveCameraId(nextState.cameraId);
    setOps(nextState.ops);
    if (nextState.ops.queueType) {
      setQueueType(nextState.ops.queueType);
    }
    setRoiConfigState(nextState.roiConfig);
    setLastSyncIso(nextState.timestampIso);
    if (nextState.latencyMs.endToEnd > 0) {
      setLastInferenceMs(nextState.latencyMs.endToEnd);
    }
    if (nextState.fps.processing > 0) {
      setLastInferenceFps(nextState.fps.processing);
    }
    setStateFreshnessMs(
      Math.max(0, Date.now() - Date.parse(nextState.timestampIso))
    );
  }, []);

  const refreshAuditLogs = useCallback(async () => {
    try {
      const res = await fetch('/api/audit-logs?limit=40');
      if (res.ok) {
        const data = (await res.json()) as { logs: AuditLogItem[] };
        setAuditLogs(data.logs ?? []);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  // Connect WebSocket /ws/state with exponential backoff & fallback REST hydration
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let disposed = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let retryDelayMs = 1000;

    // Initial REST bootstrap
    fetch('/api/state')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            state: UnifiedOperationalState;
            events: OperationalEventRecord[];
            cameras: CameraConfigRecord[];
            history: PersistedObservationRow[];
          } | null
        ) => {
          if (!data || disposed) return;
          applyAuthoritativeState(data.state);
          if (Array.isArray(data.cameras)) setCameras(data.cameras);
          if (Array.isArray(data.events) && data.events.length > 0) {
            setEvents(data.events.map(mapEventRecord));
          }
          if (Array.isArray(data.history) && data.history.length > 0) {
            setHistory(data.history.map(mapRowToHistoryEntry));
          }
        }
      )
      .catch(() => {});

    refreshAuditLogs();

    const connectWs = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/state`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setWsConnected(true);
        retryDelayMs = 1000;
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            const msg: ClientWsMessage = { type: 'ping' };
            ws.send(JSON.stringify(msg));
          }
        }, 4000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ServerWsMessage;
          if (msg.type === 'state:init') {
            applyAuthoritativeState(msg.state);
            setCameras(msg.cameras);
            if (msg.events.length > 0) {
              setEvents(msg.events.map(mapEventRecord));
            }
            if (msg.history.length > 0) {
              setHistory(msg.history.map(mapRowToHistoryEntry));
            }
          } else if (msg.type === 'state:update') {
            applyAuthoritativeState(msg.state);
            if (msg.newEvents.length > 0) {
              const mapped = msg.newEvents.map(mapEventRecord);
              setEvents((prev) => [...mapped, ...prev].slice(0, 60));
            }
            if (msg.newObservation) {
              const row = mapRowToHistoryEntry(msg.newObservation);
              setHistory((prev) => [row, ...prev.filter((h) => h.id !== row.id)].slice(0, 200));
            }
          } else if (msg.type === 'cameras:updated') {
            setCameras(msg.cameras);
          } else if (msg.type === 'error') {
            setStatusError(msg.message);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        setWsConnected(false);
        if (!disposed) {
          reconnectTimer = window.setTimeout(() => {
            retryDelayMs = Math.min(5000, Math.round(retryDelayMs * 1.5));
            connectWs();
          }, retryDelayMs);
        }
      };
    };

    connectWs();

    const freshnessTimer = window.setInterval(() => {
      setUnifiedState((cur) => {
        if (cur) {
          setStateFreshnessMs(Math.max(0, Date.now() - Date.parse(cur.timestampIso)));
        }
        return cur;
      });
    }, 1000);

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      window.clearInterval(freshnessTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [applyAuthoritativeState, refreshAuditLogs]);

  const navigate = useCallback((next: RouteId) => {
    setRoute(next);
    if (typeof window !== 'undefined' && window.location.hash !== `#/${next}`) {
      window.location.hash = `#/${next}`;
    }
  }, []);

  useEffect(() => {
    const onHash = () => {
      setRoute(parseHashRoute());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    loadRuntimeConfig().then((cfg) => {
      setAppTitle(cfg.APP_TITLE);
      setShowAnalytics(cfg.ENABLE_ANALYTICS_DEFAULT);
      document.title = `${cfg.APP_TITLE} — Smart-PQTADA 2.0`;
    });
  }, []);

  useEffect(() => {
    saveHistoryToStorage(history);
  }, [history]);

  const commitOpsToBackend = useCallback(
    async (nextOps: OperationalInputs) => {
      setOps(nextOps);
      if (nextOps.queueType) setQueueType(nextOps.queueType);
      try {
        const res = await fetch('/api/ops-config', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'x-operator-role': roleRef.current,
          },
          body: JSON.stringify({ ops: nextOps }),
        });
        const data = await res.json();
        if (!res.ok) {
          setStatusError(data.error || 'Failed to update operational config.');
          return;
        }
        if (data.state) applyAuthoritativeState(data.state);
        refreshAuditLogs();
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Network error updating ops.');
      }
    },
    [applyAuthoritativeState, refreshAuditLogs]
  );

  const setQueueTypePreset = useCallback(
    (nextType: string) => {
      setQueueType(nextType);
      const preset = DEFAULT_OPERATIONAL_INPUTS[nextType];
      if (preset) {
        void commitOpsToBackend({ ...preset });
      }
    },
    [commitOpsToBackend]
  );

  const updateOps = useCallback(
    (nextOps: OperationalInputs) => {
      void commitOpsToBackend(nextOps);
    },
    [commitOpsToBackend]
  );

  const commitRoiToBackend = useCallback(
    async (nextRoi: QueueROIConfig, camId: string) => {
      try {
        const res = await fetch('/api/regions', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'x-operator-role': roleRef.current,
          },
          body: JSON.stringify({ cameraId: camId, roiConfig: nextRoi }),
        });
        const data = await res.json();
        if (!res.ok) {
          setStatusError(data.error || 'Failed to persist queue ROI.');
          return;
        }
        if (data.state) applyAuthoritativeState(data.state);
        refreshAuditLogs();
      } catch {
        // Non-fatal fallback
      }
    },
    [applyAuthoritativeState, refreshAuditLogs]
  );

  const setRoiConfig: React.Dispatch<React.SetStateAction<QueueROIConfig>> = useCallback(
    (updater) => {
      setRoiConfigState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        void commitRoiToBackend(next, activeCameraId);
        return next;
      });
    },
    [activeCameraId, commitRoiToBackend]
  );

  const resetRoi = useCallback(() => {
    const def = cloneDefaultRoi();
    setRoiConfigState(def);
    void commitRoiToBackend(def, activeCameraId);
  }, [activeCameraId, commitRoiToBackend]);

  const selectCamera = useCallback(
    async (cameraId: string) => {
      setStatusError(null);
      try {
        const res = await fetch(`/api/cameras/${encodeURIComponent(cameraId)}/select`, {
          method: 'POST',
          headers: { 'x-operator-role': roleRef.current },
        });
        const data = await res.json();
        if (!res.ok) {
          setStatusError(data.error || 'Failed to switch camera.');
          return;
        }
        if (data.cameras) setCameras(data.cameras);
        if (data.state) applyAuthoritativeState(data.state);
        refreshAuditLogs();
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Camera switch failed.');
      }
    },
    [applyAuthoritativeState, refreshAuditLogs]
  );

  const registerCamera = useCallback(
    async (params: {
      name: string;
      sourceType: SourceType;
      rawUrl: string;
      resolution?: string;
    }): Promise<CameraConfigRecord | null> => {
      setStatusError(null);
      try {
        const res = await fetch('/api/cameras', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-operator-role': roleRef.current,
          },
          body: JSON.stringify(params),
        });
        const data = await res.json();
        if (!res.ok) {
          setStatusError(data.error || 'Failed to register camera.');
          return null;
        }
        if (data.cameras) setCameras(data.cameras);
        refreshAuditLogs();
        return data.camera as CameraConfigRecord;
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Failed to register camera.');
        return null;
      }
    },
    [refreshAuditLogs]
  );

  const probeCamera = useCallback(async (rawUrl: string): Promise<CameraProbeResponse> => {
    const res = await fetch('/api/cameras/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawUrl }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Camera probe failed');
    }
    return data as CameraProbeResponse;
  }, []);

  const ingestLiveFrame = useCallback((payload: FrameIngestionPayload) => {
    const seq = clientFrameSeqRef.current++;
    const fullPayload: FrameIngestionPayload = {
      ...payload,
      clientFrameSeq: seq,
    };

    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const msg: ClientWsMessage = { type: 'frame:ingest', payload: fullPayload };
      ws.send(JSON.stringify(msg));
      return;
    }

    // Fallback to REST ingestion if WS disconnected
    void fetch('/api/frames/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fullPayload),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.state) applyAuthoritativeState(data.state);
      })
      .catch(() => {});
  }, [applyAuthoritativeState]);

  const reportRender3dFps = useCallback((fps: number) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      const msg: ClientWsMessage = { type: 'metrics:render3d', render3dFps: fps };
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const analyzeSelectedFile = useCallback(async () => {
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
        pushEvent({
          category: 'system',
          severity: 'critical',
          title: 'Media Processing Error',
          detail: result.error,
          routeHint: 'live',
        });
      }

      setAnalysis(result);
      setLastInferenceMs(result.avgInferenceMs);
      setLastInferenceFps(result.inferenceFps);
      setLastSyncIso(new Date().toISOString());

      if (!result.error && result.uncertainty && result.queueState && result.decision) {
        const sourceType: SourceType = result.isVideo ? 'LOCAL_VIDEO' : 'UPLOADED_IMAGE';
        const payload: FrameIngestionPayload = {
          cameraId: activeCameraId,
          clientFrameSeq: clientFrameSeqRef.current++,
          timestampIso: new Date().toISOString(),
          sourceType,
          streamStatus: 'stopped',
          hasTemporalHistory: Boolean(result.isVideo),
          elapsedMinutes: result.isVideo ? Math.max(0.25, result.frameSeries.length * 0.05) : 0,
          imageWidth: result.frameDimensions?.width ?? 640,
          imageHeight: result.frameDimensions?.height ?? 360,
          detectionMs: result.avgInferenceMs,
          trackingMs: 1.2,
          captureFps: result.inferenceFps,
          droppedFrames: 0,
          sceneDiagnostics:
            result.sceneDiagnostics ?? result.queueState.sceneDiagnostics,
          tracks: (result.rawTracks ?? []).map((t) => ({
            trackId: t.trackId,
            bbox: t.bbox,
            centroid: t.centroid,
            score: t.score,
            vx: t.vx,
            vy: t.vy,
            age: t.age,
            hits: t.hits,
            timeSinceUpdate: t.timeSinceUpdate,
            state: t.state,
            recoveredLowConf: t.recoveredLowConf,
            firstSeenFrame: t.firstSeenFrame,
            lastSeenFrame: t.lastSeenFrame,
          })),
        };

        try {
          await fetch('/api/frames/ingest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const snapRes = await fetch('/api/snapshots', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sourceName: selectedFile.name,
              sourceType,
            }),
          });
          if (snapRes.ok) {
            const snapData = (await snapRes.json()) as {
              observation: PersistedObservationRow;
              state: UnifiedOperationalState;
            };
            applyAuthoritativeState(snapData.state);
            const mapped = mapRowToHistoryEntry(snapData.observation);
            setHistory((prev) => [mapped, ...prev.filter((h) => h.id !== mapped.id)]);
          }
        } catch {
          // Local fallback if backend unavailable
          const fallbackEntry: SessionHistoryEntry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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
          setHistory((prev) => [fallbackEntry, ...prev]);
        }

        pushEvent({
          category: 'queue',
          severity:
            result.decision.policyTier === 'ABSTAIN'
              ? 'critical'
              : result.decision.policyTier === 'CAUTIOUS'
                ? 'warn'
                : 'info',
          title: `${result.isVideo ? 'Video' : 'Image'} Analyzed: ${selectedFile.name}`,
          detail: `Queue ${result.uncertainty.calibratedCount.toFixed(1)} [${result.uncertainty.intervalLow}, ${result.uncertainty.intervalHigh}] · Policy ${result.decision.policyTier}`,
          routeHint: 'digital-twin',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusError(`${ERROR_MESSAGES.PROCESSING_ERROR}: ${msg}`);
    } finally {
      setIsAnalyzing(false);
      setProgressText(null);
    }
  }, [
    activeCameraId,
    applyAuthoritativeState,
    ops,
    pushEvent,
    queueType,
    roiConfig,
    selectedFile,
    services,
    showAnalytics,
  ]);

  const handleLiveResult = useCallback((snap: LiveCameraSnapshot) => {
    setLiveSnapshot(snap);
    setLastInferenceMs(snap.inferenceMs);
    setLastInferenceFps(snap.fps);
    setLastSyncIso(new Date().toISOString());
  }, []);

  const captureLiveSnapshot = useCallback(
    async (snap: LiveCameraSnapshot) => {
      try {
        const res = await fetch('/api/snapshots', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceName: unifiedState?.cameraName || 'Live Stream',
            sourceType: unifiedState?.sourceType || 'WEBCAM',
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            observation: PersistedObservationRow;
            state: UnifiedOperationalState;
          };
          const row = mapRowToHistoryEntry(data.observation);
          setHistory((prev) => [row, ...prev.filter((h) => h.id !== row.id)]);
          applyAuthoritativeState(data.state);
          return;
        }
      } catch {
        // fallback below
      }

      const entry: SessionHistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestampIso: new Date().toISOString(),
        sourceName: 'Live Feed Snapshot',
        mode: 'Live Camera',
        queueType,
        rawVisible: snap.rawVisible,
        waitingCount: snap.waitingCount,
        calibratedCount: snap.calibratedCount,
        intervalLow: snap.intervalLow,
        intervalHigh: snap.intervalHigh,
        reliabilityScore: snap.reliabilityScore,
        visibilityCondition: snap.visibilityCondition,
        waitTimeMin: snap.waitTimeMin,
        policyTier: snap.policyTier,
        decisionTitle: snap.decisionTitle,
        recommendedCounters: snap.recommendedCounters,
        approved: false,
        inferenceMs: snap.inferenceMs,
      };
      setHistory((prev) => [entry, ...prev]);
    },
    [applyAuthoritativeState, queueType, unifiedState?.cameraName, unifiedState?.sourceType]
  );

  const approveCounters = useCallback(
    async (nextCounters: number, note?: string, action: 'approve' | 'modify' = 'approve') => {
      setStatusError(null);
      const recId = unifiedState?.recommendation.id || 'rec-manual';
      try {
        const res = await fetch(
          `/api/recommendations/${encodeURIComponent(recId)}/decision`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-operator-role': roleRef.current,
            },
            body: JSON.stringify({
              action,
              targetCounters: nextCounters,
              note,
            }),
          }
        );
        const data = await res.json();
        if (!res.ok) {
          setStatusError(data.error || 'Counter decision rejected by server.');
          return;
        }
        if (data.state) applyAuthoritativeState(data.state);
        const msg =
          note ??
          `Operator (${roleRef.current}) applied counter allocation: ${nextCounters} active counters.`;
        setApprovedNotice(msg);
        setHistory((prev) =>
          prev.length > 0
            ? [
                { ...prev[0], approved: true, recommendedCounters: nextCounters },
                ...prev.slice(1),
              ]
            : prev
        );
        refreshAuditLogs();
      } catch (err) {
        setStatusError(err instanceof Error ? err.message : 'Approval request failed.');
      }
    },
    [applyAuthoritativeState, refreshAuditLogs, unifiedState?.recommendation.id]
  );

  const rejectRecommendation = useCallback(
    async (reason: string) => {
      const recId = unifiedState?.recommendation.id || 'rec-manual';
      try {
        const res = await fetch(
          `/api/recommendations/${encodeURIComponent(recId)}/decision`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-operator-role': roleRef.current,
            },
            body: JSON.stringify({
              action: 'reject',
              note: reason,
            }),
          }
        );
        const data = await res.json();
        if (!res.ok) {
          setStatusError(data.error || 'Failed to record deferral.');
          return;
        }
        if (data.state) applyAuthoritativeState(data.state);
        refreshAuditLogs();
      } catch {
        pushEvent({
          category: 'policy',
          severity: 'warn',
          title: 'Allocation Recommendation Deferred',
          detail: reason || 'Operator chose to retain current counter allocation.',
          routeHint: 'allocation',
        });
      }
    },
    [applyAuthoritativeState, pushEvent, refreshAuditLogs, unifiedState?.recommendation.id]
  );

  const clearHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/history', {
        method: 'DELETE',
        headers: { 'x-operator-role': roleRef.current },
      });
      if (!res.ok) {
        const data = await res.json();
        setStatusError(data.error || 'Failed to clear backend history.');
        return;
      }
      refreshAuditLogs();
    } catch {
      // ignore offline
    }
    clearHistoryStorage();
    setHistory([]);
    pushEvent({
      category: 'system',
      severity: 'info',
      title: 'Session History Cleared',
      detail: 'Persisted SQLite and localStorage observation archive was cleared.',
    });
  }, [pushEvent, refreshAuditLogs]);

  const changeModelBase = useCallback(
    async (nextBase: DetectorBaseModel) => {
      await services.detector.setModelBase(nextBase);
      setModelBase(nextBase);
      const modelId =
        nextBase === 'mobilenet_v2' ? 'vision-cocossd-full' : 'vision-cocossd-lite';
      try {
        await fetch('/api/models/active', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-operator-role': roleRef.current,
          },
          body: JSON.stringify({ modelId }),
        });
        refreshAuditLogs();
      } catch {
        // non-fatal
      }
      pushEvent({
        category: 'system',
        severity: 'info',
        title: `Vision Backbone: ${nextBase}`,
        detail: 'TensorFlow.js COCO-SSD model weights switched.',
        routeHint: 'models',
      });
    },
    [pushEvent, refreshAuditLogs, services.detector]
  );

  const exportPdf = useCallback(() => {
    downloadStructuredPdfReport({
      appTitle,
      exportedAtIso: new Date().toISOString(),
      ops,
      roiConfig,
      latestAnalysis: analysis,
      history,
    });
  }, [analysis, appTitle, history, ops, roiConfig]);

  const exportCsv = useCallback(() => {
    window.location.href = `/api/history/export.csv?cameraId=${encodeURIComponent(activeCameraId)}`;
  }, [activeCameraId]);

  const exportJson = useCallback(() => {
    const payload = {
      exportedAtIso: new Date().toISOString(),
      framework: 'Smart-PQTADA 2.0',
      operationalConfig: ops,
      roiConfig,
      unifiedState,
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
      sessionHistory: history,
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
  }, [analysis, history, ops, roiConfig, unifiedState]);

  const exportMarkdown = useCallback(() => {
    const lines: string[] = [
      '# Smart-PQTADA 2.0 — Session Findings & Audit Report',
      '',
      `**Exported:** ${new Date().toISOString()}`,
      `**Facility:** ${ops.queueType} | **Counters:** ${ops.activeCounters}/${ops.maxCounters} | **Staff:** ${ops.availableStaff} | **SLA:** <= ${ops.slaWaitThresholdMin} min`,
      '',
    ];
    if (unifiedState && unifiedState.sequenceNumber > 0) {
      lines.push(
        `## Unified Backend State (Seq #${unifiedState.sequenceNumber})`,
        `- **Camera:** ${unifiedState.cameraName} (${unifiedState.sourceType})`,
        `- **Calibrated Queue Count:** ${unifiedState.queueState.calibratedCount.toFixed(1)} [${unifiedState.uncertainty.intervalLow}, ${unifiedState.uncertainty.intervalHigh}]`,
        `- **Roles:** Wait ${unifiedState.queueState.waitingCount} | Entering ${unifiedState.queueState.enteringCount} | Served ${unifiedState.queueState.beingServedCount} | Exiting ${unifiedState.queueState.exitingCount} | Pass ${unifiedState.queueState.walkingThroughCount} | Unk ${unifiedState.queueState.unknownCount}`,
        `- **Estimated Wait (M/M/c):** ${unifiedState.prediction.waitTimeMin.toFixed(1)} min`,
        `- **Reliability:** ${Math.round(unifiedState.uncertainty.reliabilityScore * 100)}% (${unifiedState.uncertainty.visibilityCondition})`,
        `- **Policy:** ${unifiedState.recommendation.policyTier} — ${unifiedState.recommendation.actionTitle}`,
        ''
      );
    }
    lines.push(
      `## Session History (${history.length} observations)`,
      '| Time | Source | Mode | Facility | Calibrated [Int] | Wait (min) | Reliability | Policy | Decision |',
      '|---|---|---|---|---|---|---|---|---|',
      ...history.map(
        (e) =>
          `| ${e.timestampIso} | ${e.sourceName} | ${e.mode} | ${e.queueType} | ${e.calibratedCount.toFixed(1)} [${e.intervalLow},${e.intervalHigh}] | ${e.waitTimeMin.toFixed(1)} | ${Math.round(e.reliabilityScore * 100)}% (${e.visibilityCondition}) | ${e.policyTier} | ${e.decisionTitle} |`
      )
    );
    const blob = new Blob([lines.join('\n')], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smart_pqtada_2_session_report.md';
    a.click();
    URL.revokeObjectURL(url);
  }, [history, ops, unifiedState]);

  const hasBackendFrames = Boolean(unifiedState && unifiedState.sequenceNumber > 0);
  const useLive = liveStreamActive && liveSnapshot !== null;

  const activeCalibratedCount = hasBackendFrames
    ? unifiedState!.queueState.calibratedCount
    : useLive
      ? liveSnapshot!.calibratedCount
      : (analysis?.uncertainty?.calibratedCount ?? 0);

  const activeInterval: [number, number] = hasBackendFrames
    ? [unifiedState!.uncertainty.intervalLow, unifiedState!.uncertainty.intervalHigh]
    : useLive
      ? [liveSnapshot!.intervalLow, liveSnapshot!.intervalHigh]
      : analysis?.uncertainty
        ? [analysis.uncertainty.intervalLow, analysis.uncertainty.intervalHigh]
        : [0, 0];

  const activeWaitMin = hasBackendFrames
    ? unifiedState!.prediction.waitTimeMin
    : useLive
      ? liveSnapshot!.waitTimeMin
      : (analysis?.queueingMMc?.stateConditionedWqMin ?? 0);

  const activeReliability = hasBackendFrames
    ? unifiedState!.uncertainty.reliabilityScore
    : useLive
      ? liveSnapshot!.reliabilityScore
      : (analysis?.uncertainty?.reliabilityScore ?? 0);

  const activeVisibility = hasBackendFrames
    ? unifiedState!.uncertainty.visibilityCondition
    : useLive
      ? liveSnapshot!.visibilityCondition
      : (analysis?.uncertainty?.visibilityCondition ?? 'Pending');

  const activePolicyTier = unifiedState
    ? unifiedState.recommendation.policyTier
    : useLive
      ? liveSnapshot!.policyTier
      : (analysis?.decision?.policyTier ?? 'STANDBY');

  const activeDecisionTitle = unifiedState
    ? unifiedState.recommendation.actionTitle
    : useLive
      ? liveSnapshot!.decisionTitle
      : (analysis?.decision?.actionTitle ?? 'Awaiting observation');

  const activeArrivalRate = hasBackendFrames
    ? unifiedState!.queueState.arrivalRatePerMin
    : useLive && liveSnapshot?.arrivalRatePerMin !== undefined
      ? liveSnapshot.arrivalRatePerMin
      : (analysis?.queueState?.arrivalRatePerMin ?? 0);

  const activeTrackedEntities: TrackedEntitySnapshot[] = hasBackendFrames
    ? unifiedState!.tracks.map((t) => ({
        trackId: t.trackId,
        nx: t.nx,
        ny: t.ny,
        vx: t.vx * 640,
        vy: t.vy * 360,
        role: t.role,
        laneIndex: t.laneIndex,
        score: t.score,
        recoveredLowConf: t.recoveredLowConf,
        dwellSec: t.dwellSec,
      }))
    : useLive
      ? (liveSnapshot?.trackedEntities ?? [])
      : (analysis?.trackedEntities ?? []);

  const isStateStale = Boolean(
    unifiedState &&
      unifiedState.streamStatus === 'streaming' &&
      stateFreshnessMs > (unifiedState.systemHealth.staleThresholdMs ?? 8000)
  );

  const sourceMode: SourceModeLabel =
    liveStreamActive && unifiedState?.sourceType === 'WORKSPACE_VIDEO'
      ? 'WORKSPACE STREAM'
      : liveStreamActive
        ? 'LIVE WEBCAM'
        : route === 'datasets' || route === 'research'
          ? 'CONTROLLED SIM'
          : analysis || hasBackendFrames
            ? 'MEDIA ANALYSIS'
            : 'STANDBY';

  const value: WorkspaceState = {
    route,
    navigate,
    appTitle,
    operatorRole,
    setOperatorRole,
    wsConnected,
    unifiedState,
    stateFreshnessMs,
    isStateStale,
    cameras,
    activeCameraId,
    selectCamera,
    registerCamera,
    probeCamera,
    auditLogs,
    refreshAuditLogs,
    queueType,
    setQueueTypePreset,
    ops,
    updateOps,
    roiConfig,
    setRoiConfig,
    resetRoi,
    showAnalytics,
    setShowAnalytics,
    inputMode,
    setInputMode,
    selectedFile,
    setSelectedFile,
    isAnalyzing,
    progressText,
    statusError,
    setStatusError,
    approvedNotice,
    setApprovedNotice,
    analysis,
    liveSnapshot,
    liveStreamActive,
    setLiveStreamActive,
    modelBase,
    changeModelBase,
    lastInferenceMs,
    lastInferenceFps,
    lastSyncIso,
    sourceMode,
    history,
    events,
    pushEvent,
    analyzeSelectedFile,
    ingestLiveFrame,
    reportRender3dFps,
    handleLiveResult,
    captureLiveSnapshot,
    approveCounters,
    rejectRecommendation,
    clearHistory,
    exportPdf,
    exportCsv,
    exportJson,
    exportMarkdown,
    activeTrackedEntities,
    activeCalibratedCount,
    activeInterval,
    activeWaitMin,
    activeReliability,
    activeVisibility,
    activePolicyTier,
    activeDecisionTitle,
    activeArrivalRate,
    detector: services.detector,
  };

  return (
    <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
  );
};

export function useWorkspace(): WorkspaceState {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
