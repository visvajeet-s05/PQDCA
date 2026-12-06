# 3D Digital Twin & Spatial Visualization Plan — Smart-PQTADA 2.0 (Phase 0)

> Technical blueprint for a realistic, data-synchronized 3D service-environment digital twin and 3D queue-density heatmap integrated cleanly into the React 19 + TypeScript application.

## 1. Library & Rendering Technology Evaluation

### Stack Assessment (`React 19.3.1` + `Vite 8.4.1` + `TypeScript 7.0.2`)
1. **Option A — React Three Fiber (`@react-three/fiber`) + `@react-three/drei`**:
   - *Pros*: Declarative JSX scene composition.
   - *Cons for this codebase*: Current project runs **React `19.3.1`**. `@react-three/fiber` v8 is incompatible with React 19 peer dependencies; v9 + `@react-three/drei` v10 add heavy bundle weight alongside `@tensorflow/tfjs` + `@tensorflow-models/coco-ssd` + `jspdf`, risk reconciler churn during 10–30 FPS tracked entity updates, and obscure low-level `WebGLRenderer` lifecycle control (software-WebGL detection, `afterDraw()` pacing, `InstancedMesh` buffer updates without React re-renders).
2. **Option B — Direct Modular Three.js (`three` + `@types/three` + `three/addons/*`) inside Isolated React Refs (RECOMMENDED)**:
   - *Pros*:
     - Zero React 19 peer conflicts and minimal bundle overhead (`three` tree-shaken).
     - Complete separation between 3D scene engine (`src/twin/DigitalTwinEngine.ts`) and React UI state (`src/components/DigitalTwinView.tsx`), matching Master Prompt §24 rule #5 (*"Separate the 3D scene from dashboard logic"*).
     - Full imperative control over `InstancedMesh` matrices/colors (0 React re-renders per 3D frame), `RoomEnvironment` PMREM studio lighting, `isSoftwareGl` detection (SwiftShader / llvmpipe / WARP), `OrbitControls`, `Raycaster` layer filtering, and strict WebGL resource disposal (`geometry.dispose()`, `material.dispose()`, `renderer.dispose()`).
   - *Recommendation*: Install **`three`** and **`@types/three`** only when executing Phase 3. Maintain a clean `DigitalTwinEngine` TypeScript module with `React` ref bindings.

---

## 2. 3D Scene Architecture & Spatial Mapping

### Coordinate Mapping (`QueueROIConfig` Normalized 2D Image Plane → 3D Hall Coordinates)
Let the configurable service hall span $X \in [-10, +10]$ meters (width = 20 m) and $Z \in [-7, +7]$ meters (depth = 14 m), grounded at $Y = 0$:
- **Video/Image Normalized Coordinates $(u, v) \in [0, 1]^2$**:
  - $x_{3D} = (u - 0.5) \times 18.0$
  - $z_{3D} = (v - 0.5) \times 12.0$
- **Architectural Zones (Composite Multi-Part `THREE.Group` Assemblies, Grounded at $Y=0$)**:
  1. **Service Hall Floor & Reference Grid**: Subtle dark matte slate floor (`#0D1421`, high roughness `0.85`) with crisp procedural `CanvasTexture` metric grid (`SRGBColorSpace`, `maxAnisotropy`, `polygonOffset`) and horizon `THREE.FogExp2('#080D16', 0.022)`.
  2. **Entrance & Exit Portals (`roiConfig.entranceLine`, `roiConfig.exitLine`)**: Low-profile architectural floor thresholds and subtle directional stanchion pylons marking entry/exit coordinates from `roiConfig`.
  3. **Configurable Queue Waiting ROI (`roiConfig.waitingArea`)**: Illuminated perimeter floor inlay (`#36D6C4` nominal / `#F4B860` moderate / `#F16F78` congestion spillover) + segmented lane dividers corresponding dynamically to `roiConfig.laneCount` (1–6 lanes).
  4. **Service Counters (`1..ops.maxCounters`)**: Grounded multi-part procedural counter desks (`base plinth`, `brushed metal desk body`, `privacy partition`, `overhead status beacon`, `queue service mat`) arranged along `roiConfig.serviceArea`:
     - **Active Counter** (`index < ops.activeCounters`): Teal/Blue status beacon (`#36D6C4` / `#4CA6FF`), staff figure present behind desk.
     - **Recommended New Counter** *(during Allocation Comparison mode)*: Translucent purple wireframe/preview highlight (`#A78BFA`) before operator approval.
     - **Inactive Counter**: Dimmed neutral slate (`#334155`), lowered beacon intensity, no staff marker.
  5. **Overhead Camera Rig**: Represents the physical camera viewpoint (`Perspective` frustum wireframe cone toggleable by user) anchored above the entrance/waiting axis.

---

## 3. Privacy-Preserving 3D People & Flow Representation

