# 3D Digital Twin & Heatmap Implementation Report

## Engine Architecture (`src/twin/DigitalTwinEngine.ts`)
- Built directly with `three` + `OrbitControls` + `RoomEnvironment` + `mergeGeometries` (avoiding React reconciler frame overhead).
- **Environment & Materials**: `ACESFilmicToneMapping`, `RoomEnvironment` IBL via `PMREMGenerator`, directional shadow-casting key light + hemisphere + rim lights, procedural `CanvasTexture` tile grid (`SRGBColorSpace`, max anisotropy, `polygonOffset`), horizon `FogExp2(0x080d16, 0.022)`.
- **Dynamic Entities & Counters**:
  - Waiting ROI boundary, entrance/exit lines, and dynamic lane dividers derived directly from `QueueROIConfig`.
  - Multi-part grounded service desks colored by operational state (`active` `#36D6C4`, `recommended` `#A78BFA`, `inactive` slate) + counter operator avatars.
  - `InstancedMesh` tracked pedestrians (`MAX_PEOPLE = 256`, pre-allocated zero-GC scratch `Vector3`/`Matrix4`/`Color` helpers) colored by role (`waiting`, `being_served`, `walking_through`, `outside`).
  - `LineSegments` velocity trails and `24x16` `InstancedMesh` 3D density heatmap columns + directional flow arrows (`Heatmap3DView.tsx`).
- **Resilience & Fallbacks**:
  - `probeWebGLRenderer()` / `detectSoftwareWebGL()` inspects `WEBGL_debug_renderer_info` and activates `30 FPS` `afterDraw()` pacing on software GL drivers (e.g., SwiftShader/llvmpipe).
  - Handles `webglcontextlost` and `webglcontextrestored`, full GPU geometry/material `.dispose()` on unmount, and explicit toggle to `SchematicFallback2D`.
