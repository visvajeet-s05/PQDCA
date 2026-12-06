# Future Work

1. **Field Validation on Multi-Camera Annotated CCTV Datasets**: Collect and audit real multi-week facility datasets (entry/exit timestamps, counter logs, and bounding-box ground truth) through the `DatasetView` chronological validator to measure domain-shift calibration in situ.
2. **WebGPU Point-Based Crowd Counting Fallback**: Integrate a lightweight ONNX/WebGPU point-localization head (inspired by Song et al., 2021) triggered automatically when `DensityEstimator` flags severe bounding-box overlap (`> 0.28`).
3. **Homography Plane Calibration**: Add interactive 4-point perspective calibration inside the Queue ROI editor for exact metric physical distance and queue-length estimation.
4. **Erlang-A Reneging & Abandonment Coupling**: Extend `queueingTheory.ts` from $M/M/c$ to $M/M/c+M$ (Erlang-A) following Koçaga (2024) to model customer balking and abandonment during extreme hospital or transit peak surges.
