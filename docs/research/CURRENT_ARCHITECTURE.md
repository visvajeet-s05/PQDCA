# Current Architecture (v1.0 Baseline vs. Runtime Migration)

## Original v1.0 Layered Architecture

```
Presentation Layer (Gradio Blocks - ui/)
  ├── ui/interface.py, components.py, event_handlers.py, styles.py
  ↓
Service Layer (services/)
  ├── ImageProcessorService
  ├── VideoProcessorService
  └── QueueAnalyzerService
  ↓
Core Computer Vision & Heuristics (core/)
  ├── PeopleDetector (YOLOv4-tiny / HOG+SVM)
  ├── SocialDistancingAnalyzer
  ├── HeatmapGenerator
  └── FlowAnalyzer
  ↓
Utilities & Config (utils/, config/)
```

## AI Studio Runtime Migration (Node.js 22 / TypeScript)

Because the AI Studio container provides Node.js 22 without a Python/OpenCV runtime, the baseline v1.0 was ported to:
- `server.ts`: Express server on `0.0.0.0:3000` exposing `/api/health`, `/api/config`, and Vite middleware.
- `src/`: Modular TypeScript mirrors of `config/`, `core/`, `services/`, `utils/`, using TensorFlow.js `@tensorflow-models/coco-ssd` and HTML5 Canvas for real client-side inference and rendering.

## Baseline Architectural Deficiencies

1. **Stateless Frame Processing**: Frames are analyzed in isolation without persistent track memory (`ByteTrack`).
2. **Global Crowd Conflation**: No spatial separation between queue waiting zones, service counters, and pedestrian walkways.
3. **Zero Uncertainty Propagation**: Downstream wait times and alerts treat point counts as exact truth.
4. **No Operational State**: Missing active counter count $c$, staff capacity constraints, and cost parameters.
5. **No Research Validation Loop**: No dataset schema validator, chronological train/cal/test splitter, or automated benchmark harness.
