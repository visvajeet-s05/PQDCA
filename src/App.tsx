import React from 'react';
import { CommandShell } from './components/layout/CommandShell';
import { CongestionPredictionView } from './components/views/CongestionPredictionView';
import { CopilotView } from './components/views/CopilotView';
import { CounterAllocationView } from './components/views/CounterAllocationView';
import { DatasetManagementView } from './components/views/DatasetManagementView';
import { DecisionsCalibratorView } from './components/views/DecisionsCalibratorView';
import { DigitalTwinView } from './components/views/DigitalTwinView';
import { DocAndSearchView } from './components/views/DocAndSearchView';
import { Heatmap3DView } from './components/views/Heatmap3DView';
import { HistoricalAnalyticsView } from './components/views/HistoricalAnalyticsView';
import { LiveCommandCentreView } from './components/views/LiveCommandCentreView';
import { ModelManagementView } from './components/views/ModelManagementView';
import { OverviewView } from './components/views/OverviewView';
import { QueueIntelligenceView } from './components/views/QueueIntelligenceView';
import { ResearchLabView } from './components/views/ResearchLabView';
import { SettingsView } from './components/views/SettingsView';
import { SystemHealthView } from './components/views/SystemHealthView';
import { UncertaintyAnalysisView } from './components/views/UncertaintyAnalysisView';
import { WaitingTimeForecastView } from './components/views/WaitingTimeForecastView';
import { useWorkspace, WorkspaceProvider } from './context/WorkspaceContext';

const ActiveRouteView: React.FC = () => {
  const { route } = useWorkspace();

  switch (route) {
    case 'overview':
      return <OverviewView />;
    case 'live':
      return <LiveCommandCentreView />;
    case 'digital-twin':
      return <DigitalTwinView />;
    case 'heatmap-3d':
      return <Heatmap3DView />;
    case 'intelligence':
      return <QueueIntelligenceView />;
    case 'forecast':
      return <WaitingTimeForecastView />;
    case 'congestion':
      return <CongestionPredictionView />;
    case 'uncertainty':
      return <UncertaintyAnalysisView />;
    case 'allocation':
      return <CounterAllocationView />;
    case 'history':
      return <HistoricalAnalyticsView />;
    case 'copilot':
      return <CopilotView />;
    case 'decision-gate':
      return <DecisionsCalibratorView />;
    case 'doc-search':
      return <DocAndSearchView />;
    case 'research':
      return <ResearchLabView />;
    case 'datasets':
      return <DatasetManagementView />;
    case 'models':
      return <ModelManagementView />;
    case 'health':
      return <SystemHealthView />;
    case 'settings':
      return <SettingsView />;
    default:
      return <OverviewView />;
  }
};

export function App() {
  return (
    <WorkspaceProvider>
      <CommandShell>
        <ActiveRouteView />
      </CommandShell>
    </WorkspaceProvider>
  );
}

export default App;
