"""
Queue flow rate analysis module.
"""

import numpy as np
from typing import List, Tuple


class FlowAnalyzer:
    """Analyze queue flow rate and trends."""
    
    def calculate_flow_rate(self, frame_counts: List[int]) -> Tuple[float, str]:
        """
        Estimate how fast people are being served.
        
        Args:
            frame_counts: List of people counts across frames
            
        Returns:
            Tuple of (average_change, flow_description)
        """
        if len(frame_counts) < 2:
            return 0.0, "Insufficient data"
        
        changes = np.diff(frame_counts)
        avg_change = np.mean(changes)
        
        if avg_change < -0.5:
            flow_rate = "Fast (People leaving quickly)"
            flow_score = "Excellent"
        elif avg_change < 0:
            flow_rate = "Moderate (Steady movement)"
            flow_score = "Good"
        else:
            flow_rate = "Slow (Queue growing)"
            flow_score = "Poor"
        
        return avg_change, f"{flow_score} - {flow_rate}"
