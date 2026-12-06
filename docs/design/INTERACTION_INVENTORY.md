# Interaction & Functional Inventory — Smart-PQTADA 2.0 (Phase 0)

> Catalogues every existing user interaction that MUST be preserved alongside every new interaction planned for the 14-view dark 3D command centre. Every UI control must map to real application logic—zero unwired stubs.

## 1. Preserved Core Interactions (Verified Existing Functionality)

| Module | Control / Trigger | Current Handler / Engine | Must Preserve In Transformation |
|---|---|---|---|
| **Monitor (Upload)** | Drag-and-drop / File picker (`JPG/PNG/MP4/MOV`) | `validateFile()`, `setSelectedFile()` | Yes — `Live Command Centre` (`#/live`) |
| **Monitor (Upload)** | Facility Preset `<select>` (`Hospital`, `College Office`, etc.) | `handleQueueTypeChange()` updates `ops` defaults | Yes — shared across `TopBar` / `Live` / `Allocation` |
| **Monitor (Upload)** | ROI Settings panel (`enabled`, `waitingArea.x/y/w/h`, `serviceArea.x/w`, `laneCount`, `Reset ROI`) | `setRoiConfig()` | Yes — upgrade with visual 2D/3D ROI preview |
| **Monitor (Upload)** | `Enable Density Heatmap & Analytics Charts` checkbox | `setShowAnalytics()` | Yes |
| **Monitor (Upload)** | `Analyze Queue` primary button | `ImageProcessorService.process()` / `VideoProcessorService.process()`, auto-logs `SessionHistoryEntry` | Yes |
| **Monitor (Upload)** | `Annotated Output` / `Density Heatmap` segmented toggle | `setVisualTab()` | Yes (plus 3D Heatmap tab link) |
| **Monitor (Live)** | `Start Live Camera` / `Stop Camera` | `LiveCameraPanel` (`navigator.mediaDevices.getUserMedia` + 450 ms `ByteTracker` loop) | Yes + add `Pause`/`Resume` & `Fullscreen` |
| **Monitor (Live)** | `Log Snapshot to History` | `handleCaptureLiveSnapshot()` -> updates `history` & `localStorage` | Yes |
| **Decision Policy** | `Approve & Apply N Counters` button | `handleApproveCounters()` -> updates `ops.activeCounters`, marks latest history entry approved | Yes — add confirmation dialog on `Counter Allocation` |
| **Forecast & Allocation** | Operational inputs (`activeCounters`, `min/maxCounters`, `availableStaff`, `μ`, `λ`, `hourlyStaffCost`, `slaWaitThresholdMin`, `isWithinOperatingHours`) | `onChangeOps()`, `validateOperationalInputs()` | Yes — split cleanly across `#/forecast`, `#/congestion`, `#/allocation` |
| **Forecast & Allocation** | `CSV Template` & `Import Operational CSV` | `parseOperationalCsv()` | Yes |
| **Experiments** | `Re-run Suite Locally` & `Export JSON Report` | `GET /api/experiments` / `runAllExperiments()` | Yes — `#/research` |
| **Datasets** | `Load Sample`, `Download CSV Template`, `Upload Queue CSV` | `parseCustomQueueCsv()`, `validateCustomQueueDataset()` | Yes — `#/datasets` |
| **Datasets** | Controlled Simulation (`seed`, `occlusionRegime`, `surgeEnabled`) | `generateControlledQueueBenchmark()` | Yes — clearly labeled Simulation Only |
| **History & Global Export** | `Export PDF`, `Export JSON`, `Export Markdown`, `Export CSV`, `Clear Log` | `downloadStructuredPdfReport()`, JSON/MD/CSV builders, `clearHistoryStorage()` + `localStorage` sync | Yes — TopBar Export Menu + `#/history` |
| **Configuration** | `COCO-SSD` backbone (`lite_mobilenet_v2` / `mobilenet_v2`), thresholds (`YOLO_CONFIDENCE`, `MIN_DISTANCE_THRESHOLD`, `HEATMAP_GAUSSIAN_SIGMA`, `VIDEO_SAMPLE_INTERVAL`), `Apply` / `Reset Defaults` | `PeopleDetector.setModelBase()`, `updateAppConfig()`, `POST /api/config` | Yes — `#/models` & `#/settings` |

