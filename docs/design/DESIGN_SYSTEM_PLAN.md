# Design System Plan — Smart-PQTADA 2.0 (Phase 0)

> Target aesthetic: Dark, futuristic, research-grade AI infrastructure command centre optimized for prolonged operational and analytical sessions, WCAG AA legibility, and zero visual clutter.

## 1. Color Token Architecture

### Surface & Neutral Hierarchy (60% Dominant Canvas / 30% Structural Surfaces)
All surfaces follow a cool obsidian slate ramp (<5% chromatic saturation, strictly cool, max 12% step delta) with subtle 1px hairline borders instead of heavy shadows or nested cards:

| Token | Hex / Value | Usage |
|---|---|---|
| `--bg-canvas` | `#080D16` | Primary application shell & viewport backdrop |
| `--bg-secondary` | `#0D1421` | Collapsible sidebar, top bar, secondary rails |
| `--bg-panel` | `#111C2B` | Primary surface panels, data tables, chart containers |
| `--bg-elevated` | `#172437` | Popovers, export dropdown, modals, hover states, active controls |
| `--bg-input` | `#0B121E` | Recessed form inputs, numeric fields, select boxes |
| `--border-hairline` | `rgba(148, 163, 184, 0.14)` | Standard panel & table dividers |
| `--border-strong` | `rgba(148, 163, 184, 0.28)` | Interactive input edges, active focus boundaries |
| `--border-accent` | `rgba(54, 214, 196, 0.42)` | Selected navigation/card highlight |

### Text & Contrast Hierarchy (WCAG AA Verified against `#111C2B`)
| Token | Hex | Contrast vs. `#111C2B` | Usage |
|---|---|---|---|
| `--text-primary` | `#F1F5F9` | ~15.2:1 (AAA) | Headings, primary values, table cells |
| `--text-secondary` | `#9BAABD` | ~7.0:1 (AA+) | Descriptions, table headers, secondary labels |
| `--text-muted` | `#7E8FA4` *(adjusted slightly up from `#68778B` for strict >=4.5:1 AA on `#111C2B`)* | ~4.7:1 (AA) | Metadata separators, axis ticks, helper text |

### Brand, Prediction & Semantic Status Tokens (10% Accent Budget)
| Token | Hex | Usage | Paired Text/Icon Label Rule |
|---|---|---|---|
| `--accent-primary` | `#36D6C4` | Primary CTAs, active nav bar indicator, `waiting` role accent, optimal J(x) highlight | Never use purely decorative neon glow |
| `--accent-secondary` | `#4CA6FF` | Arrival/throughput curves, interactive chart focus, `being_served` counter state | Used for analytical comparison series |
| `--accent-prediction` | `#A78BFA` | Forecast trajectories (+5/15/30 min) and 90% NEX-CP conformal shaded uncertainty bands | Visually separates historical (`#4CA6FF`) vs. predicted (`#A78BFA`) |
| `--status-ok` | `#34D399` | `PROCEED`, nominal capacity (`rho < 0.75`), compliant distance | Always paired with explicit text (`PROCEED`, `Clear`, `Nominal`) |
| `--status-warn` | `#F4B860` | `CAUTIOUS`, moderate congestion, approaching SLA, calibration notice | Always paired with label (`CAUTIOUS`, `Moderate`, `Low Light`) |
| `--status-critical` | `#F16F78` | `ABSTAIN`, critical spillover, overloaded (`rho >= 1`), error notices | Always paired with explicit explanation & admin action |

### Anti-Slop & Restraint Rules
- **Zero-pill metadata**: Categories, facility presets, timestamps, and model identifiers render as crisp unboxed text separated by `·` or `/`, never pill capsules.
- **No thick left accent stripes (`border-l-4`)**: Use clean 1px full borders and subtle `#172437` surface elevation.
- **No decorative pulsing dots**: Status indicators are static geometric glyphs paired with explicit state strings (`LIVE WEBCAM`, `UPLOADED CLIP`, `SIMULATION`).
- **Dark Mode Optical Compensation**: Light body text on `#080D16`–`#111C2B` applies `-webkit-font-smoothing: antialiased` and `+0.005em` letter spacing at `<= 13px`.

---

## 2. Typography System (2+1 Font Rule)

| Role | Family | Weights | Rationale |
|---|---|---|---|
| **Display & Headings** | `Manrope` | `600`, `700` | Geometric precision, strong command-centre authority without generic `Inter` feel |
| **Body & UI Controls** | `IBM Plex Sans` | `400`, `500`, `600` | Engineered legibility for dense technical tables, forms, and long sessions |
| **Telemetry & Data** | `JetBrains Mono` | `400`, `500`, `600` | Mandatory `font-variant-numeric: tabular-nums` for counts, intervals, FPS, latency, and $J(x)$ |

