# Research Gap Synthesis

Detailed comparative analysis against the 2021–2026 literature (`LITERATURE_REVIEW_2021_2026.md`, `RESEARCH_GAP_ANALYSIS.md`, `EXISTING_METHOD_COMPARISON.md`) reveals four persistent gaps:

1. **Disconnection Between Vision Uncertainty and Queueing Theory**: Crowd counting models (Song et al., 2021; Ding et al., 2024) produce visual count or density estimates without propagating occlusion-induced variance into Erlang-C waiting-time predictors, while OR staffing works (Koçaga, 2024; Kerner et al., 2025) typically assume sensor or log telemetry rather than degraded CCTV video streams.
2. **Lack of Queue-Role Disambiguation in Lightweight Web Deployments**: Many legacy queue analyzers report total visible pedestrians rather than isolating waiting customers inside a queue ROI from service staff and walk-through traffic.
3. **Failure of Exchangeable Intervals Under Queue Surges**: Applying fixed heuristic margins or unweighted split conformal bounds yields either severe under-coverage during occlusion/surges (`56.94%` uncalibrated in Experiment C) or overly conservative widths (`8.65` persons in standard split conformal).
4. **Absence of Automated Abstention in Counter Allocation**: Most decision-support dashboards emit deterministic recommendations regardless of frame blur, low-light degradation, or high tracking fragmentation, creating staffing risk if acted upon blindly.

Smart-PQTADA 2.0 directly closes these four gaps via explicit uncertainty propagation from pixel diagnostics to decision abstention.
