"""
People detection module using multi-strategy approach.
Combines HOG+SVM full-body, Haar upper-body, and Haar face detection
with smart Non-Maximum Suppression for accurate crowd counting.
"""

import cv2
import numpy as np
from typing import List, Tuple

from config.settings import AppConfig


class PeopleDetector:
    """Detect people using multiple detection strategies for crowd accuracy."""
    
    def __init__(self):
        """Initialize all detectors: HOG full-body, Haar upper-body, Haar face."""
        self.config = AppConfig()
        
        # HOG full-body detector
        self.hog = cv2.HOGDescriptor()
        self.hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
        
        # Haar cascade detectors for partial bodies and heads
        self.upper_body_cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_upperbody.xml"
        )
        self.face_cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )
        self.profile_face_cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_profileface.xml"
        )
    
    def detect(self, image: np.ndarray) -> Tuple[List[List[int]], int, List[Tuple[int, int]]]:
        """
        Detect people using multi-strategy approach.
        
        Args:
            image: Input image as numpy array (RGB format)
            
        Returns:
            Tuple of (bounding_boxes, count, centroids)
        """
        original_h, original_w = image.shape[:2]
        
        # Prepare scaled image for detection
        scale = 1.0
        detect_img = image.copy()
        if original_w > self.config.DETECTION_SCALE_THRESHOLD:
            scale = self.config.DETECTION_SCALE_THRESHOLD / original_w
            detect_img = cv2.resize(image, None, fx=scale, fy=scale)
        
        gray = cv2.cvtColor(detect_img, cv2.COLOR_RGB2GRAY)
        gray = cv2.equalizeHist(gray)
        
        all_boxes = []
        
        # Pass 1: HOG full-body detection (works for standing people)
        hog_boxes = self._detect_hog(detect_img)
        all_boxes.extend(hog_boxes)
        
        # Pass 2: HOG with smaller stride (catches missed people)
        hog_fine_boxes = self._detect_hog_fine(detect_img)
        all_boxes.extend(hog_fine_boxes)
        
        # Pass 3: Upper-body detection (catches seated/partial people)
        upper_boxes = self._detect_upper_body(gray)
        all_boxes.extend(upper_boxes)
        
        # Pass 4: Face detection (catches people in dense crowds)
        face_boxes = self._detect_faces(gray)
        all_boxes.extend(face_boxes)
        
        # Scale all boxes back to original image coordinates
        if scale != 1.0:
            all_boxes = [[int(x/scale), int(y/scale), int(w/scale), int(h/scale)] 
                         for x, y, w, h in all_boxes]
        
        # Apply Non-Maximum Suppression to merge overlapping detections
        final_boxes = self._apply_nms(all_boxes, self.config.NMS_OVERLAP_THRESHOLD)
        
        # Calculate centroids
        centroids = []
        for (x, y, w, h) in final_boxes:
            cx = x + w // 2
            cy = y + h // 2
            centroids.append((cx, cy))
        
        return final_boxes, len(final_boxes), centroids
    
    def _detect_hog(self, image: np.ndarray) -> List[List[int]]:
        """HOG full-body detection with standard parameters."""
        boxes, weights = self.hog.detectMultiScale(
            image,
            winStride=(self.config.DETECTION_WIN_STRIDE, self.config.DETECTION_WIN_STRIDE),
            padding=(self.config.DETECTION_PADDING, self.config.DETECTION_PADDING),
            scale=self.config.DETECTION_SCALE_FACTOR,
            useMeanshiftGrouping=False
        )
        
        if len(boxes) == 0:
            return []
        
        # Filter by confidence weight
        result = []
        for i, (x, y, w, h) in enumerate(boxes):
            if i < len(weights) and weights[i] > self.config.HOG_CONFIDENCE_THRESHOLD:
                result.append([int(x), int(y), int(w), int(h)])
        
        return result
    
    def _detect_hog_fine(self, image: np.ndarray) -> List[List[int]]:
        """HOG detection with finer stride to catch missed people."""
        boxes, weights = self.hog.detectMultiScale(
            image,
            winStride=(4, 4),
            padding=(8, 8),
            scale=1.02,
            useMeanshiftGrouping=False
        )
        
        if len(boxes) == 0:
            return []
        
        result = []
        for i, (x, y, w, h) in enumerate(boxes):
            if i < len(weights) and weights[i] > self.config.HOG_CONFIDENCE_THRESHOLD:
                result.append([int(x), int(y), int(w), int(h)])
        
        return result
    
    def _detect_upper_body(self, gray: np.ndarray) -> List[List[int]]:
        """Haar cascade upper-body detection for partial/seated people."""
        if self.upper_body_cascade.empty():
            return []
        
        h, w = gray.shape[:2]
        min_size = (max(30, w // 15), max(30, h // 10))
        
        detections = self.upper_body_cascade.detectMultiScale(
            gray,
            scaleFactor=1.05,
            minNeighbors=self.config.HAAR_MIN_NEIGHBORS,
            minSize=min_size,
            flags=cv2.CASCADE_SCALE_IMAGE
        )
        
        if len(detections) == 0:
            return []
        
        # Estimate full body from upper body: extend height downward
        result = []
        for (x, y, uw, uh) in detections:
            full_h = int(uh * 2.2)
            result.append([int(x), int(y), int(uw), full_h])
        
        return result
    
    def _detect_faces(self, gray: np.ndarray) -> List[List[int]]:
        """Haar cascade face detection to find people in dense crowds."""
        boxes = []
        h, w = gray.shape[:2]
        min_face = (max(20, w // 25), max(20, h // 25))
        
        # Frontal face detection
        if not self.face_cascade.empty():
            frontal = self.face_cascade.detectMultiScale(
                gray,
                scaleFactor=1.1,
                minNeighbors=self.config.HAAR_MIN_NEIGHBORS,
                minSize=min_face,
                flags=cv2.CASCADE_SCALE_IMAGE
            )
            if len(frontal) > 0:
                for (x, y, fw, fh) in frontal:
                    # Estimate full body from face: body is ~7x face height
                    body_w = int(fw * 2.5)
                    body_h = int(fh * 7)
                    body_x = x - int(fw * 0.75)
                    body_y = y - int(fh * 0.5)
                    boxes.append([body_x, body_y, body_w, body_h])
        
        # Profile face detection
        if not self.profile_face_cascade.empty():
            profiles = self.profile_face_cascade.detectMultiScale(
                gray,
                scaleFactor=1.1,
                minNeighbors=self.config.HAAR_MIN_NEIGHBORS + 1,
                minSize=min_face,
                flags=cv2.CASCADE_SCALE_IMAGE
            )
            if len(profiles) > 0:
                for (x, y, fw, fh) in profiles:
                    body_w = int(fw * 2.5)
                    body_h = int(fh * 7)
                    body_x = x - int(fw * 0.75)
                    body_y = y - int(fh * 0.5)
                    boxes.append([body_x, body_y, body_w, body_h])
        
        return boxes
    
    def _apply_nms(self, boxes: List[List[int]], overlap_threshold: float) -> List[List[int]]:
        """
        Non-Maximum Suppression to merge overlapping detections from all strategies.
        Uses centroid-distance based merging for better crowd handling.
        """
        if len(boxes) == 0:
            return []
        
        # Convert to numpy array
        np_boxes = np.array(boxes, dtype=np.float32)
        
        # Calculate centroids for all boxes
        cx = np_boxes[:, 0] + np_boxes[:, 2] / 2
        cy = np_boxes[:, 1] + np_boxes[:, 3] / 2
        areas = np_boxes[:, 2] * np_boxes[:, 3]
        
        # Sort by area (larger boxes first - more likely full detections)
        idxs = np.argsort(-areas)
        
        keep = []
        suppressed = set()
        
        for i in range(len(idxs)):
            idx = idxs[i]
            if idx in suppressed:
                continue
            
            keep.append(idx)
            
            # Suppress overlapping boxes
            for j in range(i + 1, len(idxs)):
                jdx = idxs[j]
                if jdx in suppressed:
                    continue
                
                # Check IoU overlap
                iou = self._compute_iou(np_boxes[idx], np_boxes[jdx])
                
                # Also check centroid proximity relative to box size
                avg_w = (np_boxes[idx][2] + np_boxes[jdx][2]) / 2
                avg_h = (np_boxes[idx][3] + np_boxes[jdx][3]) / 2
                centroid_dist = np.sqrt((cx[idx] - cx[jdx])**2 + (cy[idx] - cy[jdx])**2)
                centroid_overlap = centroid_dist < (avg_w * 0.5)
                
                if iou > overlap_threshold or centroid_overlap:
                    suppressed.add(jdx)
        
        return [boxes[i] for i in keep]
    
    def _compute_iou(self, box_a: np.ndarray, box_b: np.ndarray) -> float:
        """Compute Intersection over Union between two boxes [x, y, w, h]."""
        x1 = max(box_a[0], box_b[0])
        y1 = max(box_a[1], box_b[1])
        x2 = min(box_a[0] + box_a[2], box_b[0] + box_b[2])
        y2 = min(box_a[1] + box_a[3], box_b[1] + box_b[3])
        
        inter = max(0, x2 - x1) * max(0, y2 - y1)
        if inter == 0:
            return 0.0
        
        area_a = box_a[2] * box_a[3]
        area_b = box_b[2] * box_b[3]
        union = area_a + area_b - inter
        
        return inter / union if union > 0 else 0.0
