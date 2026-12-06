export interface FlowAnalysisResult {
  flowRate: number;
  flowDesc: string;
}

export class FlowAnalyzer {
  calculateFlowRate(frameCounts: number[]): FlowAnalysisResult {
    if (frameCounts.length < 2) {
      return { flowRate: 0.0, flowDesc: 'Insufficient data' };
    }

    let sumChanges = 0;
    for (let i = 1; i < frameCounts.length; i++) {
      sumChanges += frameCounts[i] - frameCounts[i - 1];
    }
    const avgChange = sumChanges / (frameCounts.length - 1);

    let flowRateText: string;
    let flowScore: string;

    if (avgChange < -0.5) {
      flowRateText = 'Fast (People leaving quickly)';
      flowScore = 'Excellent';
    } else if (avgChange < 0) {
      flowRateText = 'Moderate (Steady movement)';
      flowScore = 'Good';
    } else {
      flowRateText = 'Slow (Queue growing)';
      flowScore = 'Poor';
    }

    return {
      flowRate: avgChange,
      flowDesc: `${flowScore} - ${flowRateText}`,
    };
  }
}
