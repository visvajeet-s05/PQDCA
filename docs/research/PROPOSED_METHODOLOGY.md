# Proposed Methodology

The **Smart-PQTADA 2.0** pipeline operates across five sequential stages:

1. **Stage 1 — Multi-Object Detection & Two-Stage ByteTrack (`src/core/peopleDetector.ts`, `src/core/byteTracker.ts`)**:
   - Runs client-side TensorFlow.js `COCO-SSD` (`lite_mobilenet_v2` / `mobilenet_v2`) with a low detection floor (`<= 0.20`).
   - Partitions boxes into high-confidence (`>= 0.48`) and low-confidence (`0.20–0.48`). Constant-velocity prediction associates high-confidence boxes first (Stage 1) and recovers occluded tracks via Stage 2 low-confidence IoU/distance matching.
2. **Stage 2 — Queue ROI & Role Classification (`src/core/queueRoi.ts`, `src/core/densityEstimator.ts`)**:
   - Assigns each confirmed track into `waiting`, `being_served`, `walking_through`, or `outside` based on normalized `waitingArea`/`serviceArea` geometry, lane assignment, and velocity filtering.
   - Detects entrance/exit line crossings and service completions across multi-frame sequences.
3. **Stage 3 — Scene Quality & Occlusion-Calibrated NEX-CP (`src/core/queueStateEstimator.ts`, `src/research/uncertaintyEngine.ts`)**:
   - Computes pairwise IoU overlap, low-confidence track fraction, ID-switch rate, luminance, and Laplacian-variance blur.
   - Outputs reliability score $r_t$, visibility label, occlusion-bias-corrected queue count $\hat{Q}_{cal}$, and non-exchangeable conformal interval $[\hat{Q}_{low}, \hat{Q}_{high}]$.
4. **Stage 4 — Hybrid Wait-Time & Multi-Horizon Predictor (`src/research/queueingTheory.ts`, `src/research/predictionModels.ts`, `src/research/congestionForecaster.ts`)**:
   - Computes exact $M/M/1$ and $M/M/c$ Erlang-C waiting times with smooth overload regularization.
   - Trains Ridge linear and Gradient-Boosted Decision Tree (GBDT) residual correctors on top of the $M/M/c$ physics prior using strict chronological splits, calibrating asymmetric normalized NEX-CP intervals ($\rho = 0.985$).
   - Generates 5-, 15-, and 30-minute forecasts when temporal history exists; refuses multi-step forecasting on isolated single frames.
5. **Stage 5 — Constrained Allocation & Confidence-Aware Policy (`src/research/decisionEngine.ts`)**:
   - Evaluates $J(x) = \alpha W(x) + \beta C(x) + \gamma R(x)$ across all feasible counter counts bounded by $[c_{\min}, \min(c_{\max}, N_{\text{staff}})]$.
   - Applies four-tier decision gating (`RECOMMEND`, `CAUTIOUS`, `ABSTAIN`, `MAINTAIN`) with causal explanations and mandatory human approval.
