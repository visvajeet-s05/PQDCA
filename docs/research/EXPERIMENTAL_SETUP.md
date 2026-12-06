# Experimental Setup

All reproducible experiments (A–H) are implemented in TypeScript inside `src/research/experiments.ts` and executed cleanly via `npm run experiments` (`scripts/run_experiments.ts`) or `GET /api/experiments`.

## 1. Benchmark Configurations
- **Seeds Evaluated**: `5` deterministic Mulberry32 PRNG seeds `[2026, 2027, 2028, 2029, 2030]` for Experiment D and `[2026]`/`[4040]` for single-trajectory stress, calibration, allocation, and ablation analyses (`steps = 360` minutes per trajectory; `steps = 300` for Experiment G).
- **Chronological Partitioning**: Strict temporal split `65% Train (234 steps) / 15% Calibration (54 steps) / 20% Test (72 steps)` (`splitChronologically`), ensuring zero future leakage.
- **Target Nominal Conformal Coverage**: $1 - \alpha = 0.90$ ($\alpha = 0.10$), NEX-CP decay $\rho = 0.985$.
- **Queue Operational Parameters (Experiment F)**: Service rate $\mu = 0.35$ customers/min per counter, `maxCounters = 5`, `availableStaff = 5`, `slaWaitThresholdMin = 10` minutes, `hourlyStaffCost = 18` units/hr.
- **Experiments Executed**:
  - **Exp A**: Controlled 120-frame crowd detection & low-confidence tracking recovery simulation.
  - **Exp B**: Raw count vs. ROI filter vs. ByteTrack+ROI state estimation.
  - **Exp C**: Queue count uncertainty calibration (`Uncalibrated`, `Split-CP`, `Occlusion-Calibrated NEX-CP`).
  - **Exp D**: Waiting-time prediction across 8 models (`v1.0 Linear`, `M/M/c`, `Historical Avg`, `Ridge`, `Random Forest`, `XGBoost-Style GBDT`, `Temporal State-Space`, `Proposed Hybrid`).
  - **Exp E**: Multi-horizon forecasting (`5 / 15 / 30` min).
  - **Exp F**: Counter allocation comparison (`Fixed`, `Rule-Based`, `Deterministic M/M/c`, `Proposed Uncertainty-Aware J(x) + Abstention`).
  - **Exp G**: Stress robustness across `Clear`, `Mixed Occlusion + Surge`, and `Severe Occlusion + Surge`.
  - **Exp H**: Component ablation study.
- **Statistical Testing**: Paired two-sided $t$-test, $95\%$ confidence interval, and Cohen's $d$ effect size over paired absolute errors on test samples.