### Type Scale
- **Page Title (`h1`)**: `clamp(1.375rem, 1.8vw, 1.75rem)` (`22–28px`), `Manrope 700`, `line-height: 1.2`, `text-wrap: balance`.
- **Section Heading (`h2`/`h3`)**: `1rem–1.125rem` (`16–18px`), `Manrope 600`.
- **KPI Hero Value**: `1.5rem–1.875rem` (`24–30px`), `JetBrains Mono 600`, `tabular-nums`.
- **Body / Table Text**: `0.875rem` (`14px`) / `0.8125rem` (`13px`), `IBM Plex Sans 400`, `line-height: 1.55`.
- **Axis / Micro Labels**: `0.75rem` (`12px`), `IBM Plex Sans 500`, natural Title Case (no all-caps shouting).

---

## 3. Spacing, Radius & Elevation System

- **Spacing Scale**: `4px` base unit (`4, 8, 12, 16, 20, 24, 32`). Panel padding (`16px`–`20px`) always exceeds internal grid gaps (`12px`–`16px`).
- **Radius Scale**:
  - Panels & Viewports: `12px` (`--radius-panel`)
  - Nested Controls / Inputs / Buttons: `8px` (`--radius-control`, respecting $r_{\text{inner}} \le r_{\text{outer}} - \text{padding}$)
  - Small Badges / Tooltips / Table Highlights: `6px` (`--radius-sm`)
- **Single-Elevation Depth**: Flat surface contrast (`#080D16` -> `#111C2B` -> `#172437`) with `1px solid var(--border-hairline)`. Shadows are restricted strictly to floating overlays (dropdown menus, modals, tooltips: `0 12px 32px rgba(2, 6, 23, 0.55)`). Never use `backdrop-filter: blur(...)` directly over an active WebGL `<canvas>` (prevents Chromium/SwiftShader rendering stalls).

---

## 4. Reusable Component Library Plan (`src/components/ui/`)

Every view will consume standardized primitives rather than ad-hoc inline styling:

1. **Shell Primitives**: `AppShell`, `CollapsibleSidebar` (260px expanded / 72px icon-rail + mobile slide-over drawer), `TopCommandBar` (strictly concise: Brand wordmark + current environment/mode indicator + health/alert trigger + Export Report action).
2. **Layout & Surfaces**: `PageHeader`, `Panel` (single-level container with header slot & action slot), `KpiGrid` / `MetricCard` (primary figure, interval sub-label, optional click-to-drill-down route).
3. **Interactive Controls**: `Button` (`primary`, `secondary`, `ghost`, `danger`; `whitespace-nowrap`, `min-height: 40px`), `IconButton`, `SegmentedTabs`, `SelectField`, `NumericInput`, `ToggleSwitch`, `SearchFilterBar`, `Dropzone`.
4. **Data Display**: `DataTable` (sticky header, horizontal scroll wrapper, right-aligned `tabular-nums` numeric columns, keyboard-focusable rows), `StatusTag` (unboxed or subtle hairline text+icon indicator—never flashy pills), `ProgressIndicator`, `TimelineFeed`, `Tooltip`.
5. **State Feedback**: `EmptyState` (actionable CTA), `SkeletonBlock` (matched geometry for loading states), `ErrorBanner` / `InlineNotice`, `ConfirmDialog` (mandatory human-approval modal for counter changes & history clearing), `ToastStack` / `NotificationDrawer`.
6. **Visualization Primitives (`src/components/charts/`)**: Theme-aware SVG/Canvas charts (`TimeSeriesConfidenceChart` with shaded 90% conformal fan, `ArrivalDepartureChart`, `UtilizationBarChart`, `ReliabilityDiagramChart`, `ResidualDistributionChart`) replacing legacy white-background PNG charts.

---

## 5. Theme & Accessibility Compliance

- **Default Theme**: Dark Command-Centre (`#080D16`), with optional high-contrast light export styling strictly preserved inside `pdfReportGenerator.ts` so printed PDF reports remain crisp and ink-friendly on white paper.
- **Keyboard & Focus**: Visible `2px solid #36D6C4` `:focus-visible` ring with `2px` offset across all buttons, sidebar items, table controls, and 3D viewport toolbar controls.
- **Reduced Motion**: Global `@media (prefers-reduced-motion: reduce)` disables UI transitions, chart animations, and continuous 3D camera auto-orbit while preserving immediate state updates.
