"""
People detection module using YOLOv4-tiny deep learning model.
Uses OpenCV DNN to run YOLO inference for accurate person-only detection.
Falls back to HOG+SVM if model files are unavailable.
"""

import cv2
import numpy as np
import os
import urllib.request
from typing import List, Tuple

from config.settings import AppConfig


COCO_PERSON_CLASS_ID = 0

YOLO_WEIGHTS_URL = "https://github.com/AlexeyAB/darknet/releases/download/yolov4/yolov4-tiny.weights"
YOLO_CFG_URL = "https://raw.githubusercontent.com/AlexeyAB/darknet/master/cfg/yolov4-tiny.cfg"


class PeopleDetector:
    """Detect people using YOLOv4-tiny via OpenCV DNN.
    Only detects 'person' class - ignores trolleys, luggage, baskets, equipment.
    Falls back to HOG+SVM if YOLO model is unavailable."""

    def __init__(self):
        """Initialize YOLO detector with automatic model download."""
        self.config = AppConfig()
        self.use_yolo = False
        self.net = None
        self.output_layers = None

        self._init_yolo()

        self.hog = cv2.HOGDescriptor()
        self.hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())

        if self.use_yolo:
            print("People Detector: YOLOv4-tiny loaded (deep learning - accurate)")
        else:
            print("People Detector: HOG+SVM fallback (less accurate)")

    def _init_yolo(self):
        """Initialize YOLO model, downloading files if needed."""
        model_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models")
        os.makedirs(model_dir, exist_ok=True)

        weights_path = os.path.join(model_dir, "yolov4-tiny.weights")
        cfg_path = os.path.join(model_dir, "yolov4-tiny.cfg")

        try:
            if not os.path.exists(weights_path):
                print("Downloading YOLOv4-tiny weights (~23MB)... One-time download.")
                urllib.request.urlretrieve(YOLO_WEIGHTS_URL, weights_path)
                print("YOLOv4-tiny weights downloaded.")

            if not os.path.exists(cfg_path):
                print("Downloading YOLOv4-tiny config...")
                urllib.request.urlretrieve(YOLO_CFG_URL, cfg_path)
                print("YOLOv4-tiny config downloaded.")

            if os.path.getsize(weights_path) < 1000000:
                os.remove(weights_path)
                raise ValueError("Weights file corrupt or incomplete")

            self.net = cv2.dnn.readNetFromDarknet(cfg_path, weights_path)
            self.net.setPreferableBackend(cv2.dnn.DNN_BACKEND_OPENCV)
            self.net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)

            layer_names = self.net.getLayerNames()
            unconnected = self.net.getUnconnectedOutLayers()
            self.output_layers = [layer_names[i - 1] for i in unconnected.flatten()]

            self.use_yolo = True

        except Exception as e:
            print(f"YOLO init failed: {e}")
            print("Using HOG+SVM fallback.")
            self.use_yolo = False

    def detect(self, image: np.ndarray) -> Tuple[List[List[int]], int, List[Tuple[int, int]]]:
        """
        Detect people in an image.

        Args:
            image: Input image as numpy array (RGB format)

        Returns:
            Tuple of (bounding_boxes, count, centroids)
        """
        if self.use_yolo:
            return self._detect_yolo(image)
        else:
            return self._detect_hog_fallback(image)

    def _detect_yolo(self, image: np.ndarray) -> Tuple[List[List[int]], int, List[Tuple[int, int]]]:
        """Detect people using YOLOv4-tiny - person class only."""
        height, width = image.shape[:2]

        bgr_image = cv2.cvtColor(image, cv2.COLOR_RGB2BGR)

        input_size = self.config.YOLO_INPUT_SIZE
        blob = cv2.dnn.blobFromImage(
            bgr_image, 1/255.0, (input_size, input_size),
            swapRB=False, crop=False
        )

        self.net.setInput(blob)
        outputs = self.net.forward(self.output_layers)

        boxes = []
        confidences = []

        for output in outputs:
            for detection in output:
                scores = detection[5:]
                class_id = np.argmax(scores)
                confidence = scores[class_id]

                if class_id == COCO_PERSON_CLASS_ID and confidence > self.config.YOLO_CONFIDENCE:
                    center_x = int(detection[0] * width)
                    center_y = int(detection[1] * height)
                    w = int(detection[2] * width)
                    h = int(detection[3] * height)

                    x = center_x - w // 2
                    y = center_y - h // 2

                    boxes.append([x, y, w, h])
                    confidences.append(float(confidence))

        if len(boxes) == 0:
            return [], 0, []

        indices = cv2.dnn.NMSBoxes(
            boxes, confidences,
            self.config.YOLO_CONFIDENCE,
            self.config.YOLO_NMS_THRESHOLD
        )

        final_boxes = []
        if len(indices) > 0:
            for i in indices.flatten():
                final_boxes.append(boxes[i])

        centroids = []
        for (x, y, w, h) in final_boxes:
            cx = x + w // 2
            cy = y + h // 2
            centroids.append((cx, cy))

        return final_boxes, len(final_boxes), centroids

    def _detect_hog_fallback(self, image: np.ndarray) -> Tuple[List[List[int]], int, List[Tuple[int, int]]]:
        """HOG+SVM fallback detection if YOLO is unavailable."""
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

        if len(boxes) == 0:
            return [], 0, []

        if scale != 1.0:
            boxes = [[int(x/scale), int(y/scale), int(w/scale), int(h/scale)]
                     for x, y, w, h in boxes]
        else:
            boxes = [[int(x), int(y), int(w), int(h)] for x, y, w, h in boxes]

        centroids = []
        for (x, y, w, h) in boxes:
            cx = x + w // 2
            cy = y + h // 2
            centroids.append((cx, cy))

        return boxes, len(boxes), centroids
