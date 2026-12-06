# Reproducibility Guide

## 1. Environment Requirements
- **Runtime**: Node.js `v22+` (`npm` package manager)
- **Port**: Express + Vite SPA server on `0.0.0.0:3000`
- **Dependencies**: Installed cleanly via `npm install` (`package.json`)

## 2. Commands
```bash
# Install dependencies
npm install

# Run automated unit & integration tests (17+ tests)
npm test

# Re-generate Experiments A-H & statistical validation (docs/research/experiment_results.json)
npm run experiments

# Production TypeScript / Vite bundle build
npm run build

# Start development / full-stack server on port 3000
npm run dev
```

## 3. Verification Checkpoints
- Deterministic experiment seeds `[2026, 2027, 2028, 2029, 2030]` guarantee bit-identical tables in `docs/research/experiment_results.json` and the **Experiments & Validation** dashboard tab (`GET /api/experiments`).
- All visual image/video/camera inferences run live in-browser via `@tensorflow/tfjs` and `@tensorflow-models/coco-ssd`.
