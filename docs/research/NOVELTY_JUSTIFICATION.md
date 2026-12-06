# Novelty Justification

## Explicit Non-Claims
We do **not** claim novelty for:
- Using deep object detection (`COCO-SSD` / `YOLO`) or `ByteTrack` individually.
- Computing $M/M/c$ Erlang-C waiting times or using Random Forest / Gradient Boosting / LSTM individually.
- Non-exchangeable conformal prediction itself (established by Schlembach et al., 2025).
- Rendering a queue analytics web dashboard.

## Specific Methodological Contributions
Our contribution lies strictly in the **coupled uncertainty-propagation pipeline and decision policy**, evaluated via controlled comparative and ablation experiments:

1. **Occlusion-Calibrated Visual-to-Queue State Bridge:** Distinguishing actual waiting customers from served/walk-through pedestrians via configurable multi-zone ROI + ByteTrack entry/exit tracking, and transforming visual degradation metrics (IoU overlap, low-confidence track recovery fraction, luminance/sharpness) into calibrated queue count bounds $[\hat{Q}_{low}, \hat{Q}_{high}]$.
2. **Physics-Informed Hybrid Horizon Forecasting with NEX-CP:** Fusing $M/M/c$ queueing-theory nonlinear delay features with chronologically trained residual regressors and exponentially weighted non-exchangeable conformal intervals across 5-, 15-, and 30-minute horizons.
3. **Uncertainty-Propagated Counter Allocation with Abstention:** Solving constrained counter allocation $J(x) = \alpha W(x) + \beta C(x) + \gamma R(x)$ where risk $R(x)$ explicitly integrates upper-bound congestion under $\hat{Q}_{high}$, governed by a 4-tier policy that **abstains and requests human verification** when visual reliability falls below calibrated thresholds.
