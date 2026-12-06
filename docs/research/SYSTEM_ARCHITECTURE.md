# System Architecture

## Runtime & Deployment Topology
Smart-PQTADA 2.0 is built as a modular TypeScript full-stack application (`Node.js v22` + `Express` on port `3000`, `Vite` + `React` SPA client):

```
+-------------------------------------------------------------------+
|  Browser Vision & Research Workstation (React + Vite + TF.js)     |
|                                                                   |
|  [Image / Video / Live Camera]                                    |
|        |                                                          |
|        v                                                          |
|  PeopleDetector (COCO-SSD) -> ByteTracker -> QueueROIAnalyzer     |
|        |                                         |                |
|        v                                         v                |
|  DensityEstimator & SceneDiagnostics ----> UncertaintyEngine      |
|                                                  |                |
|        +-----------------------------------------+                |
|        v                                                          |
|  QueueingTheory (M/M/1, M/M/c) + HybridPredictor + Forecaster     |
|        |                                                          |
|        v                                                          |
|  AdaptiveDecisionEngine (J(x), 4-Tier Policy, Admin Approval)     |
+-------------------------------------------------------------------+
         ^                                         ^
         | /api/config, /api/health                | /api/experiments
+-------------------------------------------------------------------+
|  Express Server (server.ts, port 3000)                            |
|  - Serves SPA (Vite dev middleware / dist bundle)                 |
|  - Deterministic Experiment A-H Runner                            |
|  - Runtime Configuration Endpoint                                 |
+-------------------------------------------------------------------+
```

## Module Map
- `src/core/`: `peopleDetector.ts`, `byteTracker.ts`, `queueRoi.ts`, `densityEstimator.ts`, `queueStateEstimator.ts`, `heatmapGenerator.ts`, `socialDistancing.ts`, `flowAnalyzer.ts`
- `src/research/`: `operationalConfig.ts`, `queueingTheory.ts`, `uncertaintyEngine.ts`, `predictionModels.ts`, `congestionForecaster.ts`, `decisionEngine.ts`, `datasetManager.ts`, `experiments.ts`
- `src/services/`: `imageProcessor.ts`, `videoProcessor.ts`, `queueAnalyzer.ts`
- `src/components/`: `LiveCameraPanel.tsx`, `ForecastAllocationView.tsx`, `ExperimentsView.tsx`, `DatasetView.tsx`, `HistoryView.tsx`, `ConfigView.tsx`, `MarkdownView.tsx`
- `tests/run_tests.ts` & `scripts/run_experiments.ts`: Automated verification and reproducible experiment CLI.
