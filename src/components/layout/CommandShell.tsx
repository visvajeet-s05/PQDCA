import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Bot,
  Box,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Database,
  Download,
  FileSearch,
  Flame,
  FlaskConical,
  Gauge,
  History,
  LayoutDashboard,
  Menu,
  Radio,
  Scale,
  Settings,
  ShieldAlert,
  Sliders,
  X,
} from 'lucide-react';
import {
  ROUTE_META,
  useWorkspace,
  type RouteId,
} from '../../context/WorkspaceContext';

interface NavGroup {
  label: string;
  items: Array<{ id: RouteId; label: string; icon: React.ReactNode }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Operations',
    items: [
      { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={17} /> },
      { id: 'live', label: 'Live Command Centre', icon: <Radio size={17} /> },
      { id: 'digital-twin', label: '3D Digital Twin', icon: <Box size={17} /> },
      { id: 'heatmap-3d', label: '3D Queue Heatmap', icon: <Flame size={17} /> },
    ],
  },
  {
    label: 'Intelligence & Prediction',
    items: [
      { id: 'intelligence', label: 'Queue Intelligence', icon: <BarChart3 size={17} /> },
      { id: 'forecast', label: 'Waiting-Time Forecast', icon: <Clock size={17} /> },
      { id: 'congestion', label: 'Congestion Prediction', icon: <Gauge size={17} /> },
      { id: 'uncertainty', label: 'Uncertainty Analysis', icon: <ShieldAlert size={17} /> },
    ],
  },
  {
    label: 'Decision & History',
    items: [
      { id: 'allocation', label: 'Counter Allocation', icon: <Sliders size={17} /> },
      { id: 'history', label: 'Historical Analytics', icon: <History size={17} /> },
    ],
  },
  {
    label: 'AI & Decision Intelligence',
    items: [
      { id: 'copilot', label: 'Gemini Copilot', icon: <Bot size={17} /> },
      { id: 'decision-gate', label: 'Decisions Calibrator', icon: <Scale size={17} /> },
      { id: 'doc-search', label: 'Docs & Semantic Match', icon: <FileSearch size={17} /> },
    ],
  },
  {
    label: 'Research & Platform',
    items: [
      { id: 'research', label: 'Research Laboratory', icon: <FlaskConical size={17} /> },
      { id: 'datasets', label: 'Dataset Management', icon: <Database size={17} /> },
      { id: 'models', label: 'Model Management', icon: <Cpu size={17} /> },
      { id: 'health', label: 'System Health', icon: <Activity size={17} /> },
      { id: 'settings', label: 'Settings', icon: <Settings size={17} /> },
    ],
  },
];

const SIDEBAR_COLLAPSE_KEY = 'smart_pqtada_sidebar_collapsed_v1';

