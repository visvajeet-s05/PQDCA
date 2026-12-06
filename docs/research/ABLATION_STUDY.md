# Ablation Study (Experiment H)

All metrics below are reproduced verbatim from `docs/research/experiment_results.json` (`experimentH_Ablation`):

| Variant | MAE (min) | RMSE (min) | Observation |
|---|---:|---:|---|
| `w/o Queueing-Theory Features` | 8.616 | 9.469 | Removing $M/M/c$ utilization, Erlang-C, and backlog terms triples error because tree splits alone fail to extrapolate congestion curves. |
| `w/o ML Residual Correction (Pure M/M/c)` | 4.188 | 5.912 | Pure steady-state queueing under-fits non-stationary arrival waves and stochastic service jitter. |
| `w/o Occlusion Uncertainty Calibration` | 2.550 | 3.495 | Slightly lower point MAE (`2.550`) than full (`2.640`) on this seed, but marginally worse RMSE (`3.495` vs. `3.486`) and loses calibrated coverage bounds (`56.94%` uncalibrated vs. `98.61%` in Exp C). |
| **Full Proposed Smart-PQTADA 2.0** | **2.640** | **3.486** | Best RMSE (`3.486`) paired with calibrated NEX-CP coverage (`90.28%` in Exp D / `98.61%` in Exp C) and low-reliability abstention. |

The ablation confirms that **physics-informed queueing features** contribute the largest single error reduction (`8.616 -> 2.640`), **ML residual modeling** eliminates non-stationary drift (`4.188 -> 2.640`), and **occlusion-aware conformal calibration** guarantees safety coverage without harming tail RMSE.
