import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CameraConfigRecord,
  OperationalEventRecord,
  PersistedObservationRow,
  UnifiedTrackedEntity,
} from '../shared/operationalContract';
import { DEFAULT_ROI_CONFIG, type QueueROIConfig } from '../src/core/queueRoi';
import { DEFAULT_OPERATIONAL_INPUTS, type OperationalInputs } from '../src/research/operationalConfig';

export interface AuditLogRow {
  id: string;
  timestampIso: string;
  actorRole: string;
  action: string;
  target: string;
  detail: Record<string, unknown>;
}

export interface ModelVersionRow {
  id: string;
  name: string;
  version: string;
  stage: 'vision' | 'tracking' | 'prediction' | 'calibration';
  metrics: Record<string, string | number>;
  active: boolean;
  updatedAtIso: string;
}

export interface ExperimentRunRow {
  id: string;
  timestampIso: string;
  datasetVersion: string;
  modelVersion: string;
  seed: string;
  hardware: string;
  status: 'completed' | 'failed';
  summary: Record<string, string | number>;
}

export function maskStreamCredentials(rawUrl: string): {
  maskedUrl: string;
  hasCredentials: boolean;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { maskedUrl: '', hasCredentials: false };
  try {
    const parsed = new URL(trimmed);
    const hasCreds = Boolean(parsed.username || parsed.password);
    if (hasCreds) {
      parsed.username = '***';
      parsed.password = '***';
    }
    return { maskedUrl: parsed.toString(), hasCredentials: hasCreds };
  } catch {
    return { maskedUrl: trimmed, hasCredentials: false };
  }
}

export class SmartPqtadaDatabase {
  private db: DatabaseSync;
  public readonly dbPath: string;

