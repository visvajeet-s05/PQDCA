"""
Application-wide constants and configuration values.
"""

from typing import Dict, List, Tuple


QUEUE_TYPES: List[str] = [
    "College Office",
    "Hospital",
    "Railway Counter",
    "Supermarket"
]

SERVICE_TIMES: Dict[str, int] = {
    "College Office": 2,
    "Hospital": 5,
    "Railway Counter": 3,
    "Supermarket": 1
}

PEAK_HOURS: Dict[str, List[Tuple[int, int]]] = {
    "College Office": [(9, 11), (14, 16)],
    "Hospital": [(10, 12), (15, 17)],
    "Railway Counter": [(7, 9), (17, 19)],
    "Supermarket": [(18, 20)],
}

ERROR_MESSAGES: Dict[str, str] = {
    "NO_FILE": "Please upload an image or video file.",
    "INVALID_FORMAT": "Unsupported file format.",
    "READ_ERROR": "Could not read image.",
    "VIDEO_READ_ERROR": "Could not read video.",
    "NO_FRAMES": "No frames could be processed.",
    "PROCESSING_ERROR": "Error during processing"
}

SUCCESS_MESSAGES: Dict[str, str] = {
    "ALL_CLEAR": "ALL CLEAR: Good conditions for visit",
    "NOW_GOOD_TIME": "Now is a good time!"
}

DECISION_THRESHOLDS: Dict[str, int] = {
    "GO_NOW": 10,
    "MODERATE": 20
}

SOCIAL_DISTANCING_CONFIG: Dict[str, float] = {
    "COMPLIANCE_THRESHOLD": 70.0,
    "MIN_COMPLIANCE_GOOD": 70.0
}

UI_CONFIG: Dict[str, any] = {
    "IMAGE_HEIGHT": 400,
    "THEME": "soft",
    "BUTTON_SIZE": "lg",
    "BUTTON_VARIANT": "primary"
}

SUPPORTED_IMAGE_FORMATS: List[str] = ['.jpg', '.jpeg', '.png', '.bmp', '.webp']
SUPPORTED_VIDEO_FORMATS: List[str] = ['.mp4', '.avi', '.mov', '.mkv', '.webm']

ALERT_THRESHOLDS: Dict[str, int] = {
    "HIGH_CROWD": 15,
    "MODERATE_CROWD": 10,
    "LONG_WAIT": 30,
    "HOSPITAL_CROWD": 8,
    "SUPERMARKET_CROWD": 12
}

QUEUE_SPECIFIC_RECOMMENDATIONS: Dict[str, str] = {
    "College Office": "Best: Early morning (8-9 AM) or late afternoon (4-5 PM)",
    "Hospital": "Best: Early morning (8-9 AM) to avoid crowds",
    "Railway Counter": "Best: Mid-day (11 AM - 2 PM) for shorter queues",
    "Supermarket": "Best: Weekday mornings (9-11 AM)"
}

DECISION_COLORS: Dict[str, Tuple[int, int, int]] = {
    "GO_NOW": (0, 255, 0),
    "MODERATE": (0, 255, 255),
    "COME_LATER": (0, 0, 255)
}

ANALYTICS_COLORS: Dict[str, str] = {
    "PRIMARY": "#2196F3",
    "WARNING": "#FF9800",
    "SUCCESS": "#4CAF50",
    "DANGER": "#F44336",
    "PURPLE": "#9C27B0"
}
