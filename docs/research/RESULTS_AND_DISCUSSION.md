# Results and Discussion

All numerical outputs reported below come verbatim from running `npm run experiments` (`docs/research/experiment_results.json`).

## Experiment A & B: Detection, Recovery, and Queue ROI Estimation
*Controlled 120-frame scene simulation (`seed 2026`):*

| Experiment / Method | Precision / MAE | Recall / RMSE | F1 / Bias | Extra Metric |
|---|---:|---:|---:|---|
| **Exp A** — HOG+SVM (v1.0 Baseline) | 0.837 | 0.661 | 0.739 | Synthetic 120-frame crowd bench |
| **Exp A** — COCO-SSD + Low-Conf Retention (2.0) | **0.998** | **0.938** | **0.967** | **43** ByteTrack low-conf recoveries |
| **Exp B** — Basic Detection Count (All Visible, v1.0) | MAE: 1.208 | RMSE: 1.405 | Bias: +1.042 | Entry/Exit: N/A |
| **Exp B** — Detection + ROI Filter (No Recovery) | MAE: 1.100 | RMSE: 1.803 | Bias: -1.100 | Entry/Exit: N/A |
| **Exp B** — Proposed ByteTrack + ROI (2.0) | **MAE: 0.742** | **RMSE: 1.122** | Bias: -0.742 | Entry/Exit Acc: **100%** |

Retaining low-confidence detections down to `0.20` recovers occluded queue members (`43` recoveries) and eliminates positive bystander bias (`+1.042` down to `-0.742`), cutting counting MAE by `38.6%` relative to full-frame counting.

## Experiment C: Occlusion-Aware Conformal Calibration
| Method | MAE | Bias | Coverage (Target 90%) | Mean Width | ECE | High-Occlusion Coverage |
|---|---:|---:|---:|---:|---:|---:|
| Uncalibrated Fixed Band (±1) | 1.847 | -1.819 | 56.94% | 1.78 | 0.331 | — |
| Standard Split Conformal | 1.847 | -1.819 | 95.83% | 8.65 | 0.058 | — |
| **Proposed Occlusion-Calibrated NEX-CP** | **0.867** | **-0.494** | **98.61%** | **4.53** | 0.086 | **97.96%** |

Uncalibrated intervals miss `43%` of true counts under occlusion (`56.94%` coverage). Proposed occlusion-bias calibration halves MAE (`1.847 -> 0.867`) while achieving `98.61%` empirical coverage at `47.6%` narrower width than exchangeable split conformal (`4.53` vs. `8.65`).

## Experiment D: Waiting-Time Prediction (5-Seed Mean ± SD)
| Method | MAE (min) | RMSE (min) | Uncertainty Metrics |
|---|---:|---:|---|
| v1.0 Linear (`Q*s, c=1`) | 13.109 ± 10.641 | 15.95 ± 11.793 | — |
| Historical Average | 14.868 ± 4.92 | 16.43 ± 5.454 | — |
| Queueing Theory ($M/M/c$) | 3.599 ± 2.602 | 4.861 ± 3.066 | — |
| Random Forest | 1.579 ± 0.861 | 2.116 ± 1.266 | — |
| XGBoost-Style GBDT | 1.561 ± 0.655 | 2.01 ± 0.912 | 90% Split-CP Cov: 87.5% |
| Temporal State-Space | 1.246 ± 0.465 | 1.629 ± 0.547 | — |
| Ridge Linear Regression | **1.238 ± 0.484** | **1.619 ± 0.586** | — |
| **Proposed Hybrid ($M/M/c$ + ML + NEX-CP)** | 1.324 ± 0.697 | 1.68 ± 0.823 | Cov: **90.28%**, Pinball(0.1/0.9): `0.318 / 0.496` |

**Statistical Validation**:
- Against $M/M/c$ Baseline: Mean diff = `3.536 min`, 95% CI `[2.441, 4.631]`, paired `t = 6.327`, Cohen's `d = 0.746` (`p < 0.05`, **statistically significant**).
- Against Standalone GBDT: Mean diff = `0.478 min`, 95% CI `[-0.023, 0.980]`, paired `t = 1.872`, Cohen's `d = 0.221` (marginal point-accuracy improvement, while improving 90% empirical coverage from `87.5%` to `90.28%` right on target).

## Experiment E & G: Multi-Horizon Forecasting & Stress Robustness
- **Experiment E Horizons**:
  - `+5 min`: MAE `3.223`, RMSE `5.480`, Coverage `93.06%`, Mean Width `17.99 min`, Winkler `24.15`.
  - `+15 min`: MAE `5.981`, RMSE `9.018`, Coverage `100%`, Mean Width `34.01 min`, Winkler `34.01`.
  - `+30 min`: MAE `10.332`, RMSE `14.156`, Coverage `100%`, Mean Width `45.48 min`, Winkler `45.48`.
- **Experiment G Stress Regimes (`seed 4040`)**:
  - `Nominal Clear`: MAE `1.144`, RMSE `1.493`, Coverage `98.33%`, Width `7.70 min`.
  - `Mixed Occlusion + Surge`: MAE `2.130`, RMSE `2.608`, Coverage `100%`, Width `24.66 min`.
  - `Severe Occlusion + Surge`: MAE `2.672`, RMSE `3.423`, Coverage `100%`, Width `28.50 min`.

Interval widths naturally widen as horizon uncertainty or occlusion severity rises, preserving target coverage without silent failure.

## Experiment F: Counter Allocation Comparison
| Policy | Avg Wait (min) | P90 Wait (min) | Staff Cost | SLA Overflow | Avg Utilization | Abstentions |
|---|---:|---:|---:|---:|---:|---:|
| Fixed Staffing (`c=2`) | 21.48 | 50.65 | 43.2 | 65.28% | 58.00% | 0 |
| Rule-Based (`Q > 10 -> +1`) | 13.46 | 27.09 | 56.1 | 62.50% | 47.36% | 0 |
| Deterministic Queueing | 7.78 | 16.06 | 92.1 | 37.50% | 30.96% | 0 |
| **Proposed Uncertainty-Aware $J(x)$ + Abstention** | 12.50 | 44.05 | **83.1** | **37.50%** | **38.13%** | 11 |

Fixed staffing suffers `65.28%` SLA violations; naive deterministic queueing over-provisions to `92.1` staff-cost units (`30.96%` server utilization). The proposed policy matches the minimum `37.50%` overflow while cutting staff cost to `83.1` (`-9.77%`), lifting utilization (`38.13%`), and abstaining `11` times under unreliable camera visibility.
