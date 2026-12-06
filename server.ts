import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

const PORT = Number(getArg('--port') || process.env.PORT || '3000');
const HOST = getArg('--host') || process.env.HOST || '0.0.0.0';

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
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

  if (!isProd) {
    let viteMiddleware: ((req: Request, res: Response, next: NextFunction) => void) | null =
      null;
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
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Error during application startup:', err);
  process.exit(1);
});
