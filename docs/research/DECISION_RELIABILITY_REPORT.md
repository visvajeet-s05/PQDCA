# Decision Reliability & Abstention Policy Report

## 1. Objective
Prevent unsafe automated staffing recommendations when camera visibility degrades, tracking fragments, or prediction intervals cross SLA decision boundaries without adequate confidence.

## 2. Four-Tier Confidence-Aware Policy (`src/research/decisionEngine.ts`)
1. **`ABSTAIN` (`Request Human Verification`)**:
   - Triggered when `reliabilityScore < 0.42`, or when `reliabilityScore < 0.52` and the lower conformal bound $\hat{Q}_{low}$ does not confirm an SLA breach.
   - Refuses automated counter changes and instructs operator to inspect the camera feed manually.
2. **`CAUTIOUS` (`Provisional Recommendation`)**:
   - Triggered when `reliabilityScore` is between `0.42` and `0.68` or when interval spread $(W_{high} - W_{low})$ straddles $W_{\text{SLA}}$.
   - Surfaces bounded impact estimates (`Wait Δ`, `Cost Δ`) and mandates administrator review.
3. **`RECOMMEND` (`High-Confidence Counter Adjustment`)**:
   - Triggered when reliability is high (`>= 0.68`) and optimal $x^* \ne c_{current}$ strictly improves $J(x)$ within staffing constraints.
4. **`MAINTAIN` (`Keep Current Staffing`)**:
   - Triggered when current active counters are already optimal or outside operating hours.

## 3. Causal Explanation Structure
Every recommendation provides human-readable attribution:
- Observed calibrated queue range $[\hat{Q}_{low}, \hat{Q}_{high}]$.
- Reliability percentage and diagnosed visibility condition (`Clear`, `Moderate Occlusion`, `Severe Occlusion`, `Low Light`, `Blur`).
- Predicted wait improvement vs. hourly staff cost impact, explicitly marked as **Estimated Impact** (for prospective proposals) rather than observed post-hoc gain.
