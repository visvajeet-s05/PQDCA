# Project Forensic Audit — Smart-PQTADA

**Project:** Smart Public Queue Traffic Analyzer (Smart-PQTADA)
**Audit Scope:** Complete inspection of original Python/Gradio repository (`visvajeet-s05/PQDCA`) and Node.js 22 / TypeScript migration target.

---

## 1. Repository Inspection Summary

1. **Original Entry Point & Flow (`app.py` → `main.py` → `ui/interface.py`)**:
   - `app.py` invoked `main.main()`, which initialized `AppConfig`, instantiated stateless core modules (`PeopleDetector`, `SocialDistancingAnalyzer`, `HeatmapGenerator`, `FlowAnalyzer`), injected them into `QueueAnalyzerService`, `ImageProcessorService`, and `VideoProcessorService`, and launched a Gradio `Blocks` interface (`Soft` theme) on port `7860`.
   - In the AI Studio Node.js 22 runtime, Python/Gradio cannot execute directly, so the system was ported to an Express + Vite + React + TypeScript architecture (`server.ts` on `0.0.0.0:3000` + `src/`).

2. **Algorithmic Audit of Original v1.0 Modules**:
   - **Person Detection (`core/people_detector.py`)**: Attempted runtime download of `yolov4-tiny.weights` (~23 MB) and `yolov4-tiny.cfg` from GitHub, using OpenCV DNN (`YOLO_INPUT_SIZE=416`, `YOLO_CONFIDENCE=0.3`, `YOLO_NMS_THRESHOLD=0.4`) for COCO class `0` (`person`), with `cv2.HOGDescriptor_getDefaultPeopleDetector()` as fallback. *Limitation*: No ROI filtering, no occlusion metric, no calibrated confidence, and no tracking IDs.
   - **Social Distancing (`core/social_distancing.py`)**: Pairwise Euclidean pixel distance between bounding-box centroids against a fixed `MIN_DISTANCE_THRESHOLD=100` pixels. *Limitation*: Pixel distance is uncalibrated for camera perspective/depth and is not a measure of queue state.
   - **Density Heatmap (`core/heatmap_generator.py`)**: Sums isotropic 2D Gaussians (`sigma=50`) centered at detected centroids and applies `COLORMAP_JET`. *Limitation*: Purely visual overlay; does not compute density in physical/ROI space or correct for occlusion.
   - **Flow Analyzer (`core/flow_analyzer.py`)**: Computes `np.mean(np.diff(frame_counts))` across sampled frames (`VIDEO_SAMPLE_INTERVAL=10`). *Limitation*: Cannot distinguish people entering/exiting the queue from passersby or detector flicker; no tracking IDs.
   - **Wait-Time & Decision (`services/queue_analyzer.py`)**: Uses deterministic linear scaling `wait_time = count * SERVICE_TIMES[queue_type]` (where service times are hardcoded constants: College Office `2`, Hospital `5`, Railway Counter `3`, Supermarket `1` min), hard thresholds `<10` ("Go Now"), `10–20` ("Moderate Wait"), `>20` ("Come Later"), and static clock-hour lookup `PEAK_HOURS`. *Limitation*: Confuses total visible crowd count with waiting queue length, ignores multi-counter capacity (`M/M/c`), ignores arrival/service dynamics, has zero uncertainty propagation, and performs no counter allocation optimization.

3. **Dataset & Testing Audit**:
   - `data/` directory in the workspace is currently empty (`0` files); original README listed 5 sample `.mp4` files (`college_moderate_queue.mp4`, `college_queue_rush.mp4`, `hospital_queue_violations.mp4`, `railway_peak_crowd.mp4`, `supermarket_fast_flow.mp4`), none of which include frame-level bounding-box, tracking-ID, or individual waiting-time ground-truth annotations.
   - No `tests/` directory existed in the original repository (README explicitly noted `"when implemented"`).

---

## 2. Ten-Point Forensic Diagnostic Answers

1. **What is already working?**
   - Layered modular separation (`config/`, `core/`, `services/`, `utils/`, `ui/`), file format validation, image/video upload UI, bounding-box/banner annotation, Gaussian JET heatmap, analytical summary charts, and threshold-based alert formatting.
2. **What is partially implemented?**
   - Queue flow analysis (uses raw frame-count differences without identity tracking), peak-time recommendation (uses static hardcoded hour ranges rather than learned arrival patterns), and wait-time estimation (uses a single-multiplier heuristic `count * service_time` instead of queueing theory or empirical models).