---

## 2. New Planned Interactions (Phases 1–7)

### A. Navigation & Global Shell
- **Sidebar Collapse Toggle**: Expands/collapses left rail (`260px` <-> `72px`) with preference persisted in `localStorage`; mobile (`< 1024px`) opens slide-over drawer with `Escape` & backdrop close.
- **Hash Route Links & KPI Drill-Downs**: Clicking any sidebar item or Overview KPI card switches `#/route` smoothly and pushes browser history.
- **Notification & Alert Drawer**: Topbar alert bell opens real operational alerts derived from current state (`ABSTAIN` active, $\rho \ge 1.0$, SLA breach predicted, camera error, low-light blur warning). Clicking an alert navigates to the relevant view (`#/uncertainty`, `#/allocation`, `#/live`).

### B. Live Command Centre (`#/live`)
- **Stream Playback Controls**: Connect, Disconnect, Pause/Resume live inference loop (without closing webcam stream), Fullscreen toggle, Camera device `<select>` (`enumerateDevices()` when permitted).
- **Live Event Timeline**: Append-only session event stream generated from actual state transitions (`Track #ID entered waiting ROI`, `Service completion detected`, `Policy shifted to RECOMMEND/ABSTAIN`, `Counter adjustment applied`). Clicking an event filters or highlights details.

### C. 3D Digital Twin (`#/digital-twin`) & 3D Queue Heatmap (`#/heatmap-3d`)
- **3D Viewport Camera Dock**: `Perspective`, `Top View`, `Front View`, `Camera POV`, `Reset Camera`, plus drag-to-orbit, scroll-to-zoom, and right-drag pan.
- **Layer Visibility Toggles**: `Tracking Markers`, `Heatmap Floor Overlay`, `Movement Trails`, `Camera Frustum`, `Zone Labels`, `2D Schematic Fallback`.
- **Counter Comparison Toggle**: Switches counter visualization between `Current Operational State (c)` and `Recommended State (x*)` showing pending counter activation visually before approval.
- **3D Object Selection (Raycasting)**: Clicking a 3D counter opens the Counter Inspector drawer (ID, status, workload, capacity); clicking the Waiting Zone opens ROI density/uncertainty summary; clicking a tracked person marker reveals `Track #ID`, role, and recovery status.
- **3D Heatmap Mode Selector**: `Live Observation` | `Historical Session` | `Predicted (+5/+15/+30m)` | `Movement Flow Vectors`.

### D. Analytics, Forecasting & Counter Allocation
- **Interactive Chart Tooltips & Series Filters**: Hovering across Waiting-Time Forecast, Queue Intelligence, or Uncertainty Calibration plots displays exact timestamped point values, `[low, high]` conformal bounds, and reliability scores.
- **Counter Allocation Action Workflow**:
  - `Approve Recommendation` -> opens confirmation dialog showing exact before/after wait $\Delta$, cost $\Delta$, and SLA impact before applying `ops.activeCounters`.
  - `Modify Counter Count` -> stepper to test custom $x \in [\text{min}, \text{max}]$ in the $J(x)$ matrix and apply manually.
  - `Reject / Hold` -> records administrator deferral note in session state.
  - `View Mathematical Explanation` -> expands constraint checks ($x \le \text{availableStaff}$, $\rho < 1$, reliability gate).

### E. Historical Analytics (`#/history`) & System Health (`#/health`)
- **Multi-Facet Filter Bar**: Search by source filename, filter by Mode (`All | Image | Video | Live Camera`), Policy Tier (`All | PROCEED | RECOMMEND | CAUTIOUS | ABSTAIN`), or Facility Preset.
- **Clear History Confirmation**: Replaces instant destructive clear with explicit confirmation modal protecting persisted `localStorage` session logs.
- **System Health Refresh & Telemetry Check**: Manual `Run Diagnostic Ping` hitting `/api/health` and inspecting active TF.js backend (`webgl`/`cpu`), WebGL renderer capability, JS heap (when exposed by browser), and `localStorage` capacity status.
