"""
Queue analysis service orchestrating core business logic.
"""

from datetime import datetime
from typing import List, Tuple, Dict

from config.constants import (
    SERVICE_TIMES,
    PEAK_HOURS,
    DECISION_THRESHOLDS,
    ALERT_THRESHOLDS,
    QUEUE_SPECIFIC_RECOMMENDATIONS,
    SOCIAL_DISTANCING_CONFIG,
    SUCCESS_MESSAGES
)


class QueueAnalyzerService:
    """Service for queue analysis and decision making."""
    
    def __init__(self):
        """Initialize queue analyzer service."""
        self.service_times = SERVICE_TIMES
        self.peak_hours = PEAK_HOURS
    
    def calculate_wait_time(self, queue_size: int, queue_type: str) -> float:
        """
        Calculate estimated wait time.
        
        Args:
            queue_size: Number of people in queue
            queue_type: Type of queue
            
        Returns:
            Estimated wait time in minutes
        """
        service_time = self.service_times.get(queue_type, 2)
        return queue_size * service_time
    
    def make_decision(self, wait_time: float) -> Tuple[str, str]:
        """
        Make decision based on wait time.
        
        Args:
            wait_time: Estimated wait time in minutes
            
        Returns:
            Tuple of (decision_text, decision_type)
        """
        if wait_time < DECISION_THRESHOLDS["GO_NOW"]:
            return "Go Now", "success"
        elif wait_time <= DECISION_THRESHOLDS["MODERATE"]:
            return "Moderate Wait", "warning"
        else:
            return "Come Later", "error"
    
    def predict_best_time(self, queue_type: str, current_count: int) -> Tuple[bool, List[str]]:
        """
        Suggest best time to visit based on patterns.
        
        Args:
            queue_type: Type of queue
            current_count: Current people count
            
        Returns:
            Tuple of (is_peak, recommendations)
        """
        current_hour = datetime.now().hour
        peak_periods = self.peak_hours.get(queue_type, [(9, 17)])
        
        is_peak = any(start <= current_hour < end for start, end in peak_periods)
        
        recommendations = []
        
        if is_peak:
            for start, end in peak_periods:
                if current_hour < start:
                    recommendations.append(f"Before {start}:00 AM")
                elif current_hour >= end:
                    continue
                else:
                    recommendations.append(f"After {end}:00 PM")
        else:
            recommendations.append(SUCCESS_MESSAGES["NOW_GOOD_TIME"])
        
        if queue_type in QUEUE_SPECIFIC_RECOMMENDATIONS:
            recommendations.append(QUEUE_SPECIFIC_RECOMMENDATIONS[queue_type])
        
        return is_peak, recommendations
    
    def generate_smart_alerts(
        self,
        count: int,
        wait_time: float,
        compliance: float,
        queue_type: str
    ) -> List[str]:
        """
        Generate actionable alerts based on conditions.
        
        Args:
            count: Number of people
            wait_time: Estimated wait time
            compliance: Social distancing compliance percentage
            queue_type: Type of queue
            
        Returns:
            List of alert messages
        """
        alerts = []
        
        if count > ALERT_THRESHOLDS["HIGH_CROWD"]:
            alerts.append("HIGH CROWD: Consider visiting later")
        elif count > ALERT_THRESHOLDS["MODERATE_CROWD"]:
            alerts.append("MODERATE CROWD: Expect some waiting")
        
        if wait_time > ALERT_THRESHOLDS["LONG_WAIT"]:
            alerts.append(f"LONG WAIT: Wait time exceeds {ALERT_THRESHOLDS['LONG_WAIT']} minutes")
        
        if compliance < SOCIAL_DISTANCING_CONFIG["COMPLIANCE_THRESHOLD"]:
            alerts.append("SOCIAL DISTANCING: Low compliance detected")
        
        if queue_type == "Hospital" and count > ALERT_THRESHOLDS["HOSPITAL_CROWD"]:
            alerts.append("HOSPITAL: Consider emergency alternatives if urgent")
        elif queue_type == "Supermarket" and count > ALERT_THRESHOLDS["SUPERMARKET_CROWD"]:
            alerts.append("SUPERMARKET: Try self-checkout or delivery options")
        
        if not alerts:
            alerts.append(SUCCESS_MESSAGES["ALL_CLEAR"])
        
        return alerts
