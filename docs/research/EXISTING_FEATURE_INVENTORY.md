# Existing Feature Inventory (Smart-PQTADA v1.0 Baseline)

| # | Feature | Original Location | Classification | Technical Findings & Limitations |
|---|---------|-------------------|----------------|----------------------------------|
| 1 | Image Upload & Processing | `services/image_processor.py` | **FULLY IMPLEMENTED AND VERIFIED** | Loads image, runs person detection, renders annotations & metrics. Lacks ROI distinction and uncertainty bounds. |
| 2 | Video Upload & Frame Sampling | `services/video_processor.py` | **IMPLEMENTED BUT NEEDS IMPROVEMENT** | Samples every `VIDEO_SAMPLE_INTERVAL` frames; averages counts independently per frame without tracking IDs. |
| 3 | Person Detection (YOLOv4-tiny / HOG+SVM) | `core/people_detector.py` | **IMPLEMENTED BUT NEEDS IMPROVEMENT** | Uses OpenCV DNN / HOG fallback; no ROI filtering, no occlusion metric, no calibrated confidence. |
| 4 | Multi-Object Tracking | — | **NOT IMPLEMENTED** | Absent in v1.0; causes double-counting and prevents entry/exit/service timing. |
| 5 | Queue Region (ROI) & Lane Filtering | — | **NOT IMPLEMENTED** | Counts every person in frame as a waiting customer. |
| 6 | Social Distancing Compliance | `core/social_distancing.py` | **IMPLEMENTED BUT NEEDS IMPROVEMENT** | Pairwise pixel distance (`<100px`) without homography calibration; must be kept separate from queue-state estimation. |
| 7 | Crowd Density Heatmap | `core/heatmap_generator.py` | **FULLY IMPLEMENTED AND VERIFIED** | 2D Gaussian kernel density + `COLORMAP_JET` visualization works as advertised for visual inspection. |
| 8 | Queue Flow Analysis | `core/flow_analyzer.py` | **PARTIALLY IMPLEMENTED** | Uses `mean(diff(frame_counts))`; cannot distinguish net flow from missed detections or passersby. |
| 9 | Waiting-Time Estimation | `services/queue_analyzer.py` | **PARTIALLY IMPLEMENTED** | Static `count * service_time` ignores active counters `c`, service variability, and queueing dynamics. |
| 10 | Peak-Time Prediction | `services/queue_analyzer.py` | **PLACEHOLDER OR MOCK IMPLEMENTATION** | Hardcoded static `PEAK_HOURS` dictionary; does not learn from observed arrival series. |
| 11 | Smart Alerts & Recommendations | `services/queue_analyzer.py` | **IMPLEMENTED BUT NEEDS IMPROVEMENT** | Static count/wait thresholds; lacks uncertainty awareness, staffing constraints, and abstention. |
| 12 | Analytics Dashboard Charts | `utils/analytics_generator.py` | **FULLY IMPLEMENTED AND VERIFIED** | Generates 3-panel image chart and 6-panel video summary chart accurately from computed metrics. |
| 13 | Uncertainty Quantification & Intervals | — | **NOT IMPLEMENTED** | No occlusion scoring, calibration, or conformal prediction intervals. |
| 14 | Multi-Horizon Forecasting (5/15/30 min) | — | **NOT IMPLEMENTED** | No temporal forecasting models or queueing dynamics simulation. |
| 15 | Adaptive Counter Allocation | — | **NOT IMPLEMENTED** | No constrained staffing optimization or cost-wait-risk trade-off. |
| 16 | Automated Test Suite | `README.md` (`tests/` absent) | **NOT IMPLEMENTED** | Documented as future work in README/CHANGELOG; zero unit/integration tests existed. |