- **Zero Identifiable Faces / Zero Fake Crowd Padding**: Only tracked entities present in the active CV observation (`tracks` + `roiSum.members`) or explicitly labeled Simulation Mode trajectories render in the 3D scene. If 0 detections exist, 0 people render (with an honest empty-observation HUD banner).
- **Composite Stylized Humanoid Marker (`InstancedMesh` or Pooled Groups)**:
  - Grounded cylindrical base ring + smooth torso capsule + spherical head marker (anonymous geometric silhouette, pivoted bottom-center at $Y = 0$).
  - Rendered via `THREE.InstancedMesh` (pre-allocated capacity e.g. 256 instances) updating `setMatrixAt` and `setColorAt` using module-scope reusable `_vec3`, `_mat4`, `_quat`, `_color` (zero per-frame heap allocations).
  - **Visual State Color Encoding** *(always paired with UI legend)*:
    - `waiting` → `#36D6C4` (Primary Teal)
    - `being_served` → `#4CA6FF` (Service Blue)
    - `entering` / `exiting` → `#A78BFA` (Flow Violet)
    - `walking_through` / `outside` → `#64748B` (Muted Slate)
    - `uncertain` (recovered low-conf track `score < 0.48`) → `#F4B860` (Amber Ring + dashed/translucent ring indicator)
- **Movement Trails**: Smooth `THREE.LineSegments` / `BufferGeometry` ring buffer showing recent centroid trajectories for active tracked IDs when the `Trails` toggle is enabled.

---

## 4. 3D Queue Density Heatmap (`PAGE 4 — #/heatmap-3d`)

- Derived directly from `HeatmapGenerator` / spatial cell occupancy over a $24 \times 16$ hall grid ($384$ cells):
  - Implemented as a single `THREE.InstancedMesh` of rounded-top extruded/beveled grid columns or height-mapped density shader surface (`yScale` proportional to density $\text{people/m}^2$, color gradient `#111C2B` → `#36D6C4` → `#F4B860` → `#F16F78`).
  - **Four Switchable Data Layers**:
    1. `Live Queue Density` (current frame Gaussian KDE + ROI occupancy)
    2. `Historical Density` (aggregated from persisted `localStorage` session history by time window)
    3. `Predicted Congestion` (scaled by +5/+15/+30 min `congestionForecast` ratio when temporal context is available)
    4. `Movement Flow` (animated vector arrows from `FlowAnalyzer` velocity estimates)

---

## 5. Interactive Controls, Synchronization & Honest Timestamps

- **Navigation & Camera Presets**: `OrbitControls` with exponential `THREE.MathUtils.damp` smooth transitions between `Perspective` (isometric command angle), `Top-Down` (orthographic-like architectural blueprint), `Front / Counters`, and `Camera POV` (aligns 3D camera with virtual CCTV rig). User drag cancels scripted camera transitions immediately.
- **Raycasting Inspection (Dedicated Layer 1)**:
  - Clicking a **Counter** highlights it and opens an operational inspector card (Counter ID, Active/Inactive, Estimated Utilization $\rho$, Service Rate $\mu$, Served Count, Workload).
  - Clicking the **Waiting ROI** opens queue statistics (Waiting Count, Calibrated Count + 90% Interval, Density $/m^2$, Spillover Risk).
  - Clicking a **Tracked Person** shows anonymous `Track #ID`, `PersonRole`, velocity (`px/frame`), dwell estimate, and whether it was ByteTrack low-confidence recovered.
- **Synchronization Integrity**:
  - Displays explicit badge: `SYNC SOURCE: LIVE WEBCAM` / `MEDIA ANALYSIS` / `CONTROLLED SIM` + `Last Sync: HH:MM:SS` (`age seconds`).
  - If an observation is older than `5s` in live mode or comes from a static file, never pretends to be streaming live—marks state as `STATIC SNAPSHOT` or `STALE`.
- **Ergonomic HUD Rules**:
  - Consolidate 3D viewport toggles (Camera Presets, Layer Toggles: `Markers | Heatmap | Trails | Camera Cone | Labels`, Counter Comparison Mode, Hide HUD) into **one compact collapsible bottom dock** (`z-10`, solid/semi-opaque `#111C2B` without `backdrop-filter` over canvas) so the 3D hall center stays 100% unobstructed.

---

## 6. Performance, WebGL Safety & 2D Fallback

1. **Software WebGL Detection (`isSoftwareGl`)**: Probe `WEBGL_debug_renderer_info` on startup (`SwiftShader | llvmpipe | softpipe | Software`). When software GL is detected:
   - Cap pixel ratio at `1.0` (vs `min(devicePixelRatio, 2)` on hardware GPU), disable MSAA (`antialias: false`), disable dynamic shadow maps, disable damping/auto-rotate, and pace continuous loops via `gl.fenceSync` + `afterDraw(tick)` (80 ms pause) so headless/VDI browsers never freeze.
2. **Render-on-Demand vs. Active Loop**: When inspecting a static image or paused scene, coalesce redraws via `requestRender()` (renders only on camera move, prop change, or active transition) rather than spinning at 60 FPS unnecessarily.
3. **Studio Lighting & Materials**: Procedural `PMREMGenerator` + `RoomEnvironment` + Key Directional light (`castShadow` on hardware GPU) + cool `HemisphereLight` (`#4CA6FF` / `#080D16`) + ≤ 3 shadow casters. Zero external `.glb`/`.png`/`.hdr` network fetches (0 risk of 404).
4. **Context Loss & 2D Fallback Mode**:
   - Attach `webglcontextlost` / `webglcontextrestored` listeners on `<canvas>`.
   - Provide an automatic AND manual **"2D Schematic Mode"** toggle (renders a crisp interactive SVG architectural floorplan of the exact same hall, ROI zones, counters, and tracked markers) for devices without WebGL or low-end mobile browsers.
5. **Resource Lifecycle**: `useEffect` unmount calls `cancelAnimationFrame`, clears timers, traverses `scene` to `.dispose()` all geometries/materials/textures, removes DOM resize listeners, and calls `renderer.dispose()`.
