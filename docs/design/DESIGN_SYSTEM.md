# Design System Specification — Smart-PQTADA 2.0

## Color & Surface Palette (`src/styles/dashboard.css`)
- **Canvas (`--bg-canvas`)**: `#080D16`
- **Secondary Chrome (`--bg-secondary`)**: `#0D1421` (collapsible sidebar, sticky topbar, secondary cards)
- **Panel Surface (`--bg-panel`)**: `#111C2B` with `1px solid rgba(148, 163, 184, 0.14)` hairline border
- **Elevated Controls (`--bg-elevated`)**: `#172437` (popovers, modals, active segmented buttons)
- **Primary Operational Accent (`--accent`)**: `#36D6C4` (teal)
- **Secondary Data Accent (`--accent-secondary`)**: `#4CA6FF` (blue)
- **Prediction / Conformal Accent (`--accent-prediction`)**: `#A78BFA` (violet)
- **Semantic Status**: Success `#34D399`, Warning `#F4B860`, Critical/Abstain `#F16F78`

## Typography (`index.html`)
- **Display Headers (`--font-display`)**: `Manrope` (600, 700)
- **UI Body (`--font-body`)**: `IBM Plex Sans` (400, 500, 600)
- **Tabular Metrics & IDs (`--font-mono`)**: `JetBrains Mono` with `font-variant-numeric: tabular-nums` (`.mono-num`)

## Layout & Elevation Rules
- Zero `backdrop-filter` over WebGL viewports (HUD badges & bottom dock use opaque `rgba(17, 28, 43, 0.94)`).
- Responsive 4-column (`kpi-grid-4`), 5-column (`kpi-grid-5`), asymmetric (`split-sidebar-stage`, `split-stage-sidebar`), and auto-fill counter grids (`grid-counters`).
- Consistent spacing tokens, `--radius-panel: 12px`, `--radius-control: 8px`, `--radius-sm: 6px`.
