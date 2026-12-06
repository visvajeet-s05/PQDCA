# Mathematical Formulation

## 1. Visual Reliability & Occlusion Bias Correction
Given mean pairwise IoU overlap $o_{occ}$, low-confidence track ratio $r_{low}$, tracking instability $i_{trk}$, and scene degradation $d_{scene}$:
$$r_t = \text{clip}\left(1 - (0.38\, o_{occ} + 0.25\, r_{low} + 0.20\, i_{trk} + 0.17\, d_{scene}),\; 0.05,\; 0.99\right)$$
$$\hat{Q}_{cal} = Q_{raw} \cdot \left(1 + 0.18\, o_{occ} + 0.08\, r_{low}\right)$$

## 2. Non-Exchangeable Conformal Prediction (NEX-CP)
For calibration residuals $s_i = |y_i - \hat{y}_i| / \sigma_i$ ordered chronologically ($i = 1, \dots, n$) with exponential decay $\rho \in (0, 1]$ (`0.985`):
$$w_i = \rho^{n - i}, \qquad \tilde{w}_i = \frac{w_i}{\sum_{j=1}^n w_j + w_{n+1}}, \qquad w_{n+1} = 1$$
The weighted $(1 - \alpha)$ quantile $q_{1-\alpha}$ is the smallest residual threshold where cumulative normalized weight reaches $1 - \alpha$, yielding test-time prediction interval:
$$\hat{I}_{t} = \left[\max\left(0,\; \hat{y}_t - q_{1-\alpha}\sigma_t\right),\;\; \hat{y}_t + q_{1-\alpha}\sigma_t\right]$$

## 3. Multi-Server $M/M/c$ Erlang-C & Residual Hybrid Wait Predictor
For arrival rate $\lambda$, per-counter service rate $\mu$, and $c$ active counters ($\rho = \lambda / (c\mu) < 1$):
$$P_0 = \left[\sum_{k=0}^{c-1} \frac{(c\rho)^k}{k!} + \frac{(c\rho)^c}{c!(1 - \rho)}\right]^{-1}, \qquad C(c, \lambda/\mu) = \frac{(c\rho)^c}{c!(1 - \rho)} P_0$$
State-conditioned waiting time combines backlog draining and steady-state Erlang-C congestion:
$$\hat{W}_{\text{prior}}(Q_t, c) = \frac{\hat{Q}_{cal}}{c\mu} + W_{\text{cong}}(\rho, c)$$
The hybrid predictor adds Ridge + Gradient-Boosted residual correction:
$$\hat{W}_t = \max\left(0.1,\; \hat{W}_{\text{prior}}(Q_t, c) + 0.45\,\hat{\epsilon}_{\text{Ridge}}(x_t) + 0.55\,\hat{\epsilon}_{\text{GBDT}}(x_t)\right)$$

## 4. Constrained Counter Optimization
Over feasible counters $x \in [c_{\min}, \min(c_{\max}, N_{\text{staff}})]$:
$$J(x) = \alpha\, W(x; \hat{Q}_{cal}) + \beta\, C(x) + \gamma\, \left[\max\left(0,\; W(x; \hat{Q}_{high}) - W_{\text{SLA}}\right) + 2\max(0, \rho(x) - 0.92)\right]$$
with default operational weights $(\alpha = 1.0, \beta = 0.25, \gamma = 2.0)$.
