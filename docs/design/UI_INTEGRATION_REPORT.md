# UI Integration Report

## Core Module Wiring
- **`src/App.tsx`**: Mounts `<WorkspaceProvider><CommandShell><ActiveRouteView /></CommandShell></WorkspaceProvider>` across all 15 `RouteId` routes with hash routing synchronization (`#/<route>`).
- **Vision & Tracking -> 3D Digital Twin**:
  - `ImageProcessorService`, `VideoProcessorService`, and `LiveCameraPanel` expose normalized `TrackedEntitySnapshot[]` entities (`trackId, nx, ny, vx, vy, role, laneIndex, score, recoveredLowConf`) directly to `WorkspaceContext` -> `DigitalTwinView` & `Heatmap3DView`.
- **Operations & Counter Decisions**:
  - Modifying counters via `CounterAllocationView` (`Approve & Apply` or `Modify Counters` confirmation modals) immediately updates `ops.activeCounters`, recomputes `M/M/c` wait estimates, logs a session event, updates the latest audit entry in `localStorage`, and refreshes active counters in `DigitalTwinEngine`.
- **Backend Endpoints (`server.ts`)**:
  - `/api/health`, `/api/config`, and `/api/experiments` verified live on Express + Vite port `3000` (HTTP `200`).
- **Exports & Persistence**:
  - PDF (`downloadStructuredPdfReport`), CSV, JSON, and Markdown exports plus `localStorage` session persistence (`smart_pqtada_session_history_v1`) verified via `tests/run_tests.ts`.