  constructor(customPath?: string) {
    const resolved =
      customPath ??
      process.env.SMART_PQTADA_DB_PATH ??
      path.resolve(process.cwd(), 'data', 'smart_pqtada.db');
    this.dbPath = resolved;

    if (resolved !== ':memory:') {
      const dir = path.dirname(resolved);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.db = new DatabaseSync(resolved);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.seedDefaults();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cameras (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        source_type TEXT NOT NULL,
        masked_url TEXT NOT NULL,
        has_credentials INTEGER NOT NULL DEFAULT 0,
        resolution TEXT NOT NULL,
        status TEXT NOT NULL,
        roi_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS runtime_config (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS queue_states (
        id TEXT PRIMARY KEY,
        seq INTEGER NOT NULL,
        camera_id TEXT NOT NULL,
        timestamp_iso TEXT NOT NULL,
        source_name TEXT NOT NULL,
        mode TEXT NOT NULL,
        queue_type TEXT NOT NULL,
        raw_visible INTEGER NOT NULL,
        waiting_count INTEGER NOT NULL,
        being_served_count INTEGER NOT NULL,
        calibrated_count REAL NOT NULL,
        interval_low INTEGER NOT NULL,
        interval_high INTEGER NOT NULL,
        reliability_score REAL NOT NULL,
        visibility_condition TEXT NOT NULL,
        wait_time_min REAL NOT NULL,
        arrival_rate REAL NOT NULL,
        departure_rate REAL NOT NULL,
        policy_tier TEXT NOT NULL,
        decision_title TEXT NOT NULL,
        recommended_counters INTEGER NOT NULL,
        approved INTEGER NOT NULL DEFAULT 0,
        inference_ms REAL NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_queue_states_time ON queue_states(timestamp_iso DESC);
      CREATE INDEX IF NOT EXISTS idx_queue_states_cam ON queue_states(camera_id, seq DESC);

      CREATE TABLE IF NOT EXISTS queue_events (
        id TEXT PRIMARY KEY,
        seq INTEGER NOT NULL,
        camera_id TEXT NOT NULL,
        timestamp_iso TEXT NOT NULL,
        category TEXT NOT NULL,
        severity TEXT NOT NULL,
        title TEXT NOT NULL,
        detail TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_queue_events_time ON queue_events(timestamp_iso DESC);

      CREATE TABLE IF NOT EXISTS tracking_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        seq INTEGER NOT NULL,
        camera_id TEXT NOT NULL,
        timestamp_iso TEXT NOT NULL,
        track_count INTEGER NOT NULL,
        tracks_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tracking_time ON tracking_snapshots(timestamp_iso DESC);

      CREATE TABLE IF NOT EXISTS service_events (
        id TEXT PRIMARY KEY,
        camera_id TEXT NOT NULL,
        counter_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        timestamp_iso TEXT NOT NULL,
        dwell_sec REAL NOT NULL,
        metadata_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS predictions (
        id TEXT PRIMARY KEY,
        seq INTEGER NOT NULL,
        camera_id TEXT NOT NULL,
        timestamp_iso TEXT NOT NULL,
        model_version TEXT NOT NULL,
        wait_min REAL NOT NULL,
        wait_low REAL NOT NULL,
        wait_high REAL NOT NULL,
        horizons_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS recommendations (
        id TEXT PRIMARY KEY,
        seq INTEGER NOT NULL,
        camera_id TEXT NOT NULL,
        timestamp_iso TEXT NOT NULL,
        current_counters INTEGER NOT NULL,
        recommended_counters INTEGER NOT NULL,
        policy_tier TEXT NOT NULL,
        action_title TEXT NOT NULL,
        status TEXT NOT NULL,
        operator_note TEXT NOT NULL,
        decided_at TEXT
      );

      CREATE TABLE IF NOT EXISTS model_versions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        version TEXT NOT NULL,
        stage TEXT NOT NULL,
        metrics_json TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS experiments (
        id TEXT PRIMARY KEY,
        timestamp_iso TEXT NOT NULL,
        dataset_version TEXT NOT NULL,
        model_version TEXT NOT NULL,
        seed TEXT NOT NULL,
        hardware TEXT NOT NULL,
        status TEXT NOT NULL,
        summary_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        timestamp_iso TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        detail_json TEXT NOT NULL
      );
    `);
  }

  private seedDefaults(): void {
    const now = new Date().toISOString();
    const roiJson = JSON.stringify(DEFAULT_ROI_CONFIG);

    const camCount = (
      this.db.prepare('SELECT COUNT(*) as c FROM cameras').get() as { c: number }
    ).c;

    if (camCount === 0) {
      const insertCam = this.db.prepare(`
        INSERT INTO cameras (id, name, source_type, masked_url, has_credentials, resolution, status, roi_json, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const defaultCams: Array<[string, string, string, string, string]> = [
        ['cam-webcam-1', 'Local Operator Webcam', 'WEBCAM', 'device://default', '640x480'],
        ['cam-data-college-rush', 'Workspace Feed: College Queue Rush', 'WORKSPACE_VIDEO', '/data/college_queue_rush.mp4', '640x360'],
        ['cam-data-college-mod', 'Workspace Feed: College Moderate Queue', 'WORKSPACE_VIDEO', '/data/college_moderate_queue.mp4', '640x360'],
        ['cam-data-hospital', 'Workspace Feed: Hospital Queue Violations', 'WORKSPACE_VIDEO', '/data/hospital_queue_violations.mp4', '640x360'],
        ['cam-data-railway', 'Workspace Feed: Railway Peak Crowd', 'WORKSPACE_VIDEO', '/data/railway_peak_crowd.mp4', '640x360'],
        ['cam-data-supermarket', 'Workspace Feed: Supermarket Fast Flow', 'WORKSPACE_VIDEO', '/data/supermarket_fast_flow.mp4', '640x360'],
      ];

      for (const [id, name, sourceType, url, res] of defaultCams) {
        insertCam.run(id, name, sourceType, url, 0, res, 'standby', roiJson, now);
      }
    }

    const opsRow = this.db
      .prepare('SELECT value_json FROM runtime_config WHERE key = ?')
      .get('ops_inputs') as { value_json: string } | undefined;
    if (!opsRow) {
      this.db
        .prepare('INSERT INTO runtime_config (key, value_json, updated_at) VALUES (?, ?, ?)')
        .run('ops_inputs', JSON.stringify(DEFAULT_OPERATIONAL_INPUTS['College Office']), now);
    }

    const modelCount = (
      this.db.prepare('SELECT COUNT(*) as c FROM model_versions').get() as { c: number }
    ).c;
    if (modelCount === 0) {
      const insertModel = this.db.prepare(`
        INSERT INTO model_versions (id, name, version, stage, metrics_json, active, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      insertModel.run(
        'vision-cocossd-lite',
        'COCO-SSD lite_mobilenet_v2',
        '2.2.3',
        'vision',
        JSON.stringify({ confFloor: 0.2, highThresh: 0.3, runtime: 'TF.js WebGL/CPU' }),
        1,
        now
      );
      insertModel.run(
        'vision-cocossd-full',
        'COCO-SSD mobilenet_v2',
        '2.2.3',
        'vision',
        JSON.stringify({ confFloor: 0.2, highThresh: 0.3, runtime: 'TF.js WebGL/CPU' }),
        0,
        now
      );
      insertModel.run(
        'tracker-bytetrack',
        'Two-Stage ByteTrack + Queue ROI',
        '2.0.0',
        'tracking',
        JSON.stringify({ stage1: 0.48, stage2Floor: 0.2, maxLostFrames: 18 }),
        1,
        now
      );
      insertModel.run(
        'predictor-hybrid-nexcp',
        'Hybrid M/M/c + Ridge + GBDT + NEX-CP',
        '2.0.0',
        'prediction',
        JSON.stringify({ features: 10, trees: 24, nominalCoverage: 0.9, decay: 0.985 }),
        1,
        now
      );
    }
  }

  getOpsInputs(): OperationalInputs {
    const row = this.db
      .prepare('SELECT value_json FROM runtime_config WHERE key = ?')
      .get('ops_inputs') as { value_json: string } | undefined;
    if (!row) return { ...DEFAULT_OPERATIONAL_INPUTS['College Office'] };
    return JSON.parse(row.value_json) as OperationalInputs;
  }

  saveOpsInputs(ops: OperationalInputs): void {
    this.db
      .prepare(
        `INSERT INTO runtime_config (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run('ops_inputs', JSON.stringify(ops), new Date().toISOString());
  }

  getActiveCameraId(): string {
    const row = this.db
      .prepare('SELECT value_json FROM runtime_config WHERE key = ?')
      .get('active_camera_id') as { value_json: string } | undefined;
    return row ? (JSON.parse(row.value_json) as string) : 'cam-data-college-rush';
  }

  setActiveCameraId(cameraId: string): void {
    this.db
      .prepare(
        `INSERT INTO runtime_config (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
      )
      .run('active_camera_id', JSON.stringify(cameraId), new Date().toISOString());
  }

  listCameras(): CameraConfigRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM cameras ORDER BY id ASC')
      .all() as Array<{
      id: string;
      name: string;
      source_type: CameraConfigRecord['sourceType'];
      masked_url: string;
      has_credentials: number;
      resolution: string;
      status: CameraConfigRecord['status'];
      roi_json: string;
      updated_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sourceType: r.source_type,
      maskedUrl: r.masked_url,
      hasCredentials: Boolean(r.has_credentials),
      resolution: r.resolution,
      status: r.status,
      roiConfig: JSON.parse(r.roi_json) as QueueROIConfig,
      updatedAtIso: r.updated_at,
    }));
  }

  getCamera(cameraId: string): CameraConfigRecord | null {
    const r = this.db
      .prepare('SELECT * FROM cameras WHERE id = ?')
      .get(cameraId) as
      | {
          id: string;
          name: string;
          source_type: CameraConfigRecord['sourceType'];
          masked_url: string;
          has_credentials: number;
          resolution: string;
          status: CameraConfigRecord['status'];
          roi_json: string;
          updated_at: string;
        }
      | undefined;

    if (!r) return null;
    return {
      id: r.id,
      name: r.name,
      sourceType: r.source_type,
      maskedUrl: r.masked_url,
      hasCredentials: Boolean(r.has_credentials),
      resolution: r.resolution,
      status: r.status,
      roiConfig: JSON.parse(r.roi_json) as QueueROIConfig,
      updatedAtIso: r.updated_at,
    };
  }

  upsertCamera(params: {
    id: string;
    name: string;
    sourceType: CameraConfigRecord['sourceType'];
    rawUrl: string;
    resolution: string;
    status: CameraConfigRecord['status'];
    roiConfig: QueueROIConfig;
  }): CameraConfigRecord {
    const { maskedUrl, hasCredentials } = maskStreamCredentials(params.rawUrl);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO cameras (id, name, source_type, masked_url, has_credentials, resolution, status, roi_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           source_type = excluded.source_type,
           masked_url = excluded.masked_url,
           has_credentials = excluded.has_credentials,
           resolution = excluded.resolution,
           status = excluded.status,
           roi_json = excluded.roi_json,
           updated_at = excluded.updated_at`
      )
      .run(
        params.id,
        params.name,
        params.sourceType,
        maskedUrl,
        hasCredentials ? 1 : 0,
        params.resolution,
        params.status,
        JSON.stringify(params.roiConfig),
        now
      );

    return {
      id: params.id,
      name: params.name,
      sourceType: params.sourceType,
      maskedUrl,
      hasCredentials,
      resolution: params.resolution,
      status: params.status,
      roiConfig: params.roiConfig,
      updatedAtIso: now,
    };
  }

  updateCameraRoi(cameraId: string, roiConfig: QueueROIConfig): void {
    this.db
      .prepare('UPDATE cameras SET roi_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(roiConfig), new Date().toISOString(), cameraId);
  }

  updateCameraRuntimeMeta(
    cameraId: string,
    status: CameraConfigRecord['status'],
    resolution?: string
  ): void {
    if (resolution) {
      this.db
        .prepare('UPDATE cameras SET status = ?, resolution = ?, updated_at = ? WHERE id = ?')
        .run(status, resolution, new Date().toISOString(), cameraId);
    } else {
      this.db
        .prepare('UPDATE cameras SET status = ?, updated_at = ? WHERE id = ?')
        .run(status, new Date().toISOString(), cameraId);
    }
  }

  insertObservation(row: PersistedObservationRow): void {
    this.db
      .prepare(
        `INSERT INTO queue_states (
          id, seq, camera_id, timestamp_iso, source_name, mode, queue_type,
          raw_visible, waiting_count, being_served_count, calibrated_count,
          interval_low, interval_high, reliability_score, visibility_condition,
          wait_time_min, arrival_rate, departure_rate, policy_tier, decision_title,
          recommended_counters, approved, inference_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        row.id,
        row.seq,
        row.cameraId,
        row.timestampIso,
        row.sourceName,
        row.mode,
        row.queueType,
        row.rawVisible,
        row.waitingCount,
        row.beingServedCount,
        row.calibratedCount,
        row.intervalLow,
        row.intervalHigh,
        row.reliabilityScore,
        row.visibilityCondition,
        row.waitTimeMin,
        row.arrivalRatePerMin,
        row.departureRatePerMin,
        row.policyTier,
        row.decisionTitle,
        row.recommendedCounters,
        row.approved ? 1 : 0,
        row.inferenceMs
      );
  }

  listObservations(limit = 200, cameraId?: string): PersistedObservationRow[] {
    const safeLimit = Math.max(1, Math.min(1000, limit));
    const rows = (
      cameraId
        ? this.db
            .prepare(
              'SELECT * FROM queue_states WHERE camera_id = ? ORDER BY timestamp_iso DESC LIMIT ?'
            )
            .all(cameraId, safeLimit)
        : this.db
            .prepare('SELECT * FROM queue_states ORDER BY timestamp_iso DESC LIMIT ?')
            .all(safeLimit)
    ) as Array<{
      id: string;
      seq: number;
      camera_id: string;
      timestamp_iso: string;
      source_name: string;
      mode: PersistedObservationRow['mode'];
      queue_type: string;
      raw_visible: number;
      waiting_count: number;
      being_served_count: number;
      calibrated_count: number;
      interval_low: number;
      interval_high: number;
      reliability_score: number;
      visibility_condition: string;
      wait_time_min: number;
      arrival_rate: number;
      departure_rate: number;
      policy_tier: string;
      decision_title: string;
      recommended_counters: number;
      approved: number;
      inference_ms: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      seq: r.seq,
      cameraId: r.camera_id,
      timestampIso: r.timestamp_iso,
      sourceName: r.source_name,
      mode: r.mode,
      queueType: r.queue_type,
      rawVisible: r.raw_visible,
      waitingCount: r.waiting_count,
      beingServedCount: r.being_served_count,
      calibratedCount: r.calibrated_count,
      intervalLow: r.interval_low,
      intervalHigh: r.interval_high,
      reliabilityScore: r.reliability_score,
      visibilityCondition: r.visibility_condition,
      waitTimeMin: r.wait_time_min,
      arrivalRatePerMin: r.arrival_rate,
      departureRatePerMin: r.departure_rate,
      policyTier: r.policy_tier,
      decisionTitle: r.decision_title,
      recommendedCounters: r.recommended_counters,
      approved: Boolean(r.approved),
      inferenceMs: r.inference_ms,
    }));
  }

  clearObservations(): void {
    this.db.exec('DELETE FROM queue_states; DELETE FROM tracking_snapshots;');
  }

  insertEvent(ev: OperationalEventRecord): void {
    this.db
      .prepare(
        `INSERT INTO queue_events (id, seq, camera_id, timestamp_iso, category, severity, title, detail)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        ev.id,
        ev.seq,
        ev.cameraId,
        ev.timestampIso,
        ev.category,
        ev.severity,
        ev.title,
        ev.detail
      );
  }

  listEvents(limit = 80): OperationalEventRecord[] {
    const safeLimit = Math.max(1, Math.min(500, limit));
    const rows = this.db
      .prepare('SELECT * FROM queue_events ORDER BY timestamp_iso DESC, seq DESC LIMIT ?')
      .all(safeLimit) as Array<{
      id: string;
      seq: number;
      camera_id: string;
      timestamp_iso: string;
      category: OperationalEventRecord['category'];
      severity: OperationalEventRecord['severity'];
      title: string;
      detail: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      seq: r.seq,
      cameraId: r.camera_id,
      timestampIso: r.timestamp_iso,
      category: r.category,
      severity: r.severity,
      title: r.title,
      detail: r.detail,
    }));
  }

  insertTrackingSnapshot(
    seq: number,
    cameraId: string,
    timestampIso: string,
    tracks: UnifiedTrackedEntity[]
  ): void {
    this.db
      .prepare(
        `INSERT INTO tracking_snapshots (seq, camera_id, timestamp_iso, track_count, tracks_json)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(seq, cameraId, timestampIso, tracks.length, JSON.stringify(tracks));
    // Privacy retention cap: keep only latest 500 anonymous track snapshots
    this.db
      .prepare(
        `DELETE FROM tracking_snapshots
         WHERE id NOT IN (SELECT id FROM tracking_snapshots ORDER BY id DESC LIMIT 500)`
      )
      .run();
  }

  insertServiceEvent(params: {
    id: string;
    cameraId: string;
    counterId: string;
    eventType: 'entry' | 'service_start' | 'service_completion';
    timestampIso: string;
    dwellSec: number;
    metadata?: Record<string, unknown>;
  }): void {
    this.db
      .prepare(
        `INSERT INTO service_events (id, camera_id, counter_id, event_type, timestamp_iso, dwell_sec, metadata_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.id,
        params.cameraId,
        params.counterId,
        params.eventType,
        params.timestampIso,
        params.dwellSec,
        JSON.stringify(params.metadata ?? {})
      );
  }

  insertPrediction(params: {
    id: string;
    seq: number;
    cameraId: string;
    timestampIso: string;
    modelVersion: string;
    waitMin: number;
    waitLow: number;
    waitHigh: number;
    horizons: unknown;
  }): void {
    this.db
      .prepare(
        `INSERT INTO predictions (id, seq, camera_id, timestamp_iso, model_version, wait_min, wait_low, wait_high, horizons_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.id,
        params.seq,
        params.cameraId,
        params.timestampIso,
        params.modelVersion,
        params.waitMin,
        params.waitLow,
        params.waitHigh,
        JSON.stringify(params.horizons)
      );
  }

  insertRecommendation(params: {
    id: string;
    seq: number;
    cameraId: string;
    timestampIso: string;
    currentCounters: number;
    recommendedCounters: number;
    policyTier: string;
    actionTitle: string;
    status: 'pending' | 'approved' | 'rejected' | 'modified';
  }): void {
    this.db
      .prepare(
        `INSERT INTO recommendations (id, seq, camera_id, timestamp_iso, current_counters, recommended_counters, policy_tier, action_title, status, operator_note, decided_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
      )
      .run(
        params.id,
        params.seq,
        params.cameraId,
        params.timestampIso,
        params.currentCounters,
        params.recommendedCounters,
        params.policyTier,
        params.actionTitle,
        params.status,
        ''
      );
  }

  decideRecommendation(params: {
    id: string;
    status: 'approved' | 'rejected' | 'modified';
    note: string;
    finalCounters: number;
  }): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE recommendations SET status = ?, operator_note = ?, recommended_counters = ?, decided_at = ?
         WHERE id = ?`
      )
      .run(params.status, params.note, params.finalCounters, now, params.id);

    if (params.status === 'approved' || params.status === 'modified') {
      this.db
        .prepare(
          `UPDATE queue_states SET approved = 1, recommended_counters = ?
           WHERE id = (SELECT id FROM queue_states ORDER BY timestamp_iso DESC LIMIT 1)`
        )
        .run(params.finalCounters);
    }
  }

  listModelVersions(): ModelVersionRow[] {
    const rows = this.db
      .prepare('SELECT * FROM model_versions ORDER BY stage ASC, name ASC')
      .all() as Array<{
      id: string;
      name: string;
      version: string;
      stage: ModelVersionRow['stage'];
      metrics_json: string;
      active: number;
      updated_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      version: r.version,
      stage: r.stage,
      metrics: JSON.parse(r.metrics_json) as Record<string, string | number>,
      active: Boolean(r.active),
      updatedAtIso: r.updated_at,
    }));
  }

  setActiveVisionModel(modelId: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(`UPDATE model_versions SET active = CASE WHEN id = ? THEN 1 ELSE 0 END, updated_at = ? WHERE stage = 'vision'`)
      .run(modelId, now);
  }

  insertExperimentRun(run: ExperimentRunRow): void {
    this.db
      .prepare(
        `INSERT INTO experiments (id, timestamp_iso, dataset_version, model_version, seed, hardware, status, summary_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        run.id,
        run.timestampIso,
        run.datasetVersion,
        run.modelVersion,
        run.seed,
        run.hardware,
        run.status,
        JSON.stringify(run.summary)
      );
  }

  listExperimentRuns(limit = 20): ExperimentRunRow[] {
    const rows = this.db
      .prepare('SELECT * FROM experiments ORDER BY timestamp_iso DESC LIMIT ?')
      .all(limit) as Array<{
      id: string;
      timestamp_iso: string;
      dataset_version: string;
      model_version: string;
      seed: string;
      hardware: string;
      status: ExperimentRunRow['status'];
      summary_json: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      timestampIso: r.timestamp_iso,
      datasetVersion: r.dataset_version,
      modelVersion: r.model_version,
      seed: r.seed,
      hardware: r.hardware,
      status: r.status,
      summary: JSON.parse(r.summary_json) as Record<string, string | number>,
    }));
  }

  insertAuditLog(log: AuditLogRow): void {
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, timestamp_iso, actor_role, action, target, detail_json)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        log.id,
        log.timestampIso,
        log.actorRole,
        log.action,
        log.target,
        JSON.stringify(log.detail)
      );
  }

  listAuditLogs(limit = 50): AuditLogRow[] {
    const rows = this.db
      .prepare('SELECT * FROM audit_logs ORDER BY timestamp_iso DESC LIMIT ?')
      .all(limit) as Array<{
      id: string;
      timestamp_iso: string;
      actor_role: string;
      action: string;
      target: string;
      detail_json: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      timestampIso: r.timestamp_iso,
      actorRole: r.actor_role,
      action: r.action,
      target: r.target,
      detail: JSON.parse(r.detail_json) as Record<string, unknown>,
    }));
  }

  close(): void {
    this.db.close();
  }
}
