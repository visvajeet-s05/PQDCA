import type { DistanceViolation } from '../core/socialDistancing';

export interface FormatMetricsParams {
  count: number;
  waitTime: number;
  decisionText: string;
  compliance: number;
  isCompliant: boolean;
  violations: DistanceViolation[];
  isPeak: boolean;
  timeRecommendations: string[];
  alerts: string[];
  isVideo?: boolean;
  maxCount?: number;
  minCount?: number;
  framesAnalyzed?: number;
  flowRate?: number;
  flowDesc?: string;
}

export function formatMetrics(params: FormatMetricsParams): string {
  const {
    count,
    waitTime,
    decisionText,
    compliance,
    isCompliant,
    violations,
    isPeak,
    timeRecommendations,
    alerts,
    isVideo = false,
    maxCount = 0,
    minCount = 0,
    framesAnalyzed = 0,
    flowRate = 0,
    flowDesc = '',
  } = params;

  const recLines = timeRecommendations.map((rec) => `- ${rec}`).join('\n');
  const alertLines = alerts.map((alert) => `- ${alert}`).join('\n');

  if (isVideo) {
    return `
### Queue Analysis Results (Video)

**Average People Count:** ${count.toFixed(1)}  
**Maximum Count:** ${maxCount}  
**Minimum Count:** ${minCount}  
**Frames Analyzed:** ${framesAnalyzed}

**Estimated Waiting Time:** ${Math.round(waitTime)} minutes

**Decision:** ${decisionText}

---

### Queue Flow Analysis
**Flow Rate:** ${flowRate.toFixed(2)} people/frame  
**Status:** ${flowDesc}

---

### Social Distancing (Video Avg)
**Average Compliance:** ${compliance.toFixed(1)}%  
**Status:** ${compliance > 70 ? 'Good' : 'Needs Improvement'}

---

### Best Time to Visit
**Current Status:** ${isPeak ? 'Peak Hour' : 'Off-Peak'}  
**Recommendations:**  
${recLines}

---

### Smart Alerts
${alertLines}
`.trim();
  }

  return `
### Queue Analysis Results

**People Count:** ${Math.trunc(count)}

**Estimated Waiting Time:** ${Math.round(waitTime)} minutes

**Decision:** ${decisionText}

---

### Social Distancing Analysis
**Compliance Score:** ${compliance.toFixed(1)}%  
**Status:** ${isCompliant ? 'Compliant' : 'Violations Detected'}  
**Violations:** ${violations.length} pairs too close

---

### Best Time to Visit
**Current Status:** ${isPeak ? 'Peak Hour' : 'Off-Peak'}  
**Recommendations:**  
${recLines}

---

### Smart Alerts
${alertLines}
`.trim();
}
