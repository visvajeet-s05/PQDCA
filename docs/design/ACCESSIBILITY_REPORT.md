# Accessibility Compliance Report

## Implemented Accessibility Features
- **Keyboard Focus Visibility**: Global `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }` across buttons, selects, inputs, and interactive cards (`src/styles/dashboard.css`).
- **Semantic Landmarks & Dialogs**:
  - Navigation uses `<aside aria-label="Primary Navigation">`, `<header>`, and `<main>`.
  - `ConfirmDialog` (`src/components/ui/Primitives.tsx`) sets `role="dialog"`, `aria-modal="true"`, and `aria-labelledby`.
  - Mobile drawer, notifications, export popover, and sidebar collapse buttons expose descriptive `aria-label` / `aria-expanded` / `aria-current="page"` attributes.
- **Charts & Visual Controls**:
  - `TimeSeriesIntervalChart` sets `role="img"` and descriptive `aria-label`.
  - All primary KPI states pair color with explicit text labels (`ABSTAIN`, `CAUTIOUS`, `RECOMMEND`, `CRITICAL`, `NOMINAL`).
- **Reduced Motion**: `@media (prefers-reduced-motion: reduce)` collapses transition and animation durations across UI controls, and 3D camera preset interpolation respects smooth damping without jarring snaps.
