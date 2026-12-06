# Implementation Roadmap — Smart-PQTADA 2.0

1. **Stage 1–2 (Audit & Literature Verification)**: Complete forensic repository audit and verify 2021–2026 academic literature details.
2. **Stage 3 (Modular Architecture)**: Organize codebase into CV (`src/core/`), Research Engine (`src/research/`), Services (`src/services/`), Backend (`server.ts`), Dashboard (`src/components/`), Tests (`tests/`), and Documentation (`docs/research/`).
3. **Stage 4 (Computer Vision Engine)**: Implement `ByteTracker` (two-stage IoU + velocity tracking), `QueueROIAnalyzer` (polygon/zone + entry/exit line crossing), `DensityEstimator`, and `QueueStateEstimator`.
4. **Stage 5 (Uncertainty Engine)**: Implement multi-source observation uncertainty (bbox overlap occlusion, low-confidence ratio, track loss, canvas luminance/blur) and Non-Exchangeable Conformal Prediction intervals.
5. **Stage 6 (Hybrid Prediction Engine)**: Implement `M/M/1`, `M/M/c`, transient queue dynamics, OLS, Random Forest, Gradient Boosted Trees, Temporal State-Space baseline, and Hybrid uncertainty-propagated forecaster for 5/15/30-min horizons.
6. **Stage 7 (Decision Support & Allocation)**: Implement cost-constrained counter optimization $J(x)$ and 4-tier confidence-aware policy (`RECOMMEND`, `CAUTIOUS`, `ABSTAIN`, `MAINTAIN`) with admin approval workflow.
7. **Stage 8 (Full Dashboard Integration)**: Build responsive multi-module research & operations workbench covering all 20 required dashboard capabilities, live camera/video/image processing, interactive ROI editor, and Markdown/CSV/JSON report export.
8. **Stage 9–10 (Experimental Validation & QA)**: Run seeded Experiments A–H + statistical significance tests + full automated unit/integration test suite.
9. **Stage 11 (Publication Preparation)**: Populate all 20 publication documents in `docs/research/` strictly from verified code and executed experimental outputs.
