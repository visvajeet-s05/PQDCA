import React, { useMemo, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  HorizontalBarChart,
  TimeSeriesIntervalChart,
  type IntervalSeriesPoint,
} from '../charts/InteractiveCharts';
import { ConfirmDialog, EmptyState, MetricCard, PageHeader, Panel } from '../ui/Primitives';

export const HistoricalAnalyticsView: React.FC = () => {
  const {
    navigate,
    history,
    clearHistory,
    exportPdf,
    exportCsv: exportBackendCsv,
    exportJson,
    exportMarkdown,
    cameras,
    analysis,
  } = useWorkspace();

  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'ALL' | 'Image' | 'Video' | 'Live Camera' | 'Workspace Stream'>('ALL');
  const [cameraFilter, setCameraFilter] = useState<string>('ALL');
  const [policyFilter, setPolicyFilter] = useState<'ALL' | 'RECOMMEND' | 'CAUTIOUS' | 'ABSTAIN'>('ALL');
  const [clearOpen, setClearOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return history.filter((e) => {
      if (modeFilter !== 'ALL' && e.mode !== modeFilter) return false;
      if (cameraFilter !== 'ALL' && !e.sourceName.toLowerCase().includes(cameraFilter.toLowerCase())) {
        return false;
      }
      if (policyFilter !== 'ALL' && !e.policyTier.includes(policyFilter)) return false;
      if (
        q &&
        !e.sourceName.toLowerCase().includes(q) &&
        !e.queueType.toLowerCase().includes(q) &&
        !e.decisionTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [cameraFilter, history, modeFilter, policyFilter, query]);

  const stats = useMemo(() => {
    if (filtered.length === 0) {
      return { avgCal: 0, avgWait: 0, avgRel: 0, approvedCount: 0 };
    }
    const n = filtered.length;
    return {
      avgCal: filtered.reduce((s, e) => s + e.calibratedCount, 0) / n,
      avgWait: filtered.reduce((s, e) => s + e.waitTimeMin, 0) / n,
      avgRel: filtered.reduce((s, e) => s + e.reliabilityScore, 0) / n,
      approvedCount: filtered.filter((e) => e.approved).length,
    };
  }, [filtered]);

  const trendPoints: IntervalSeriesPoint[] = useMemo(
    () =>
      filtered
        .slice(0, 24)
        .reverse()
        .map((e) => ({
          label: e.timestampIso.slice(11, 19),
          value: e.calibratedCount,
          low: e.intervalLow,
          high: e.intervalHigh,
          secondaryValue: e.waitTimeMin,
        })),
    [filtered]
  );

  const tierDistribution = useMemo(() => {
    const counts = { RECOMMEND: 0, CAUTIOUS: 0, ABSTAIN: 0, MAINTAIN: 0 };
    for (const e of filtered) {
      if (e.policyTier.includes('ABSTAIN')) counts.ABSTAIN++;
      else if (e.policyTier.includes('CAUTIOUS')) counts.CAUTIOUS++;
      else if (e.policyTier.includes('MAINTAIN')) counts.MAINTAIN++;
      else counts.RECOMMEND++;
    }
    return [
      { label: 'RECOMMEND / PROCEED', value: counts.RECOMMEND, displayValue: `${counts.RECOMMEND}`, tone: 'accent' as const, highlight: true },
      { label: 'MAINTAIN', value: counts.MAINTAIN, displayValue: `${counts.MAINTAIN}`, tone: 'secondary' as const },
      { label: 'CAUTIOUS', value: counts.CAUTIOUS, displayValue: `${counts.CAUTIOUS}`, tone: 'warn' as const },
      { label: 'ABSTAIN', value: counts.ABSTAIN, displayValue: `${counts.ABSTAIN}`, tone: 'err' as const },
    ];
  }, [filtered]);

  const exportCsv = () => {
    const header = [
      'id',
      'timestampIso',
      'sourceName',
      'mode',
      'queueType',
      'rawVisible',
      'waitingCount',
      'calibratedCount',
      'intervalLow',
      'intervalHigh',
      'reliabilityScore',
      'visibilityCondition',
      'waitTimeMin',
      'policyTier',
      'recommendedCounters',
      'approved',
      'inferenceMs',
    ].join(',');
    const rows = filtered.map((e) =>
      [
        e.id,
        e.timestampIso,
        `"${e.sourceName.replace(/"/g, '""')}"`,
        e.mode,
        `"${e.queueType}"`,
        e.rawVisible,
        e.waitingCount,
        e.calibratedCount,
        e.intervalLow,
        e.intervalHigh,
        e.reliabilityScore,
        `"${e.visibilityCondition}"`,
        e.waitTimeMin,
        e.policyTier,
        e.recommendedCounters,
        e.approved,
        e.inferenceMs,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smart_pqtada_session_history.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Historical Analytics & Session Audit Log"
        subtitle="SQLite + browser-persisted observation archive with searchable filters and PDF, CSV, JSON, and Markdown exports."
        actions={
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={exportBackendCsv}
              title="Download persisted SQLite queue history from /api/history/export.csv"
            >
              <Download size={14} /> Server CSV
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={exportCsv}
              disabled={filtered.length === 0}
            >
              <Download size={14} /> Filtered CSV
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={exportMarkdown}
              disabled={history.length === 0 && !analysis}
            >
              Markdown
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={exportJson}
              disabled={history.length === 0 && !analysis}
            >
              JSON
            </button>
            <button type="button" className="btn-primary" onClick={exportPdf}>
              Export PDF
            </button>
            {history.length > 0 && (
              <button type="button" className="btn-danger" onClick={() => setClearOpen(true)}>
                <Trash2 size={14} /> Clear Log
              </button>
            )}
          </>
        }
      />

      <div className="kpi-grid-4">
        <MetricCard
          label="Recorded Observations"
          value={`${filtered.length}`}
          sub={`Total stored: ${history.length} (persisted across reloads)`}
        />
        <MetricCard
          label="Mean Calibrated Queue"
          value={filtered.length > 0 ? stats.avgCal.toFixed(1) : '—'}
          sub="Across filtered observations"
        />
        <MetricCard
          label="Mean Estimated Wait"
          value={filtered.length > 0 ? `${stats.avgWait.toFixed(1)} min` : '—'}
          sub={`Approved changes: ${stats.approvedCount}`}
        />
        <MetricCard
          label="Mean Reliability"
          value={filtered.length > 0 ? `${Math.round(stats.avgRel * 100)}%` : '—'}
          sub="Conformal uncertainty confidence"
          tone={stats.avgRel >= 0.7 ? 'ok' : filtered.length > 0 ? 'warn' : 'default'}
        />
      </div>

      {history.length === 0 ? (
        <EmptyState
          title="No Observations Logged Yet"
          description="Analyze an image/video or capture a live webcam snapshot in the Live Command Centre to record session findings automatically in localStorage."
          actionLabel="Open Live Command Centre"
          onAction={() => navigate('live')}
        />
      ) : (
        <>
          <div className="grid-2">
            <Panel
              title="Historical Queue & Wait-Time Trend"
              subtitle="Chronological calibrated counts with 90% conformal bounds"
            >
              <TimeSeriesIntervalChart
                points={trendPoints}
                yLabel="Calibrated Queue"
                primaryName="Calibrated Queue"
                secondaryName="Wait Time (min)"
              />
            </Panel>
            <Panel
              title="Decision Policy Tier Distribution"
              subtitle="Frequency of normal, cautious, and abstained recommendations"
            >
              <HorizontalBarChart items={tierDistribution} />
            </Panel>
          </div>

          <Panel
            title="Searchable Observation Archive"
            subtitle="Filter by source name, facility, input mode, or policy governance tier"
            actions={
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ position: 'relative' }}>
                  <Search
                    size={14}
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Search source or facility..."
                    className="input-control"
                    style={{ paddingLeft: 30, minWidth: 200 }}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <select
                  aria-label="Filter by mode"
                  className="select-control"
                  style={{ width: 'auto' }}
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value as typeof modeFilter)}
                >
                  <option value="ALL">All Modes</option>
                  <option value="Workspace Stream">Workspace Stream</option>
                  <option value="Live Camera">Live Camera</option>
                  <option value="Video">Video</option>
                  <option value="Image">Image</option>
                </select>
                <select
                  aria-label="Filter by camera"
                  className="select-control"
                  style={{ width: 'auto' }}
                  value={cameraFilter}
                  onChange={(e) => setCameraFilter(e.target.value)}
                >
                  <option value="ALL">All Cameras / Sources</option>
                  {cameras.map((cam) => (
                    <option key={cam.id} value={cam.name}>
                      {cam.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by policy tier"
                  className="select-control"
                  style={{ width: 'auto' }}
                  value={policyFilter}
                  onChange={(e) => setPolicyFilter(e.target.value as typeof policyFilter)}
                >
                  <option value="ALL">All Policies</option>
                  <option value="RECOMMEND">RECOMMEND</option>
                  <option value="CAUTIOUS">CAUTIOUS</option>
                  <option value="ABSTAIN">ABSTAIN</option>
                </select>
              </div>
            }
          >
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Source</th>
                    <th>Mode</th>
                    <th>Facility</th>
                    <th className="num">Visible / Wait</th>
                    <th className="num">Calibrated [Int]</th>
                    <th className="num">Wait</th>
                    <th className="num">Reliability</th>
                    <th>Policy</th>
                    <th>Recommendation</th>
                    <th>Approval</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((e) => (
                    <tr key={e.id}>
                      <td className="mono-num">{e.timestampIso.slice(11, 19)}</td>
                      <td>{e.sourceName}</td>
                      <td>{e.mode}</td>
                      <td>{e.queueType}</td>
                      <td className="num">
                        {e.rawVisible} / {e.waitingCount}
                      </td>
                      <td className="num">
                        {e.calibratedCount.toFixed(1)} [{e.intervalLow}, {e.intervalHigh}]
                      </td>
                      <td className="num">{e.waitTimeMin.toFixed(1)} min</td>
                      <td className="num">
                        {Math.round(e.reliabilityScore * 100)}% ({e.visibilityCondition})
                      </td>
                      <td
                        className={
                          e.policyTier === 'ABSTAIN'
                            ? 'status-err'
                            : e.policyTier === 'CAUTIOUS'
                              ? 'status-warn'
                              : 'status-ok'
                        }
                      >
                        {e.policyTier}
                      </td>
                      <td>{e.decisionTitle}</td>
                      <td>{e.approved ? `Applied (${e.recommendedCounters})` : 'Pending'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      <ConfirmDialog
        open={clearOpen}
        title="Clear Persisted Session Log"
        message={`This removes all ${history.length} saved session observations from browser localStorage. Export PDF/CSV/JSON first if needed.`}
        confirmLabel="Clear Session Log"
        danger
        onConfirm={() => {
          clearHistory();
          setClearOpen(false);
        }}
        onCancel={() => setClearOpen(false)}
      />
    </div>
  );
};
