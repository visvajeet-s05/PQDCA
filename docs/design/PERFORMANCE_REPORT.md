# Performance Verification Report

## Measured Build & Backend Metrics
- **Vite Production Bundle (`vite build --minify false`)**:
  - `dist/assets/index-C8lOq6Tv.js`: `6.1 MB` unminified bundle (includes `@tensorflow/tfjs`, `@tensorflow-models/coco-ssd`, `three`, `jspdf`)
  - `dist/assets/index-C3mMsHXo.css`: `21 KB`
- **API Health Endpoint**: `GET /api/health`, `/api/config`, `/api/experiments`, `/` all respond HTTP `200` on `localhost:3000`.
- **Unit Test Execution (`tsx tests/run_tests.ts`)**: 20/20 tests execute deterministically in ~2s.

## Runtime Rendering Optimizations
- **Zero-GC 3D Update Loop**: `DigitalTwinEngine` allocates `_vec3`, `_vec3B`, `_quat`, `_scale`, `_mat4`, `_color` once at module scope and updates `InstancedMesh` transforms in place without per-frame allocations.
- **Software WebGL Pacing**: Automatic `detectSoftwareWebGL()` checks `WEBGL_debug_renderer_info` and caps software rasterizers cleanly via `afterDraw()` pacing while bounding DPR to `min(devicePixelRatio, 2)`.
- **No Blur Compositing Over Canvas**: HUD badges and bottom dock omit `backdrop-filter` to avoid frame stalls over WebGL canvases.
- **Lazy Vision Model Loading**: `PeopleDetector` defers loading `COCO-SSD` weights until media upload or webcam start is invoked.
