"""
Configuration package for Smart Queue Traffic Analyzer.
"""

from .settings import AppConfig
from .constants import (
    QUEUE_TYPES,
    SERVICE_TIMES,
    PEAK_HOURS,
    ERROR_MESSAGES,
    SUCCESS_MESSAGES,
    DECISION_THRESHOLDS,
    SOCIAL_DISTANCING_CONFIG,
    UI_CONFIG
)

__all__ = [
    'AppConfig',
    'QUEUE_TYPES',
    'SERVICE_TIMES',
    'PEAK_HOURS',
    'ERROR_MESSAGES',
    'SUCCESS_MESSAGES',
    'DECISION_THRESHOLDS',
    'SOCIAL_DISTANCING_CONFIG',
    'UI_CONFIG'
]
