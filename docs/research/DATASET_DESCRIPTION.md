# Dataset Description & Schema Governance

## 1. Environment Transparency Statement
Inspection of the imported repository workspace confirmed that `/data/` contained zero pre-bundled `.mp4` videos or ground-truth queue logs. Accordingly:
- **Live Vision Execution**: Real browser inference runs on user-uploaded images/videos and webcam streams using TensorFlow.js `COCO-SSD` without fabricated outputs.
- **Controlled Benchmark Datasets**: Reproducible Experiments A–H run on seeded discrete-event queue trajectories (`generateControlledQueueBenchmark` in `src/research/datasetManager.ts`) and a controlled 120-frame multi-actor synthetic ROI tracking benchmark (`src/research/experiments.ts`). All reports explicitly disclose that these are controlled synthetic benchmarks, not external real-world CCTV datasets (e.g., MOT17 or ShanghaiTech).

## 2. Custom CCTV Queue CSV Schema (`validateCustomQueueDataset`)
Operators and researchers can upload custom annotated CSV logs via the **Dataset & Benchmarks** module using the mandatory schema:
`timestamp, cameraId, personTrackId, queueEntryTime, queueExitTime, serviceStartTime, serviceCompletionTime, counterId, regionMembership, occlusionLevel, activeCounters`

## 3. Data Integrity & Leakage Prevention
- **Deduplication**: Flags and removes exact `(timestamp, cameraId, personTrackId, counterId)` duplicates.
- **Validity Filtering**: Rejects rows with missing mandatory fields, zero/negative `activeCounters`, or `queueExitTime < queueEntryTime`.
- **Strict Chronological Split**: Enforces `70% Train / 15% Calibration / 15% Test` ordered strictly by timestamp (`splitChronologically`), flagging unsorted inputs to prevent temporal data leakage.
