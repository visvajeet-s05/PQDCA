# UI/UX Audit — Smart-PQTADA 2.0 (Phase 0)

> Scope: Complete inspection of the existing React + TypeScript + Vite + Express frontend prior to the dark 3D command-centre transformation.

## 1. Current Technical Architecture Inventory

| Dimension | Inspected Current State | Source Evidence |
|---|---|---|
| **Frontend Framework** | React `19.3.1` + React DOM `19.3.1` + Vite `8.4.1` + TypeScript `7.0.2` | `package.json`, `src/main.tsx`, `vite.config.ts` |
| **Routing** | No URL router (`react-router-dom` absent). Navigation is driven by a single lifted React state union `activeModule: ModuleTab` (`'monitor' \| 'forecast' \| 'experiments' \| 'datasets' \| 'history' \| 'config'`). Deep links & browser back/forward history are unsupported. | `src/App.tsx` (lines 30–36, 50) |
| **Component Structure** | `App.tsx` (1,226 lines — acts as shell, CV orchestrator, export controller, and Monitor page combined) + 7 modular child views: `LiveCameraPanel.tsx`, `ForecastAllocationView.tsx`, `ExperimentsView.tsx`, `DatasetView.tsx`, `HistoryView.tsx`, `ConfigView.tsx`, `MarkdownView.tsx`. | `src/components/*` |
| **CSS & Styling Approach** | Single hand-authored stylesheet `src/styles/dashboard.css` (641 lines) with `:root` CSS custom properties plus extensive inline `style={{...}}` objects scattered across `App.tsx`, `ForecastAllocationView.tsx`, `DatasetView.tsx`, `LiveCameraPanel.tsx`, and `ExperimentsView.tsx`. Tailwind CSS is not installed. | `src/styles/dashboard.css`, `src/main.tsx` |
| **Design Tokens** | Light-only slate/blue palette (`--bg-canvas: #f8fafc`, `--bg-surface: #ffffff`, `--accent: #1d4ed8`, `--status-ok: #16a34a`, `--status-warn: #d97706`, `--status-err: #dc2626`) and 3 Google Fonts (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`). | `src/styles/dashboard.css` (lines 1–19), `index.html` |
| **Existing Pages (6 Modules)** | 1. Live Vision Monitor (`App.tsx` + `LiveCameraPanel.tsx`)<br>2. Forecast & Allocation (`ForecastAllocationView.tsx`)<br>3. Experiments & Validation (`ExperimentsView.tsx`)<br>4. Dataset & Benchmarks (`DatasetView.tsx`)<br>5. History & Reports (`HistoryView.tsx`)<br>6. Configuration (`ConfigView.tsx`) | `src/App.tsx` |
| **Existing Charts** | Static HTML5 Canvas raster images rendered to PNG data URLs (`AnalyticsGenerator.generateSummaryCharts`) and one inline `<canvas>` bar chart inside `ExperimentsView.tsx`. No interactive hover tooltips, zoom, series toggles, or shaded prediction-interval fan plots. | `src/utils/analyticsGenerator.ts`, `src/components/ExperimentsView.tsx` |
| **Existing Video & CV Components** | Browser-native TensorFlow.js (`@tensorflow/tfjs` + `@tensorflow-models/coco-ssd`) executing `PeopleDetector`, two-stage `ByteTracker`, `QueueROIAnalyzer`, `DensityEstimator`, `QueueStateEstimator`, `SocialDistancingAnalyzer`, and `annotateQueueFrame` in `ImageProcessorService`, `VideoProcessorService`, and `LiveCameraPanel` (450 ms webcam polling loop). | `src/core/*`, `src/services/*`, `src/components/LiveCameraPanel.tsx` |
| **Backend & API Integration** | Express `5.3.0` (`server.ts`) exposes `GET /api/health`, `GET/POST /api/config`, `GET /api/experiments` (serving cached `docs/research/experiment_results.json` or running `runAllExperiments()` on `?fresh=1`), and static `/data`. Note `/data` currently contains **0 `.mp4` files**, so uploaded media or webcam feeds drive live CV while simulation benchmarks drive controlled evaluations. | `server.ts`, `src/config/settings.ts` |
| **State Management** | Local `useState` / `useMemo` in `App.tsx` (`ops`, `roiConfig`, `analysis`, `liveSnapshot`, `modelBase`, `lastInferenceMs`, `lastInferenceFps`, and `history` now persisted to `localStorage` via `src/utils/historyStorage.ts`). | `src/App.tsx`, `src/utils/historyStorage.ts` |
| **Existing 3D Libraries** | **None.** Zero WebGL / Three.js / React Three Fiber dependencies in `package.json`. | `package.json` |
| **Responsive Behaviour** | **Critical Bug Found:** At `<= 1080px`, `.sidebar { display: none; }` removes the left sidebar without providing a drawer or menu button (`Configuration` becomes unreachable). At `<= 640px`, `.topbar-links { display: none; }` also hides top links—leaving mobile users with **zero navigation controls**. | `src/styles/dashboard.css` (lines 346–366) |

---

## 2. Strengths to Preserve (Do Not Break)

1. **Client-Side Computer Vision Pipeline**: Real `COCO-SSD` inference (`lite_mobilenet_v2` / `mobilenet_v2`), two-stage `ByteTrack` recovery for occluded detections (`0.20 <= score < 0.48`), normalized `QueueROIConfig` role separation (`waiting`, `being_served`, `walking_through`, `outside`), and pixel-level scene diagnostics (brightness, contrast, Laplacian blur).
2. **Uncertainty & Conformal Rigor**: `UncertaintyEngine` decomposing overlap occlusion, low-confidence ratio, tracking instability, and scene degradation; weighted non-exchangeable conformal intervals (`NEX-CP`); explicit separation of detector score vs. queue estimate reliability.
3. **Static-Image Temporal Guard**: `generateCongestionForecast` explicitly refuses multi-horizon (5/15/30 min) extrapolation when analyzing a single isolated image without temporal history or a historical arrival baseline.
4. **Abstention & Human-in-the-Loop Governance**: 4-tier policy (`PROCEED`, `RECOMMEND`, `CAUTIOUS`, `ABSTAIN`) evaluating constrained $J(x) = \alpha W(x) + \beta C(x) + \gamma R(x)$ and requiring administrator confirmation (`Approve & Apply`) before changing `ops.activeCounters`.
5. **Scientific Honesty & Experiment Suite**: Experiments A–H + paired t-test / Cohen's d validation (`runAllExperiments` / `/api/experiments`), CSV dataset leakage/negative-duration/duplicate auditing (`DatasetView`), and structured multi-format export (`PDF` via `jspdf`, `JSON`, `Markdown`, `CSV`) plus `localStorage` persistence of `history`.

---

## 3. Existing Design Inconsistencies & UX Gaps

1. **Monolithic `App.tsx` (1,226 lines)**: Shell chrome, Monitor view markup, ROI form inputs, export logic, and analysis orchestration all live in one file. Must be decoupled into a clean workspace store/context + focused page modules before expanding to 14 views.
2. **Broken Tablet/Mobile Navigation**: Both `.sidebar` (`<= 1080px`) and `.topbar-links` (`<= 640px`) hide via CSS `display: none` with no hamburger trigger, mobile drawer, or bottom nav fallback. Additionally, `Configuration` is missing from `.topbar-links` even on desktop.
3. **No Executive Landing Overview**: Opening the app drops directly into a file upload form rather than a high-clarity operational command overview (waiting count, counters, wait time, arrival vs. service rates, reliability, recommendation, trends).
4. **Static Non-Interactive Charts**: `AnalyticsGenerator` and `ExperimentsView` bake light-mode `#ffffff` PNG/canvas graphics with hardcoded light colors (`#0f172a`, `#1d4ed8`). Under a dark command-centre theme, these render as jarring white boxes and lack interactive tooltips, interval shading, or data exploration.
5. **Hardcoded Light-Theme Inline Styles**: `ForecastAllocationView` (`#eff6ff` highlighted row), `ExperimentsView` (`#eff6ff`), `App.tsx` (`#94a3b8` placeholders, inline borders), and `LiveCameraPanel` mix inline styles with CSS classes, creating maintenance drift.
6. **Limited Live Operations Observability**: `LiveCameraPanel` only shows a rendered annotated `<img>` and 3 inline numbers; it lacks a structured event timeline (entered queue, service started/completed, congestion alerts), per-role breakdown badges, stream pause/resume/fullscreen controls, and FPS/latency telemetry history.
7. **Missing 3D Spatial Digital Twin**: Queue ROI coordinates, active vs. inactive service counters, entrance/exit lines, crowd density spillover, and tracked person roles are currently only visible on flat 2D image overlays rather than an interactive 3D spatial twin.
8. **Redundant Top-Bar Navigation vs. Sidebar**: Desktop renders both a 6-item left sidebar AND a duplicate 5-item `.topbar-links` strip, consuming header space while missing status context (active facility environment, camera mode vs. demonstration/upload mode, system health, alert count).

---

## 4. Recommended Cleanup Priorities

| Priority | Action | Phase |
|---|---|---|
| **P0** | Extract shared application state (`useWorkspaceStore` / React Context) and decoupled page router (hash/URL-synced state + collapsible sidebar + mobile drawer) out of `App.tsx`. | Phase 1 |
| **P0** | Replace `dashboard.css` light tokens and inline `#eff6ff`/`#ffffff` styles with centralized dark command-centre tokens (`#080D16` / `#0D1421` / `#111C2B` / `#36D6C4`). | Phase 1 |
| **P1** | Replace static `#ffffff` canvas charts with reusable interactive SVG/Canvas chart primitives supporting dark mode, shaded conformal bands, hover crosshairs, and reduced-motion fallbacks. | Phase 1–4 |
| **P1** | Build Executive Overview + upgraded Live Command Centre (real event timeline, pause/resume/fullscreen, role legend, honest `LIVE CAMERA` vs. `RECORDED/UPLOAD` vs. `SIMULATION` indicator). | Phase 2 |
| **P2** | Integrate modular Three.js 3D Digital Twin & 3D Queue Heatmap driven exclusively by tracked `QueueMember` / `Track` / `OperationalInputs` state, with software-WebGL protection and 2D schematic fallback. | Phase 3 |
