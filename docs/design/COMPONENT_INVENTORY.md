# Component Inventory — Smart-PQTADA 2.0

## Shell & Context
- `src/context/WorkspaceContext.tsx`: Shared reactive state across all 15 routes, hash URL sync, `localStorage` persistence (`history`, sidebar state), CV pipeline execution, approval actions, and PDF/JSON/Markdown exports.
- `src/components/layout/CommandShell.tsx`: Sticky Top Command Bar (`Source:` indicator, `ABSTAIN` alert trigger, Notifications popover, `Export Report` menu), collapsible desktop sidebar (`260px` / `72px`), and mobile slide-over navigation drawer.

## Reusable Primitives & Charts
- `src/components/ui/Primitives.tsx`: `PageHeader`, `Panel`, `MetricCard`, `EmptyState`, `ConfirmDialog`.
- `src/components/charts/InteractiveCharts.tsx`: `TimeSeriesIntervalChart` (SVG interactive crosshair + 90% conformal shaded polygon + SLA/capacity reference line) and `HorizontalBarChart`.

## 3D Visualization Layer
- `src/twin/DigitalTwinEngine.ts`: Modular Three.js WebGL service-hall engine (`OrbitControls`, `RoomEnvironment`, `InstancedMesh` people/density columns, `LineSegments` velocity trails, raycasting).
- `src/components/twin/SchematicFallback2D.tsx`: Interactive 2D SVG schematic floorplan fallback.

## Domain Views (`src/components/views/`)
1. `OverviewView.tsx` (`#/overview`)
2. `LiveCommandCentreView.tsx` (`#/live`)
3. `DigitalTwinView.tsx` (`#/digital-twin`)
4. `Heatmap3DView.tsx` (`#/heatmap-3d`)
5. `QueueIntelligenceView.tsx` (`#/intelligence`)
6. `WaitingTimeForecastView.tsx` (`#/forecast`)
7. `CongestionPredictionView.tsx` (`#/congestion`)
8. `UncertaintyAnalysisView.tsx` (`#/uncertainty`)
9. `CounterAllocationView.tsx` (`#/allocation`)
10. `HistoricalAnalyticsView.tsx` (`#/history`)
11. `ResearchLabView.tsx` (`#/research`)
12. `DatasetManagementView.tsx` (`#/datasets`)
13. `ModelManagementView.tsx` (`#/models`)
14. `SystemHealthView.tsx` (`#/health`)
15. `SettingsView.tsx` (`#/settings`)