3. **What is missing?**
   - Multi-object tracking (ByteTrack), configurable Queue ROI / service-zone / line-crossing logic, uncertainty quantification & prediction intervals, calibrated occlusion diagnostics, M/M/1 & M/M/c queueing models, multi-horizon (5/15/30-min) ML/hybrid forecasting, constrained counter-allocation optimization, confidence-aware abstention policy, live webcam interface, dataset quality/leakage validator, automated test suite, and experimental benchmarks.
4. **Which existing components should be retained?**
   - The layered architecture, environment-backed configuration (`AppConfig`), queue-type domain taxonomy (`College Office`, `Hospital`, `Railway Counter`, `Supermarket`), Gaussian heatmap visualization, social-distancing check (clearly separated from queue-state estimation), and image/video upload analysis workflows.
5. **Which algorithms should be replaced?**
   - HOG+SVM / uncalibrated single-frame crowd counting → **COCO-SSD / deep person detector + ByteTrack multi-object tracker + Queue ROI state estimator**.
   - Naive `np.diff(frame_counts)` flow rate → **Track-based entry/exit/service-completion event estimation**.
   - Linear `count * service_time` wait-time heuristic → **M/M/c queueing-theory baseline + Hybrid ML/Temporal forecasting + Non-exchangeable Conformal Prediction intervals**.
   - Static alert thresholds → **Cost-constrained counter optimization $J(x)=\alpha W(x)+\beta C(x)+\gamma R(x)$ + 4-tier confidence-aware abstention policy**.
6. **Which research modules must be developed?**
   - `ByteTracker` + `QueueROIAnalyzer` + `QueueStateEstimator`
   - `UncertaintyEngine` (occlusion/blur/tracking uncertainty + adaptive conformal intervals)
   - `QueueingTheoryEngine` (`M/M/1`, `M/M/c`, transient dynamics)
   - `HybridPredictionEngine` (Historical Avg, OLS, Random Forest, Gradient Boosted Trees, Temporal ARX/State-Space, Hybrid + NEX-CP)
   - `AdaptiveDecisionEngine` (constrained optimization + 4-tier `RECOMMEND`/`CAUTIOUS`/`ABSTAIN`/`MAINTAIN` policy)
   - `DatasetManager` + `ExperimentRunner` (Experiments A–H + statistical validation)
7. **What is the actual research gap?**
   - Prior works solve visual queue tracking (Gozler et al., 2022), queue-length ML comparison (Yeşilyurt et al., 2024), domain-agnostic crowd uncertainty (Ding et al., 2024), invisible-customer queueing theory (Kerner et al., 2025), non-exchangeable multi-step conformal intervals (Schlembach et al., 2024/2025), and uncertain-arrival staffing (Koçaga, 2024) in isolation. None propagate **calibrated visual observation uncertainty** (from occlusion, low-confidence tracks, and image degradation) through **hybrid queueing-ML multi-horizon forecasts** into **cost-constrained counter allocation with explicit abstention**.
8. **What is the proposed final architecture?**
   - Six-stage pipeline: `Media/Operational Acquisition → CV Engine (Detector + ByteTrack + Queue ROI) → Queue State & Uncertainty Engine → Hybrid Queueing + ML Prediction Engine (5/15/30 min + NEX-CP) → Constrained Allocation & Confidence-Aware Abstention Engine → Unified Research & Operations Dashboard`.
9. **What datasets and annotations are required?**
   - Crowd counting benchmarks (ShanghaiTech, UCF-QNRF, NWPU-Crowd) only evaluate static counts; tracking benchmarks (MOT17, MOT20) evaluate `IDF1`/`HOTA`/`MOTA`; **custom queue datasets** require per-person `trackId`, `queueEntryTime`, `queueExitTime`, `serviceStartTime`, `serviceCompletionTime`, `counterId`, `regionMembership`, `occlusionLevel`, and `activeCounters`.
10. **What is the complete development sequence?**
    - Audit (Stage 1) → Literature Verification (Stage 2) → Modular Architecture (Stage 3) → CV Tracking & ROI (Stage 4) → Uncertainty Engine (Stage 5) → Hybrid Forecasting (Stage 6) → Adaptive Counter Allocation & Abstention (Stage 7) → Dashboard Integration (Stage 8) → Experiments A–H & Ablation (Stage 9) → Automated QA Tests (Stage 10) → Research Documentation (Stage 11).
