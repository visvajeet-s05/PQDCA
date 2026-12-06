import React from 'react';

export interface SessionHistoryEntry {
  id: string;
  timestampIso: string;
  sourceName: string;
  mode: 'Image' | 'Video' | 'Live Camera';
  queueType: string;
  rawVisible: number;
  waitingCount: number;
  calibratedCount: number;
  intervalLow: number;
  intervalHigh: number;
  reliabilityScore: number;
  visibilityCondition: string;
  waitTimeMin: number;
  policyTier: string;
  decisionTitle: string;
  recommendedCounters: number;
  approved: boolean;
  inferenceMs: number;
}

interface HistoryViewProps {
  entries: SessionHistoryEntry[];
  onClearHistory: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  entries,
  onClearHistory,
}) => {
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smart_pqtada_session_history.json';
    a.click();
    URL.revokeObjectURL(url);
  };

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
    const rows = entries.map((e) =>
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
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smart_pqtada_session_history.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportMarkdown = () => {
    const lines = [
      '# Smart-PQTADA 2.0 Session Audit Report',
      '',
      `Total Observations: ${entries.length}`,
      '',
      '| Time | Source | Mode | Queue | Calibrated [Low,High] | Wait (min) | Reliability | Policy | Decision |',
      '|---|---|---|---|---|---|---|---|---|',
      ...entries.map(
        (e) =>
          `| ${e.timestampIso} | ${e.sourceName} | ${e.mode} | ${e.queueType} | ${e.calibratedCount.toFixed(1)} [${e.intervalLow},${e.intervalHigh}] | ${e.waitTimeMin.toFixed(1)} | ${Math.round(e.reliabilityScore * 100)}% (${e.visibilityCondition}) | ${e.policyTier} | ${e.decisionTitle} |`
      ),
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smart_pqtada_session_report.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header">
        <div>
          <h1>Session History &amp; Audit Reports</h1>
          <p>
            Chronological log of all analyzed images, videos, and live camera snapshots
            recorded during this session.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={exportCsv}
            disabled={entries.length === 0}
          >
            Export CSV
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={exportMarkdown}
            disabled={entries.length === 0}
          >
            Export Markdown
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={exportJson}
            disabled={entries.length === 0}
          >
            Export JSON
          </button>
          {entries.length > 0 && (
            <button type="button" className="btn-secondary" onClick={onClearHistory}>
              Clear Log
            </button>
          )}
        </div>
      </div>

      <div className="surface-card">
        <div className="section-title">Observation &amp; Decision Audit Log</div>
        {entries.length === 0 ? (
          <div className="notice-box">
            No observations recorded yet. Analyze an image, video, or live camera feed to populate
            session history.
          </div>
        ) : (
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
                  <th className="num">Wait (min)</th>
                  <th className="num">Reliability</th>
                  <th>Policy</th>
                  <th>Recommendation</th>
                  <th>Approval</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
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
                    <td className="num">{e.waitTimeMin.toFixed(1)}</td>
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
        )}
      </div>
    </div>
  );
};