export const CommandShell: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const {
    route,
    navigate,
    ops,
    sourceMode,
    activePolicyTier,
    events,
    history,
    wsConnected,
    isStateStale,
    stateFreshnessMs,
    operatorRole,
    setOperatorRole,
    exportPdf,
    exportJson,
    exportMarkdown,
    approvedNotice,
  } = useWorkspace();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const exportRef = useRef<HTMLDivElement | null>(null);
  const alertsRef = useRef<HTMLDivElement | null>(null);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
      if (alertsRef.current && !alertsRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportOpen(false);
        setAlertsOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const activeAlerts = events.filter(
    (ev) => ev.severity === 'warn' || ev.severity === 'critical'
  );

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <>
      <div className="cmd-sidebar-header">
        <button
          type="button"
          className="cmd-brand"
          onClick={() => {
            navigate('overview');
            if (isMobileDrawer) setMobileOpen(false);
          }}
        >
          <span className="cmd-brand-mark" aria-hidden="true">
            <Box size={17} />
          </span>
          {(!collapsed || isMobileDrawer) && (
            <span className="cmd-brand-text">
              <span className="cmd-brand-title">Smart-PQTADA 2.0</span>
              <span className="cmd-brand-sub">Queue Intelligence Twin</span>
            </span>
          )}
        </button>

        {isMobileDrawer ? (
          <button
            type="button"
            className="icon-btn"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
          >
            <X size={16} />
          </button>
        ) : (
          <button
            type="button"
            className="icon-btn"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={toggleCollapsed}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        )}
      </div>

      <nav className="cmd-sidebar-scroll" aria-label="Command centre navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {(!collapsed || isMobileDrawer) && (
              <div className="cmd-nav-group-label">{group.label}</div>
            )}
            <div className="cmd-nav-list">
              {group.items.map((item) => {
                const isActive = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`cmd-nav-item ${isActive ? 'active' : ''}`}
                    title={collapsed && !isMobileDrawer ? item.label : undefined}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => {
                      navigate(item.id);
                      if (isMobileDrawer) setMobileOpen(false);
                    }}
                  >
                    <span style={{ flexShrink: 0, display: 'inline-flex' }}>
                      {item.icon}
                    </span>
                    {(!collapsed || isMobileDrawer) && (
                      <span className="cmd-nav-label">{item.label}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {(!collapsed || isMobileDrawer) && (
        <div className="cmd-sidebar-footer">
          <div>Facility: {ops.queueType}</div>
          <div className="mono-num">
            Counters: {ops.activeCounters}/{ops.maxCounters} · Staff: {ops.availableStaff}
          </div>
          <div className="mono-num">Saved Observations: {history.length}</div>
        </div>
      )}
    </>
  );

  const modeClass =
    sourceMode === 'LIVE WEBCAM'
      ? 'live'
      : sourceMode === 'CONTROLLED SIM'
        ? 'sim'
        : sourceMode === 'MEDIA ANALYSIS'
          ? 'media'
          : '';

  const currentMeta = ROUTE_META[route];

  return (
    <div className="cmd-shell">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`cmd-sidebar desktop-sidebar ${collapsed ? 'collapsed' : ''}`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <>
          <div
            className="cmd-drawer-backdrop"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="cmd-sidebar mobile-drawer">
            {renderSidebarBody(true)}
          </aside>
        </>
      )}

      {/* Main Content Area */}
      <div className="cmd-main">
        <header className="cmd-topbar">
          <div className="cmd-topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only-btn"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={17} />
            </button>
            <div className="cmd-topbar-crumb truncate-line">
              <span>{currentMeta.group}</span>
              <span aria-hidden="true">/</span>
              <strong>{currentMeta.title}</strong>
              <span aria-hidden="true">·</span>
              <span className="truncate-line">{ops.queueType}</span>
            </div>
          </div>

          <div className="cmd-topbar-right">
            <div
              className="cmd-mode-indicator"
              title="WebSocket real-time synchronization status"
              style={{
                borderColor: wsConnected ? 'rgba(52, 211, 153, 0.35)' : 'rgba(244, 184, 96, 0.45)',
                color: wsConnected ? '#34d399' : '#f4b860',
              }}
            >
              <span>{wsConnected ? 'WS Connected' : 'WS Offline'}</span>
            </div>

            <select
              className="select-input"
              aria-label="Active RBAC Operator Role"
              title="RBAC Role enforced by backend REST APIs"
              value={operatorRole}
              onChange={(e) => setOperatorRole(e.target.value as 'admin' | 'supervisor' | 'operator' | 'viewer')}
              style={{ minHeight: 34, padding: '4px 8px', fontSize: 12 }}
            >
              <option value="supervisor">Role: Supervisor</option>
              <option value="admin">Role: Admin</option>
              <option value="operator">Role: Operator</option>
              <option value="viewer">Role: Viewer (Read-Only)</option>
            </select>

            <div className={`cmd-mode-indicator ${modeClass}`} title="Active data source mode">
              <span>Source: {sourceMode}</span>
            </div>

            {activePolicyTier === 'ABSTAIN' && (
              <button
                type="button"
                className="btn-danger"
                style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }}
                onClick={() => navigate('uncertainty')}
              >
                <AlertTriangle size={14} /> ABSTAIN Active
              </button>
            )}

            <div className="popover-wrap" ref={alertsRef}>
              <button
                type="button"
                className="icon-btn"
                aria-label="Operational alerts and notifications"
                aria-expanded={alertsOpen}
                onClick={() => setAlertsOpen((p) => !p)}
              >
                <Bell size={16} />
              </button>
              {alertsOpen && (
                <div className="popover-menu" style={{ width: 320 }}>
                  <div
                    style={{
                      padding: '4px 8px 6px',
                      borderBottom: '1px solid var(--border-hairline)',
                      fontSize: 12.5,
                      fontWeight: 600,
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <span>Operational Notifications</span>
                    <span className="mono-num">{activeAlerts.length} alerts</span>
                  </div>
                  {events.slice(0, 6).map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      className="popover-item"
                      onClick={() => {
                        setAlertsOpen(false);
                        if (ev.routeHint) navigate(ev.routeHint);
                      }}
                    >
                      <span
                        style={{
                          fontSize: 12.5,
                          fontWeight: 600,
                          color:
                            ev.severity === 'critical'
                              ? 'var(--status-err)'
                              : ev.severity === 'warn'
                                ? 'var(--status-warn)'
                                : 'var(--text-primary)',
                        }}
                      >
                        {ev.title}
                      </span>
                      <span className="popover-item-sub">{ev.detail}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="popover-wrap" ref={exportRef}>
              <button
                type="button"
                className="btn-primary"
                style={{ minHeight: 36, padding: '6px 12px', fontSize: 12.5 }}
                aria-haspopup="menu"
                aria-expanded={exportOpen}
                onClick={() => setExportOpen((p) => !p)}
              >
                <Download size={14} /> Export Report ▾
              </button>
              {exportOpen && (
                <div className="popover-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="popover-item"
                    onClick={() => {
                      setExportOpen(false);
                      exportPdf();
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 13 }}>
                      Structured PDF (.pdf)
                    </span>
                    <span className="popover-item-sub">
                      Findings, tables, snapshot &amp; persisted history
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="popover-item"
                    onClick={() => {
                      setExportOpen(false);
                      exportJson();
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 13 }}>
                      Full Data JSON (.json)
                    </span>
                    <span className="popover-item-sub">
                      Machine-readable metrics &amp; history log
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="popover-item"
                    onClick={() => {
                      setExportOpen(false);
                      exportMarkdown();
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 13 }}>
                      Markdown Summary (.md)
                    </span>
                    <span className="popover-item-sub">
                      Formatted audit tables for research notes
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="cmd-workspace">
          {isStateStale && (
            <div className="notice-box err">
              <strong>STALE OPERATIONAL STATE:</strong> Last authoritative backend sync was{' '}
              <span className="mono-num">{(stateFreshnessMs / 1000).toFixed(1)}s</span> ago.
              Verify stream ingestion or WebSocket connectivity.
            </div>
          )}
          {approvedNotice && <div className="notice-box ok">{approvedNotice}</div>}
          {children}
        </main>
      </div>
    </div>
  );
};
