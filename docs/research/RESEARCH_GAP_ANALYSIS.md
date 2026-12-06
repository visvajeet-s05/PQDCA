# Research Gap Analysis

## Synthesis of Existing Research

1. **Vision-only queue monitors** (Gozler et al., 2022; Yeşilyurt et al., 2024) extract queue length or waiting estimates using deterministic point predictions. They do not quantify observation reliability under occlusion, lighting degradation, or tracking fragmentation.
2. **Uncertainty-aware vision models** (Ding et al., 2024) improve crowd-counting generalization but terminate at the image-counting stage without downstream queueing dynamics or staffing decisions.
3. **Theoretical queueing & staffing models** (Kerner et al., 2025; Koçaga, 2024) show that unobserved customers and uncertain arrival rates degrade waiting-time prediction and staffing optimality, yet rely on idealized/synthetic observation noise models rather than real visual detector/tracker uncertainty signals.
4. **Conformal time-series calibration** (Schlembach et al., 2025) guarantees valid multi-step prediction intervals under non-exchangeability, but has not been coupled end-to-end with visual occlusion uncertainty and cost-constrained counter allocation with an abstention policy.

## Evidence-Based Research Gap

There is a specific methodological gap between **imperfect visual queue observation** and **cost-constrained service-counter allocation**:
- Existing systems pass raw visual point estimates $\tilde{Q}_t$ into deterministic wait-time or staffing rules, causing **silent overconfidence** (false `"Go Now"` recommendations under occlusion underruns, or unnecessary staffing costs under false-positive spikes).
- **Proposed Methodological Difference:** We introduce an end-to-end **uncertainty propagation bridge** connecting:
  1. Visual observation diagnostics (pairwise bounding-box IoU occlusion, low-confidence track recovery ratio, image contrast/blur) → calibrated queue interval $[\hat{Q}_{low}, \hat{Q}_{high}]$ via non-exchangeable conformal calibration;
  2. Queueing-theory ($M/M/c$) + ML residual multi-horizon (5/15/30-min) forecasting over the propagated state interval;
  3. Risk-aware constrained counter optimization $J(x) = \alpha W(x) + \beta C(x) + \gamma R(x)$ paired with a **4-tier confidence-aware abstention policy** (`RECOMMEND`, `CAUTIOUS`, `ABSTAIN`, `MAINTAIN`).
