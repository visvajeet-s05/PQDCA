import React, { useMemo, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import {
  generateControlledQueueBenchmark,
  parseCustomQueueCsv,
  splitChronologically,
  validateCustomQueueDataset,
  type CustomQueueRecord,
  type DatasetQualityReport,
} from '../../research/datasetManager';
import {
  TimeSeriesIntervalChart,
  type IntervalSeriesPoint,
} from '../charts/InteractiveCharts';
import { MetricCard, PageHeader, Panel } from '../ui/Primitives';

const SAMPLE_CUSTOM_CSV = [
  'timestamp,cameraId,personTrackId,queueEntryTime,queueExitTime,serviceStartTime,serviceCompletionTime,counterId,regionMembership,occlusionLevel,activeCounters',
  '2026-12-01T09:00:00Z,cam_office_1,trk_01,2026-12-01T08:56:00Z,2026-12-01T09:00:00Z,2026-12-01T08:58:30Z,2026-12-01T09:00:00Z,cnt_1,waiting,0.08,2',
  '2026-12-01T09:02:00Z,cam_office_1,trk_02,2026-12-01T08:57:00Z,2026-12-01T09:02:00Z,2026-12-01T09:00:10Z,2026-12-01T09:02:00Z,cnt_2,waiting,0.14,2',
  '2026-12-01T09:04:00Z,cam_office_1,trk_03,2026-12-01T08:59:30Z,2026-12-01T09:04:00Z,2026-12-01T09:02:00Z,2026-12-01T09:04:00Z,cnt_1,waiting,0.19,2',
  '2026-12-01T09:06:00Z,cam_office_1,trk_04,2026-12-01T09:01:00Z,2026-12-01T09:06:00Z,2026-12-01T09:04:15Z,2026-12-01T09:06:00Z,cnt_1,being_served,0.11,2',
  '2026-12-01T09:08:00Z,cam_office_1,trk_05,2026-12-01T09:02:00Z,2026-12-01T09:08:00Z,2026-12-01T09:05:30Z,2026-12-01T09:08:00Z,cnt_2,waiting,0.26,2',
  '2026-12-01T09:10:00Z,cam_office_1,trk_06,2026-12-01T09:03:00Z,2026-12-01T09:10:00Z,2026-12-01T09:07:20Z,2026-12-01T09:10:00Z,cnt_1,waiting,0.31,3',
  '2026-12-01T09:12:00Z,cam_office_1,trk_07,2026-12-01T09:05:00Z,2026-12-01T09:12:00Z,2026-12-01T09:09:40Z,2026-12-01T09:12:00Z,cnt_2,waiting,0.22,3',
].join('\n');

export const DatasetManagementView: React.FC = () => {
  const [customRecords, setCustomRecords] = useState<CustomQueueRecord[]>(() =>
    parseCustomQueueCsv(SAMPLE_CUSTOM_CSV)
  );
  const [qualityReport, setQualityReport] = useState<DatasetQualityReport>(() =>
    validateCustomQueueDataset(parseCustomQueueCsv(SAMPLE_CUSTOM_CSV))
  );
  const [datasetSourceLabel, setDatasetSourceLabel] = useState(
    'Built-in schema demonstration sample (7 annotated records)'
  );
  const [simSeed, setSimSeed] = useState(2026);
  const [simOcclusion, setSimOcclusion] = useState<'low' | 'mixed' | 'high'>('mixed');
  const [simSurge, setSimSurge] = useState(true);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const benchmark = useMemo(() => {
    const raw = generateControlledQueueBenchmark({
      steps: 180,
      seed: simSeed,
      occlusionRegime: simOcclusion,
      surgeEnabled: simSurge,
    });
    const split = splitChronologically(raw, 0.65, 0.15);
    return { raw, split };
  }, [simSeed, simOcclusion, simSurge]);

  const simSeries: IntervalSeriesPoint[] = useMemo(
    () =>
      benchmark.split.test.slice(0, 24).map((r) => ({
        label: `t=${r.timestampMin}`,
        value: r.calibratedQueueCount,
        low: r.queueLow,
        high: r.queueHigh,
        secondaryValue: r.trueQueueCount,
      })),
    [benchmark]
  );

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    const text = await file.text();
    const parsed = parseCustomQueueCsv(text);
    if (parsed.length === 0) {
      setUploadError(
        `No valid CSV rows found in ${file.name}. Ensure header row matches the CSV template.`
      );
      e.target.value = '';
      return;
    }
    setCustomRecords(parsed);
    setQualityReport(validateCustomQueueDataset(parsed));
    setDatasetSourceLabel(`${file.name} (${parsed.length} rows)`);
    e.target.value = '';
  };

  const resetSampleCsv = () => {
    const parsed = parseCustomQueueCsv(SAMPLE_CUSTOM_CSV);
    setCustomRecords(parsed);
    setQualityReport(validateCustomQueueDataset(parsed));
    setDatasetSourceLabel('Built-in schema demonstration sample (7 annotated records)');
    setUploadError(null);
  };

  const downloadTemplate = () => {
    const blob = new Blob([SAMPLE_CUSTOM_CSV], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smart_pqtada_queue_dataset_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Dataset Management & Chronological Auditing"
        subtitle="Strict schema validation, duplicate/negative-duration checks, chronological 70/15/15 leakage prevention, and controlled synthetic trajectory explorer."
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={resetSampleCsv}>
              <RotateCcw size={14} /> Load Sample
            </button>
            <button type="button" className="btn-secondary" onClick={downloadTemplate}>
              <Download size={14} /> CSV Template
            </button>
            <label className="btn-primary" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Upload Queue CSV
              <input type="file" accept=".csv" style={{ display: 'none' }} onChange={handleCsvUpload} />
            </label>
          </>
        }
      />

      {uploadError && <div className="notice-box err">{uploadError}</div>}

      <Panel
        title="Custom Queue Dataset Quality Audit"
        subtitle={`Active Source: ${datasetSourceLabel}`}
      >
        <div className="kpi-grid-4" style={{ marginBottom: 14 }}>
          <MetricCard
            label="Valid / Total Rows"
            value={`${qualityReport.validRecords} / ${qualityReport.totalRecords}`}
            sub="Chronological split enforced"
          />
          <MetricCard
            label="Duplicates / Missing"
            value={`${qualityReport.duplicateCount} / ${qualityReport.missingFieldCount}`}
            sub={`Negative durations: ${qualityReport.negativeDurationCount}`}
            tone={
              qualityReport.duplicateCount > 0 || qualityReport.negativeDurationCount > 0
                ? 'warn'
                : 'ok'
            }
          />
          <MetricCard
            label="Chronological Order"
            value={qualityReport.chronologicalOrderValid ? 'Ordered' : 'Unsorted'}
            sub="No random shuffling across splits"
            tone={qualityReport.chronologicalOrderValid ? 'ok' : 'warn'}
          />
          <MetricCard
            label="Train / Cal / Test Split"
            value={`${qualityReport.trainCount} / ${qualityReport.calibrationCount} / ${qualityReport.testCount}`}
            sub="70% / 15% / 15% chronological"
          />
        </div>

        {qualityReport.warnings.length > 0 && (
          <div className="notice-box warn" style={{ marginBottom: 14 }}>
            {qualityReport.warnings.join(' · ')}
          </div>
        )}

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Camera</th>
                <th>Track ID</th>
                <th>Entry → Exit</th>
                <th>Counter</th>
                <th>Region</th>
                <th className="num">Occlusion</th>
                <th className="num">Active Ctrs</th>
              </tr>
            </thead>
            <tbody>
              {customRecords.slice(0, 12).map((r, i) => (
                <tr key={i}>
                  <td className="mono-num">{r.timestamp}</td>
                  <td>{r.cameraId}</td>
                  <td className="mono-num">{r.personTrackId}</td>
                  <td className="mono-num">
                    {r.queueEntryTime.slice(11, 19)} → {r.queueExitTime.slice(11, 19)}
                  </td>
                  <td>{r.counterId || '—'}</td>
                  <td>{r.regionMembership}</td>
                  <td className="num">{r.occlusionLevel.toFixed(2)}</td>
                  <td className="num">{r.activeCounters}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel
        title="Controlled Synthetic Queue Benchmark Explorer (Simulation Only)"
        subtitle="Discrete-event synthetic queue trajectory with partial-visibility occlusion noise"
      >
        <div className="notice-box warn" style={{ marginBottom: 14 }}>
          <strong>Simulation Scope:</strong> Explicitly synthetic benchmark trajectory. External annotated CCTV datasets
          (e.g., MOT17, ShanghaiTech) are not bundled in this workspace.
        </div>

        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 14 }}>
          <div className="field-group" style={{ minWidth: 130, marginBottom: 0 }}>
            <label className="field-label">Seed</label>
            <input
              type="number"
              className="input-control mono-num"
              value={simSeed}
              onChange={(e) => setSimSeed(Number(e.target.value) || 2026)}
            />
          </div>
          <div className="field-group" style={{ minWidth: 170, marginBottom: 0 }}>
            <label className="field-label">Occlusion Regime</label>
            <select
              className="select-control"
              value={simOcclusion}
              onChange={(e) => setSimOcclusion(e.target.value as 'low' | 'mixed' | 'high')}
            >
              <option value="low">Low Occlusion</option>
              <option value="mixed">Mixed Occlusion</option>
              <option value="high">High Occlusion</option>
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
              <input
                type="checkbox"
                checked={simSurge}
                onChange={(e) => setSimSurge(e.target.checked)}
              />
              <span>Include Rush-Hour Arrival Surge</span>
            </label>
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <TimeSeriesIntervalChart
            points={simSeries}
            yLabel="Queue Length"
            primaryName="Calibrated Count"
            secondaryName="True Ground-Truth Q"
            height={210}
          />
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 10 }}>
          Chronological Split: Train <span className="mono-num">{benchmark.split.train.length}</span>
          {' · '}Calibration <span className="mono-num">{benchmark.split.calibration.length}</span>
          {' · '}Test <span className="mono-num">{benchmark.split.test.length}</span>
          {' · '}Showing first 12 test-horizon samples
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th className="num">t (min)</th>
                <th className="num">True Q</th>
                <th className="num">Observed Q</th>
                <th className="num">Calibrated [Low, High]</th>
                <th className="num">λ (/min)</th>
                <th className="num">Counters</th>
                <th className="num">Occlusion</th>
                <th className="num">True Wait (min)</th>
                <th className="num">+15m Wait</th>
              </tr>
            </thead>
            <tbody>
              {benchmark.split.test.slice(0, 12).map((row) => (
                <tr key={row.timestampMin}>
                  <td className="num">{row.timestampMin}</td>
                  <td className="num">{row.trueQueueCount}</td>
                  <td className="num">{row.observedQueueCount}</td>
                  <td className="num">
                    {row.calibratedQueueCount.toFixed(1)} [{row.queueLow}, {row.queueHigh}]
                  </td>
                  <td className="num">{row.arrivalRatePerMin.toFixed(2)}</td>
                  <td className="num">{row.activeCounters}</td>
                  <td className="num">{row.occlusionLevel.toFixed(2)}</td>
                  <td className="num">{row.trueWaitTimeMin.toFixed(2)}</td>
                  <td className="num">{(row.futureWait15m ?? row.trueWaitTimeMin).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
};
