import {
  SERVICE_TIMES,
  PEAK_HOURS,
  DECISION_THRESHOLDS,
  ALERT_THRESHOLDS,
  QUEUE_SPECIFIC_RECOMMENDATIONS,
  SOCIAL_DISTANCING_CONFIG,
  SUCCESS_MESSAGES,
} from '../config/constants';

export class QueueAnalyzerService {
  calculateWaitTime(queueSize: number, queueType: string): number {
    const serviceTime = SERVICE_TIMES[queueType] ?? 2;
    return queueSize * serviceTime;
  }

  makeDecision(waitTime: number): { decisionText: string; decisionType: 'success' | 'warning' | 'error' } {
    if (waitTime < DECISION_THRESHOLDS.GO_NOW) {
      return { decisionText: 'Go Now', decisionType: 'success' };
    }
    if (waitTime <= DECISION_THRESHOLDS.MODERATE) {
      return { decisionText: 'Moderate Wait', decisionType: 'warning' };
    }
    return { decisionText: 'Come Later', decisionType: 'error' };
  }

  predictBestTime(
    queueType: string,
    _currentCount: number
  ): { isPeak: boolean; recommendations: string[] } {
    const currentHour = new Date().getHours();
    const peakPeriods = PEAK_HOURS[queueType] ?? [[9, 17]];

    const isPeak = peakPeriods.some(
      ([start, end]) => start <= currentHour && currentHour < end
    );

    const recommendations: string[] = [];

    if (isPeak) {
      for (const [start, end] of peakPeriods) {
        if (currentHour < start) {
          recommendations.push(`Before ${start}:00 AM`);
        } else if (currentHour >= end) {
          continue;
        } else {
          recommendations.push(`After ${end}:00 PM`);
        }
      }
    } else {
      recommendations.push(SUCCESS_MESSAGES.NOW_GOOD_TIME);
    }

    if (queueType in QUEUE_SPECIFIC_RECOMMENDATIONS) {
      recommendations.push(QUEUE_SPECIFIC_RECOMMENDATIONS[queueType]);
    }

    return { isPeak, recommendations };
  }

  generateSmartAlerts(
    count: number,
    waitTime: number,
    compliance: number,
    queueType: string
  ): string[] {
    const alerts: string[] = [];

    if (count > ALERT_THRESHOLDS.HIGH_CROWD) {
      alerts.push('HIGH CROWD: Consider visiting later');
    } else if (count > ALERT_THRESHOLDS.MODERATE_CROWD) {
      alerts.push('MODERATE CROWD: Expect some waiting');
    }

    if (waitTime > ALERT_THRESHOLDS.LONG_WAIT) {
      alerts.push(
        `LONG WAIT: Wait time exceeds ${ALERT_THRESHOLDS.LONG_WAIT} minutes`
      );
    }

    if (compliance < SOCIAL_DISTANCING_CONFIG.COMPLIANCE_THRESHOLD) {
      alerts.push('SOCIAL DISTANCING: Low compliance detected');
    }

    if (queueType === 'Hospital' && count > ALERT_THRESHOLDS.HOSPITAL_CROWD) {
      alerts.push('HOSPITAL: Consider emergency alternatives if urgent');
    } else if (
      queueType === 'Supermarket' &&
      count > ALERT_THRESHOLDS.SUPERMARKET_CROWD
    ) {
      alerts.push('SUPERMARKET: Try self-checkout or delivery options');
    }

    if (alerts.length === 0) {
      alerts.push(SUCCESS_MESSAGES.ALL_CLEAR);
    }

    return alerts;
  }
}
