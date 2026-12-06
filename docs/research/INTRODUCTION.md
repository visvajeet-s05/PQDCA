# Introduction

Queue congestion in public service environments degrades citizen satisfaction, increases operational bottlenecks, and strains staff allocation. Although closed-circuit television (CCTV) cameras are widely deployed in campus offices, hospitals, railway terminals, and retail checkouts, automated camera feeds rarely translate raw visual observations into actionable, reliability-aware staffing decisions.

First-generation vision queue tools—exemplified by our initial baseline migration of `PQDCA` (v1.0)—exhibited four fundamental limitations discovered during our forensic audit:
1. **Conflation of crowd presence with queue membership**: Every detected pedestrian in a frame was counted as a waiting customer, misclassifying staff at counters and passersby walking past the queue.
2. **Brittle detection without temporal tracking**: Classical single-frame `HOG+SVM` detectors suffered low recall under partial occlusion (`0.661` in our controlled scene benchmark) and lacked cross-frame identity tracking (`ByteTrack`), preventing reliable entry/exit arrival-rate estimation.
3. **Deterministic wait-time over-simplification**: Waiting time was calculated as `W = count * fixed_service_time`, ignoring multi-counter capacity $c$, utilization $\rho = \lambda / (c\mu)$, Erlang-C delay probability, and non-stationary arrival surges.
4. **Absence of uncertainty propagation**: Occluded crowds systematically undercount visible pedestrians, yet point estimates were passed straight into static advisories (`Go Now / Come Later`) without reliability checks or constrained counter allocation.

**Smart-PQTADA 2.0** addresses these gaps end-to-end in a browser-and-Node.js operational workstation. Real image, video, and live webcam frames execute client-side via TensorFlow.js `COCO-SSD` (`lite_mobilenet_v2` or `mobilenet_v2`), two-stage `ByteTrack`, and ROI state estimation, while controlled discrete-event benchmarks verify the downstream forecasting, conformal uncertainty calibration, and adaptive counter allocation layers under deterministic seeds.
