"""
Crowd density heatmap generation module.
"""

import cv2
import numpy as np
from typing import List, Tuple

from config.settings import AppConfig


class HeatmapGenerator:
    """Generate crowd density heatmaps."""
    
    def __init__(self):
        """Initialize heatmap generator."""
        self.config = AppConfig()
        self.gaussian_sigma = self.config.HEATMAP_GAUSSIAN_SIGMA
    
    def generate(self, image_shape: Tuple[int, int, int], centroids: List[Tuple[int, int]]) -> np.ndarray:
        """
        Generate visual heatmap of crowd concentration.
        
        Args:
            image_shape: Shape of the original image (height, width, channels)
            centroids: List of (x, y) centroid coordinates
            
        Returns:
            Colored heatmap as numpy array
        """
        height, width = image_shape[:2]
        heatmap = np.zeros((height, width), dtype=np.float32)
        
        for (cx, cy) in centroids:
            y, x = np.ogrid[:height, :width]
            mask = np.exp(-((x - cx)**2 + (y - cy)**2) / (2 * self.gaussian_sigma**2))
            heatmap += mask
        
        if heatmap.max() > 0:
            heatmap = (heatmap / heatmap.max() * 255).astype(np.uint8)
        
        heatmap_colored = cv2.applyColorMap(heatmap, cv2.COLORMAP_JET)
        
        return heatmap_colored
