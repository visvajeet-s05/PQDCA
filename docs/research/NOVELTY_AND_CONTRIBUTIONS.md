# Novelty and Contributions

## Non-Claims (Honesty Boundaries)
We explicitly state that we do **not** claim algorithmic invention for:
- `COCO-SSD` / `YOLO` object detection or `ByteTrack` multi-object association individually;
- Classical $M/M/1$ / $M/M/c$ Erlang-C equations or standalone Ridge/RF/GBDT regression;
- Non-exchangeable conformal prediction (established by Schlembach et al., 2025).

## Architectural & Methodological Contributions
1. **End-to-End Visual Uncertainty Propagation**: Rather than discarding visual quality signals after detection, Smart-PQTADA 2.0 extracts pairwise bounding-box overlap, ByteTrack Stage 2 low-confidence recovery rates, estimated ID switches, and pixel-level brightness/blur diagnostics, propagating calibrated queue intervals $[\hat{Q}_{low}, \hat{Q}_{high}]$ through queueing forecasting and SLA risk scoring.
2. **Role-Isolated Queue State Estimation**: Separates `waiting` customers in configurable ROI zones from `being_served`, `walking_through`, and `outside` pedestrians, decoupling physical distancing analytics from service-demand estimation.
3. **Physics-Informed Hybrid Wait Forecasting with NEX-CP**: Combines exact $M/M/c$ state-conditioned backlog priors with chronologically trained Ridge + GBDT residual learners and exponentially decayed conformal intervals ($\rho = 0.985$), while explicitly suppressing multi-step temporal forecasting on isolated single-frame images.
4. **Constrained Counter Allocation with Confidence-Aware Abstention**: Evaluates $J(x) = \alpha W(x) + \beta C(x) + \gamma R(x)$ within staff and operating-hour bounds, issuing `ABSTAIN` under severe visibility loss and enforcing administrator confirmation prior to staffing adjustments.
