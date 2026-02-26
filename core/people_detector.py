"""
People detection module using HOG+SVM.
"""

import cv2
import numpy as np
from typing import List, Tuple

from config.settings import AppConfig


class PeopleDetector:
    """Detect people in images using HOG descriptor with SVM classifier."""
    
    def __init__(self):
        """Initialize HOG descriptor with default people detector."""
        self.hog = cv2.HOGDescriptor()
        self.hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
        self.config = AppConfig()
    
    def detect(self, image: np.ndarray) -> Tuple[List[List[int]], int, List[Tuple[int, int]]]:
        """
        Detect people in an image.
        
        Args:
            image: Input image as numpy array (RGB format)
            
        Returns:
            Tuple of (bounding_boxes, count, centroids)
        """
        height, width = image.shape[:2]
        scale = 1.0
        
        if width > self.config.DETECTION_SCALE_THRESHOLD:
            scale = self.config.DETECTION_SCALE_THRESHOLD / width
            image = cv2.resize(image, None, fx=scale, fy=scale)
        
        boxes, weights = self.hog.detectMultiScale(
            image,
            winStride=(self.config.DETECTION_WIN_STRIDE, self.config.DETECTION_WIN_STRIDE),
            padding=(self.config.DETECTION_PADDING, self.config.DETECTION_PADDING),
            scale=self.config.DETECTION_SCALE_FACTOR,
            useMeanshiftGrouping=False
        )
        
        if scale != 1.0:
            boxes = [[int(x/scale), int(y/scale), int(w/scale), int(h/scale)] 
                     for x, y, w, h in boxes]
        
        centroids = []
        for (x, y, w, h) in boxes:
            cx = x + w // 2
            cy = y + h // 2
            centroids.append((cx, cy))
        
        return boxes, len(boxes), centroids
