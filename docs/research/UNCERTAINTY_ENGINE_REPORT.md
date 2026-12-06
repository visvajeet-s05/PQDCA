# Uncertainty Engine Report

## 1. Objective
Quantify visual observation uncertainty from real camera frames so queue counts are never treated as exact ground truth under occlusion, low-confidence tracking, or degraded lighting/blur.

## 2. Multi-Source Uncertainty Formulation (`src/research/uncertaintyEngine.ts`)
For each frame or tracking state, four continuous degradation signals are extracted:
1. **Overlap Occlusion (`overlapOcclusion`)**: Derived from `DensityEstimator` mean pairwise bounding-box IoU overlap across detected pedestrians.
2. **Low-Confidence Track Fraction (`lowConfidenceRatio`)**: Share of active ByteTrack tracks either recovered via Stage 2 low-confidence association (`0.20 <= score < 0.48`) or displaying confidence `< 0.55`.
3. **Tracking Instability (`trackingInstability`)**: Estimated ID-switch rate normalized by active track count.
4. **Scene Degradation (`sceneDegradation`)**: Luminance (`meanBrightness < 65` or `> 225`) and Laplacian-variance blur (`blurScore < 12`) computed directly on RGBA canvas pixels in `src/core/queueStateEstimator.ts`.

Combined reliability score:
$$r = \text{clip}\left(1 - (0.38 o_{occ} + 0.25 r_{low} + 0.20 i_{trk} + 0.17 d_{scene}),\, 0.05,\, 0.99\right)$$

## 3. Occlusion-Bias Correction & Non-Exchangeable Conformal Bounds
Because visual occlusion causes systematic undercounting, raw waiting counts $Q_{raw}$ are bias-adjusted using pairwise overlap density (`DensityEstimator`) and low-confidence fractions into $\hat{Q}_{cal}$, bounded asymmetrically by weighted conformal residuals:
- Asymmetric lower/upper margin around $\hat{Q}_{cal}$ with exponentially decayed non-exchangeable calibration weights (`computeWeightedConformalQuantile`, decay $\rho = 0.985$).
- Target nominal coverage: $1 - \alpha = 0.90$.

## 4. Controlled Benchmark Verification (Experiment C, `docs/research/experiment_results.json`)
| Method | MAE | Bias | 90% Coverage | Mean Width | ECE | High-Occlusion Coverage |
|---|---:|---:|---:|---:|---:|---:|
| Uncalibrated Fixed Band (±1) | 1.847 | -1.819 | 56.94% | 1.78 | 0.331 | — |
| Standard Split Conformal | 1.847 | -1.819 | 95.83% | 8.65 | 0.058 | — |
| Proposed Occlusion-Calibrated NEX-CP | **0.867** | **-0.494** | **98.61%** | **4.53** | 0.086 | **97.96%** |

Uncalibrated intervals fail severely under occlusion (`56.94%` coverage), while standard exchangeable split conformal requires nearly double the interval width (`8.65` vs. `4.53`).
