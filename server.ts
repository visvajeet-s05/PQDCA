import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  FrameIngestionPayload,
  OperatorRole,
  SourceType,
} from './shared/operationalContract.ts';
import { SmartPqtadaDatabase } from './server/database.ts';
import { createGeminiRouter } from './server/geminiRoutes.ts';
import {
  AuthorizationError,
  OperationalEngine,
  ValidationError,
} from './server/operationalEngine.ts';
import { RealtimeHub } from './server/realtimeHub.ts';

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function parseActorRole(req: Request): OperatorRole {
  const raw = (
    req.header('x-operator-role') ||
    (typeof req.body?.actorRole === 'string' ? req.body.actorRole : '') ||
    'admin'
  )
    .trim()
    .toLowerCase();
  if (
    raw === 'viewer' ||
    raw === 'operator' ||
    raw === 'supervisor' ||
    raw === 'admin'
  ) {
    return raw;
  }
  return 'viewer';
}

function csvEscape(v: string | number | boolean): string {
  const s = String(v);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function handleApiError(res: Response, err: unknown): void {
  if (err instanceof AuthorizationError) {
    res.status(403).json({ error: err.message });
    return;
  }
  if (err instanceof ValidationError) {
    res.status(400).json({ error: err.message });
    return;
  }
  res.status(500).json({
    error: err instanceof Error ? err.message : 'Internal server error',
  });
}

export interface RunningAppServer {
  app: express.Express;
  httpServer: http.Server;
  db: SmartPqtadaDatabase;
  engine: OperationalEngine;
  hub: RealtimeHub;
  port: number;
  close: () => Promise<void>;
}

export async function startAppServer(options?: {
  port?: number;
  host?: string;
  dbPath?: string;
  disableVite?: boolean;
}): Promise<RunningAppServer> {
  const PORT = options?.port ?? Number(getArg('--port') || process.env.PORT || '3000');
  const HOST = options?.host ?? getArg('--host') || process.env.HOST || '0.0.0.0';

  const db = new SmartPqtadaDatabase(options?.dbPath);
  const engine = new OperationalEngine(db);

  const app = express();
  app.use('/api/gemini', createGeminiRouter());
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const st = engine.getCurrentState();
    res.json({
      status: 'ok',
      dbConnected: st.systemHealth.dbConnected,
      dbPath: db.dbPath === ':memory:' ? ':memory:' : path.basename(db.dbPath),
      wsClients: st.systemHealth.wsClients,
      sequenceNumber: st.sequenceNumber,
      freshnessMs: st.freshnessMs,
      isStale: st.systemHealth.isStale,
      uptimeSec: st.systemHealth.serverUptimeSec,
      memoryRssMb: st.systemHealth.memoryRssMb,
      cpuLoad1m: st.systemHealth.cpuLoad1m,
      activeDetectorModel: st.systemHealth.activeDetectorModel,
      activePredictorModel: st.systemHealth.activePredictorModel,
    });
  });

  app.get('/api/config', (_req: Request, res: Response) => {
    res.json({
      APP_TITLE: process.env.APP_TITLE || 'Smart Public Queue Traffic Analyzer',
      APP_DESCRIPTION:
        process.env.APP_DESCRIPTION ||
        'An Uncertainty-Aware Vision-Based Framework for Predictive Queue State Estimation and Adaptive Service Allocation',
      YOLO_INPUT_SIZE: Number(process.env.YOLO_INPUT_SIZE || '416'),
      YOLO_CONFIDENCE: Number(process.env.YOLO_CONFIDENCE || '0.3'),
      YOLO_NMS_THRESHOLD: Number(process.env.YOLO_NMS_THRESHOLD || '0.4'),
      DETECTION_SCALE_THRESHOLD: Number(
        process.env.DETECTION_SCALE_THRESHOLD || '1600'
      ),
      DETECTION_WIN_STRIDE: Number(process.env.DETECTION_WIN_STRIDE || '8'),
      DETECTION_PADDING: Number(process.env.DETECTION_PADDING || '4'),
      DETECTION_SCALE_FACTOR: Number(
        process.env.DETECTION_SCALE_FACTOR || '1.05'
      ),
      MIN_DISTANCE_THRESHOLD: Number(
        process.env.MIN_DISTANCE_THRESHOLD || '100'
      ),
      HEATMAP_GAUSSIAN_SIGMA: Number(process.env.HEATMAP_GAUSSIAN_SIGMA || '50'),
      VIDEO_SAMPLE_INTERVAL: Number(process.env.VIDEO_SAMPLE_INTERVAL || '10'),
      ENABLE_ANALYTICS_DEFAULT:
        (process.env.ENABLE_ANALYTICS_DEFAULT || 'true').toLowerCase() === 'true',
    });
  });

  const httpServer = http.createServer(app);
  const hub = new RealtimeHub(httpServer, engine);

  app.get('/api/state', (_req: Request, res: Response) => {
    res.json({
      state: engine.getCurrentState(),
      events: engine.listEvents(60),
      cameras: engine.listCameras(),
      history: engine.listHistory(200),
    });
  });

  app.get('/api/cameras', (_req: Request, res: Response) => {
    res.json({
      cameras: engine.listCameras(),
      activeCameraId: engine.getCurrentState().cameraId,
    });
  });

  app.post('/api/cameras', (req: Request, res: Response) => {
    try {
      const actorRole = parseActorRole(req);
      const { id, name, sourceType, rawUrl, resolution } = req.body as {
        id?: string;
        name: string;
        sourceType: SourceType;
        rawUrl: string;
        resolution?: string;
      };
      const result = engine.registerCamera(
        { id, name, sourceType, rawUrl, resolution },
        actorRole
      );
      hub.broadcastCameras(result.cameras);
      res.status(201).json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/cameras/:id/select', (req: Request, res: Response) => {
    try {
      const actorRole = parseActorRole(req);
      const camId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const result = engine.selectCamera(camId, actorRole);
      hub.broadcastCameras(result.cameras);
      hub.broadcastStateUpdate(result.state);
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/cameras/probe', async (req: Request, res: Response) => {
    try {
      const { rawUrl } = req.body as { rawUrl: string };
      const probe = await engine.probeCameraStream(rawUrl || '');
      res.json(probe);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.put('/api/regions', (req: Request, res: Response) => {
    try {
      const actorRole = parseActorRole(req);
      const { cameraId, roiConfig } = req.body;
      const targetCam = cameraId || engine.getCurrentState().cameraId;
      const result = engine.applyRoiUpdate(targetCam, roiConfig, actorRole);
      hub.broadcastStateUpdate(result.state, [result.event]);
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/frames/ingest', (req: Request, res: Response) => {
    try {
      const payload = req.body as FrameIngestionPayload;
      const result = engine.ingestFrame(payload);
      hub.broadcastStateUpdate(
        result.state,
        result.newEvents,
        result.newObservation
      );
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/snapshots', (req: Request, res: Response) => {
    try {
      const { sourceName, sourceType } = req.body as {
        sourceName?: string;
        sourceType?: SourceType;
      };
      const row = engine.saveCurrentSnapshot(sourceName, sourceType);
      const state = engine.getCurrentState();
      hub.broadcastStateUpdate(state, [], row);
      res.status(201).json({ observation: row, state });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.put('/api/ops-config', (req: Request, res: Response) => {
    try {
      const actorRole = parseActorRole(req);
      const result = engine.applyOpsUpdate(req.body.ops ?? req.body, actorRole);
      hub.broadcastStateUpdate(result.state, [result.event]);
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.post('/api/recommendations/:id/decision', (req: Request, res: Response) => {
    try {
      const actorRole = parseActorRole(req);
      const recId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      const { action, targetCounters, note } = req.body as {
        action: 'approve' | 'modify' | 'reject';
        targetCounters?: number;
        note?: string;
      };
      const result = engine.applyRecommendationDecision({
        recommendationId: recId,
        action,
        targetCounters,
        note,
        actorRole,
      });
      hub.broadcastStateUpdate(result.state, [result.event]);
      res.json(result);
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/history', (req: Request, res: Response) => {
    const limit = Number(req.query.limit || '200');
    const cameraId =
      typeof req.query.cameraId === 'string' && req.query.cameraId !== 'all'
        ? req.query.cameraId
        : undefined;
    res.json({ history: engine.listHistory(limit, cameraId) });
  });

  app.delete('/api/history', (req: Request, res: Response) => {
    try {
      const actorRole = parseActorRole(req);
      engine.clearHistory(actorRole);
      res.json({ cleared: true });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/history/export.csv', (req: Request, res: Response) => {
    const cameraId =
      typeof req.query.cameraId === 'string' && req.query.cameraId !== 'all'
        ? req.query.cameraId
        : undefined;
    const rows = engine.listHistory(1000, cameraId);
    const header = [
      'id',
      'seq',
      'cameraId',
      'timestampIso',
      'sourceName',
      'mode',
      'queueType',
      'rawVisible',
      'waitingCount',
      'beingServedCount',
      'calibratedCount',
      'intervalLow',
      'intervalHigh',
      'reliabilityScore',
      'visibilityCondition',
      'waitTimeMin',
      'arrivalRatePerMin',
      'departureRatePerMin',
      'policyTier',
      'decisionTitle',
      'recommendedCounters',
      'approved',
      'inferenceMs',
    ];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.seq,
          r.cameraId,
          r.timestampIso,
          r.sourceName,
          r.mode,
          r.queueType,
          r.rawVisible,
          r.waitingCount,
          r.beingServedCount,
          r.calibratedCount,
          r.intervalLow,
          r.intervalHigh,
          r.reliabilityScore,
          r.visibilityCondition,
          r.waitTimeMin,
          r.arrivalRatePerMin,
          r.departureRatePerMin,
          r.policyTier,
          r.decisionTitle,
          r.recommendedCounters,
          r.approved,
          r.inferenceMs,
        ]
          .map(csvEscape)
          .join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="smart_pqtada_2_history.csv"'
    );
    res.send(lines.join('\n'));
  });

  app.get('/api/events', (req: Request, res: Response) => {
    const limit = Number(req.query.limit || '80');
    res.json({ events: engine.listEvents(limit) });
  });

  app.get('/api/models', (_req: Request, res: Response) => {
    res.json({ models: engine.listModels() });
  });

  app.post('/api/models/active', (req: Request, res: Response) => {
    try {
      const actorRole = parseActorRole(req);
      const { modelId } = req.body as { modelId: string };
      const models = engine.switchVisionModel(modelId, actorRole);
      hub.broadcastStateUpdate(engine.getCurrentState());
      res.json({ models });
    } catch (err) {
      handleApiError(res, err);
    }
  });

  app.get('/api/audit-logs', (req: Request, res: Response) => {
    const limit = Number(req.query.limit || '50');
    res.json({ logs: engine.listAuditLogs(limit) });
  });

  app.get('/api/experiments/runs', (_req: Request, res: Response) => {
    res.json({ runs: engine.listExperimentRuns(20) });
  });

  app.get('/api/experiments', async (req: Request, res: Response) => {
    try {
      const resultsPath = path.resolve(
        process.cwd(),
        'docs/research/experiment_results.json'
      );
      if (req.query.fresh !== '1' && fs.existsSync(resultsPath)) {
        const cached = fs.readFileSync(resultsPath, 'utf-8');
        res.type('application/json').send(cached);
        return;
      }
      const { runAllExperiments } = await import('./src/research/experiments.ts');
      const report = runAllExperiments();
      engine.recordExperimentRun({
        id: `exp-${Date.now()}`,
        timestampIso: new Date().toISOString(),
        datasetVersion: 'synthetic-4-domains-v2',
        modelVersion: 'hybrid-nexcp-v2.0',
        seed: 'deterministic-seed-42',
        hardware: `${os.cpus()[0]?.model || 'CPU'} (${os.cpus().length} cores)`,
        status: 'completed',
        summary: {
          suiteCount: 8,
          freshRun: 1,
        },
      });
      res.json(report);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Experiment run failed',
      });
    }
  });

  const dataDir = path.resolve(process.cwd(), 'data');
  if (fs.existsSync(dataDir)) {
    app.use('/data', express.static(dataDir));
  }

  const isProd = process.env.NODE_ENV === 'production';

  if (!options?.disableVite && !isProd) {
    let viteMiddleware:
      | ((req: Request, res: Response, next: NextFunction) => void)
      | null = null;
    const viteReady = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: false,
            ws: false,
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
        return vite;
      });

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!viteMiddleware) {
          await viteReady;
        }
        viteMiddleware!(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else if (!options?.disableVite && isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  await new Promise<void>((resolve) => {
    httpServer.listen(PORT, HOST, () => {
      const addr = httpServer.address();
      const boundPort =
        typeof addr === 'object' && addr ? addr.port : PORT;
      console.log(`Server running at http://${HOST}:${boundPort}`);
      resolve();
    });
  });

  const addr = httpServer.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : PORT;

  return {
    app,
    httpServer,
    db,
    engine,
    hub,
    port: actualPort,
    close: async () => {
      hub.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      db.close();
    },
  };
}

const isEntry =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntry) {
  startAppServer()
    .then((srv) => {
      const shutdown = () => {
        srv.close().finally(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('Error during application startup:', err);
      process.exit(1);
    });
}
