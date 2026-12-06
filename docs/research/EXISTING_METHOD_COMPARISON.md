# Existing Method Comparison

| Method / Work | Visual Tracking | ROI Queue vs. Crowd | Observation Uncertainty | Multi-Horizon Forecasting | Conformal Time-Series Intervals | Cost-Constrained Counter Optimization | Confidence Abstention |
|---|---|---|---|---|---|---|---|
| Smart-PQTADA v1.0 | No | No | No | No | No | No | No |
| Song et al. (2021) P2PNet | No | No | No | No | No | No | No |
| Zhang et al. (2022) ByteTrack | Yes | No | No | No | No | No | No |
| Gozler et al. (2022) | Yes | Yes | No | No | No | No | No |
| Yeşilyurt et al. (2024) | No | Partial | No | No | No | No | No |
| Ding et al. (2024) | No | No | Feature-level | No | No | No | No |
| Kerner et al. (2025) | N/A | N/A | Analytical | Queueing | No | No | No |
| Koçaga (2024) | N/A | N/A | Arrival-rate | Analytical | No | Yes (Erlang-A) | No |
| Schlembach et al. (2025) | N/A | N/A | Statistical | Multi-step | Yes (nmtCP) | No | No |
| **Smart-PQTADA 2.0 (Ours)** | **Yes (ByteTrack)** | **Yes (Multi-zone)** | **Yes (Multi-source)** | **Yes (5/15/30m Hybrid)** | **Yes (NEX-CP)** | **Yes ($J(x)$)** | **Yes (4-tier)** |
