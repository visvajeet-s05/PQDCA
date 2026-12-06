# Technical Gap Analysis (v1.0 → Smart-PQTADA 2.0)

| Domain | v1.0 State | Required 2.0 Capability | Technical Gap |
|--------|------------|-------------------------|---------------|
| **Detection** | Single-frame person boxes | Configurable detector backend + ROI filtering + latency telemetry | No ROI filtering, no model selector, no inference FPS benchmarking |
| **Tracking** | None | Two-stage ByteTrack (high/low confidence IoU + velocity prediction) | Missing persistent IDs, lost-track recovery, and entry/exit event detection |
| **Queue State** | Raw total person count | `Waiting`, `Being Served`, `Walking Through`, `Outside` segmentation | Conflates passersby and served customers with waiting queue length |
| **Uncertainty** | None | Occlusion + blur + tracking + low-conf scoring + Non-Exchangeable Conformal intervals | Treats noisy detection count as exact; no interval coverage or calibration |
| **Queueing Theory** | `Q * service_time` | `M/M/1`, `M/M/c` (Erlang-C), finite-horizon $Q(t+1)=\max(0,Q(t)+A(t)-S(t))$ | Ignores multi-server capacity $c$, arrival flow, and transient stability |
| **ML Forecasting** | Static `PEAK_HOURS` table | Chronological Historical Avg, OLS, Random Forest, GBDT, Temporal ARX, Hybrid | No learned temporal forecasting across 5, 15, and 30-min horizons |
| **Allocation** | Static alerts | Constrained $J(x)=\alpha W(x)+\beta C(x)+\gamma R(x)$ across $[c_{\min}, \min(c_{\max}, \text{staff})]$ | No staffing constraints, no cost-wait-risk trade-off, no admin approval gate |
| **Decision Policy** | 3-level wait threshold | 4-tier (`RECOMMEND`, `CAUTIOUS`, `ABSTAIN`, `MAINTAIN`) with causal explanation | Never abstains under unreliable observation / severe occlusion |
| **Validation & QA** | Zero tests | Automated unit/integration tests + Experiments A–H + Dataset leakage checks | No tests, no benchmark harness, no statistical paired testing |
