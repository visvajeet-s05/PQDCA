"""
Social distancing analysis module.
"""

import numpy as np
from typing import List, Tuple

from config.settings import AppConfig


class SocialDistancingAnalyzer:
    """Analyze social distancing compliance in crowds."""
    
    def __init__(self):
        """Initialize social distancing analyzer."""
        self.config = AppConfig()
        self.min_distance_threshold = self.config.MIN_DISTANCE_THRESHOLD
    
    def analyze(self, centroids: List[Tuple[int, int]]) -> Tuple[bool, float, List[Tuple[int, int, float]]]:
        """
        Check if people maintain safe distance.
        
        Args:
            centroids: List of (x, y) centroid coordinates
            
        Returns:
            Tuple of (is_compliant, compliance_percentage, violations)
            violations is a list of (person1_idx, person2_idx, distance)
        """
        if len(centroids) < 2:
            return True, 100.0, []
        
        violations = []
        total_distances = []
        
        for i in range(len(centroids)):
            for j in range(i + 1, len(centroids)):
                dist = np.sqrt((centroids[i][0] - centroids[j][0])**2 + 
                              (centroids[i][1] - centroids[j][1])**2)
                total_distances.append(dist)
                
                if dist < self.min_distance_threshold:
                    violations.append((i, j, dist))
        
        avg_distance = np.mean(total_distances) if total_distances else 0
        compliance = ((len(total_distances) - len(violations)) / len(total_distances) * 100) if total_distances else 100.0
        
        return len(violations) == 0, compliance, violations
