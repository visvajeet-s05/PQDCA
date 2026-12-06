# Literature Review (2021–2026)

All bibliographic details below were verified against official proceedings and publisher records.

## 1. Point-Based Crowd Counting & Localization
- **Song, Q., Wang, C., Jiang, Z., Wang, Y., Tai, Y., Wang, C., Li, J., Huang, F., & Wu, Y. (2021).** *Rethinking Counting and Localization in Crowds: A Purely Point-Based Framework (P2PNet).* IEEE/CVF International Conference on Computer Vision (ICCV 2021).
  - **Methodology:** Predicts point proposals and one-to-one Hungarian matching directly against head point annotations without intermediate density maps.
  - **Datasets:** ShanghaiTech Part A/B, UCF-QNRF, NWPU-Crowd.
  - **Metrics:** MAE, MSE, nAP.
  - **Contribution & Limitations:** Achieves strong localization + counting simultaneously, but outputs static crowd totals without queue ROI segmentation, temporal identity tracking, or waiting-time/staffing propagation.

## 2. Multi-Object Tracking under Occlusion
- **Zhang, Y., Sun, P., Jiang, Y., Yu, D., Weng, F., Yuan, Z., Luo, P., Liu, W., & Wang, X. (2022).** *ByteTrack: Multi-Object Tracking by Associating Every Detection Box.* European Conference on Computer Vision (ECCV 2022).
  - **Methodology:** Two-stage association matching high-confidence detections first, then recovering occluded objects by matching low-confidence detection boxes with remaining tracklets via Kalman motion prediction and IoU.
  - **Datasets:** MOT17, MOT20, HiEve, BDD100K.
  - **Metrics:** MOTA, IDF1, HOTA, IDs.
  - **Contribution & Limitations:** Substantially reduces missed tracks under partial occlusion, but does not estimate queue-specific uncertainty intervals, waiting-time dynamics, or service-counter staffing.

## 3. Vision-Based Queue Tracking & Waiting-Time Estimation
- **Gozler, D., Isik, B., & Topal, C. (2022).** *A Real-time Queue Tracking Method for Waiting Time Estimation.* 30th IEEE Signal Processing and Communications Applications Conference (SIU 2022).
  - **Methodology:** Combines real-time person detection/tracking with queue-region monitoring to estimate customer waiting times.
  - **Metrics:** Queue count error, waiting-time error, FPS.
  - **Contribution & Limitations:** Demonstrates real-time feasibility of visual queue monitoring, but relies on deterministic point counts without calibrated occlusion uncertainty or adaptive counter optimization.

- **Yeşilyurt, M. E., Güzel, M. S., & Sezer, E. A. (2024).** *A Comparison of Machine Learning Methods for Queue Length Detection.* Communications Faculty of Sciences University of Ankara Series A2-A3: Physical Sciences and Engineering (DergiPark, 2024).
  - **Methodology:** Benchmarks classical and modern machine learning regressors/classifiers for queue-length estimation from visual/operational features.
  - **Metrics:** Accuracy, MAE, RMSE.
  - **Contribution & Limitations:** Validates ML-based queue-length estimation, yet focuses on point prediction rather than multi-horizon conformal intervals or staffing decisions.

## 4. Domain Adaptation & Uncertainty-Guided Crowd Counting
- **Gao, J., Han, T., Yuan, Y., & Wang, Q. (2023).** *Domain-Adaptive Crowd Counting via High-Quality Image Translation and Density Reconstruction.* IEEE Transactions on Neural Networks and Learning Systems (TNNLS 2023).
  - **Methodology:** Translates source crowd images to target styles and reconstructs density maps to mitigate cross-scene domain shift.
  - **Limitations:** Addresses visual domain shift for static counting; does not model temporal service queues or decision abstention.

- **Ding, G., Liu, L., Chen, Z., & Chen, C. W. (2024).** *Domain-Agnostic Crowd Counting via Uncertainty-Guided Style Diversity Augmentation.* ACM International Conference on Multimedia (ACM MM 2024).
  - **Methodology:** Uses uncertainty-guided feature style augmentation to improve out-of-domain generalization in crowd counting.
  - **Datasets:** Cross-domain splits across ShanghaiTech, UCF-QNRF, JHU-Crowd++.
  - **Contribution & Limitations:** Demonstrates that uncertainty estimation improves visual robustness under domain shift, though uncertainty remains internal to visual feature augmentation rather than propagated to queueing optimization and abstention.

## 5. Queueing with Partial Visibility & Uncertain Arrival Rates
- **Kerner, Y., Roet-Green, R., Senderovich, A., Shaposhnik, Y., & Yuan, Y. (2025).** *Waiting Time Prediction with Invisible Customers.* Manufacturing & Service Operations Management (INFORMS, 2025).
  - **Methodology:** Analyzes delay prediction when a subset of customers/queue state is unobservable ("invisible customers").
  - **Contribution & Limitations:** Proves theoretically and empirically that unobserved queue state distorts waiting-time predictions, motivating our explicit propagation of visual occlusion uncertainty into waiting-time intervals.

- **Koçaga, Y. L. (2024).** *Universally Optimal Staffing of Erlang-A Queues Facing Uncertain Arrival Rates.* Operations Research Letters (Elsevier, 2024).
  - **Methodology:** Studies staffing policies for multi-server Erlang-A queues when arrival rate $\lambda$ is uncertain rather than known exactly.
  - **Contribution & Limitations:** Establishes theoretical foundations for staffing under parameter uncertainty, assuming stochastic arrival uncertainty rather than computer-vision occlusion & tracking uncertainty from CCTV streams.

## 6. Non-Exchangeable Multi-Step Conformal Forecasting
- **Schlembach, F., Smirnov, E., Koprinska, I., & Winands, M. H. M. (2025, online/originating 2024).** *Conformal multistep-ahead multivariate time-series forecasting.* Machine Learning (Springer), Vol. 114, Article 165, DOI: `10.1007/s10994-024-06722-9`.
  - **Methodology:** Introduces non-exchangeable multi-target conformal prediction (`nmtCP`) accounting for temporal dependence and distribution drift across multi-step horizons.
  - **Contribution & Limitations:** Resolves invalid coverage from naive exchangeable split conformal prediction on time series; provides the statistical grounding for our exponentially weighted non-exchangeable conformal calibration across 5/15/30-min queue horizons.
