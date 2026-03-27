"""
Application configuration management with environment variable support.
"""

import os
from typing import Optional


class AppConfig:
    """Application configuration from environment variables with defaults."""
    
    APP_TITLE: str = os.getenv("APP_TITLE", "Smart Public Queue Traffic Analyzer")
    APP_DESCRIPTION: str = os.getenv(
        "APP_DESCRIPTION",
        "AI-Powered Decision Assistant with Advanced Analytics"
    )
    
    # YOLO Detection Settings (primary detector)
    YOLO_INPUT_SIZE: int = int(os.getenv("YOLO_INPUT_SIZE", "416"))
    YOLO_CONFIDENCE: float = float(os.getenv("YOLO_CONFIDENCE", "0.3"))
    YOLO_NMS_THRESHOLD: float = float(os.getenv("YOLO_NMS_THRESHOLD", "0.4"))
    
    # HOG Fallback Settings (used if YOLO model unavailable)
    DETECTION_SCALE_THRESHOLD: int = int(os.getenv("DETECTION_SCALE_THRESHOLD", "1600"))
    DETECTION_WIN_STRIDE: int = int(os.getenv("DETECTION_WIN_STRIDE", "8"))
    DETECTION_PADDING: int = int(os.getenv("DETECTION_PADDING", "4"))
    DETECTION_SCALE_FACTOR: float = float(os.getenv("DETECTION_SCALE_FACTOR", "1.05"))
    
    MIN_DISTANCE_THRESHOLD: int = int(os.getenv("MIN_DISTANCE_THRESHOLD", "100"))
    
    HEATMAP_GAUSSIAN_SIGMA: int = int(os.getenv("HEATMAP_GAUSSIAN_SIGMA", "50"))
    
    VIDEO_SAMPLE_INTERVAL: int = int(os.getenv("VIDEO_SAMPLE_INTERVAL", "10"))
    
    SERVER_PORT: int = int(os.getenv("SERVER_PORT", "7860"))
    SERVER_NAME: str = os.getenv("SERVER_NAME", "0.0.0.0")
    SHARE_INTERFACE: bool = os.getenv("SHARE_INTERFACE", "false").lower() == "true"
    
    ENABLE_ANALYTICS_DEFAULT: bool = os.getenv("ENABLE_ANALYTICS_DEFAULT", "true").lower() == "true"
    
    @classmethod
    def validate(cls) -> bool:
        """Validate configuration values."""
        try:
            assert cls.DETECTION_SCALE_THRESHOLD > 0, "Scale threshold must be positive"
            assert cls.MIN_DISTANCE_THRESHOLD > 0, "Distance threshold must be positive"
            assert cls.SERVER_PORT > 0, "Server port must be positive"
            return True
        except AssertionError as e:
            print(f"Configuration validation error: {e}")
            return False
