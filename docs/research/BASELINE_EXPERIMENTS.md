# Baseline Experiments Report (v1.0 Assessment)

## 1. Ground-Truth Availability Audit

Inspection of the workspace confirms that `/data/` currently contains **0 video/image files** and **0 ground-truth annotation files** (bounding boxes, track IDs, queue entry/exit timestamps, or actual waiting times).

**Strict Scientific Honesty Statement:**
Because no annotated ground-truth CCTV video dataset is bundled in the repository, real-world precision/recall, `MOTA`/`IDF1`/`HOTA`, and empirical CCTV waiting-time MAE **cannot be measured on external real-world videos without user-supplied annotated data**. These metrics are explicitly flagged as *blocked on external annotated video ground truth*.

## 2. Measurable Baseline Characteristics (v1.0 Logic)

Using controlled discrete-event M/M/c queue simulations (see `src/research/experiments.ts`), the v1.0 baseline formulas exhibit the following structural errors compared against true queue waiting times:

1. **Single-Counter Linear Heuristic (`W = Q * s_type`)**:
   - Assumes $c = 1$ counter regardless of actual staffing. When $c \in \{2, 3, 4\}$ counters are active, v1.0 overestimates waiting time by a factor of $c$ (100%–300% relative error).
   - Confuses total scene count $N_{total}$ with waiting queue count $Q_{wait}$ when bystanders or customers currently being served are in view.
2. **Uncalibrated Point Decisions**:
   - Under partial occlusion (e.g., 25–40% missed detections in dense queues), raw detection counts under-predict queue length ($Q_{obs} < Q_{true}$), causing v1.0 to emit false `"Go Now"` / `"ALL CLEAR"` recommendations during high congestion.
3. **Lack of Prediction Intervals**:
   - v1.0 provides 0% uncertainty quantification (no lower/upper bounds, no calibration error measurement, no abstention mechanism).

> Quantitative numerical comparisons across all baselines and Smart-PQTADA 2.0 modules are generated reproducibly by executing `npm run experiments` (`scripts/run_experiments.ts`) and recorded in `RESULTS_AND_DISCUSSION.md` and `ABLATION_STUDY.md`.
