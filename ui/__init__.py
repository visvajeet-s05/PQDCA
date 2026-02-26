"""
User interface package for Smart Queue Traffic Analyzer.
"""

from .components import UIComponents
from .event_handlers import create_event_handlers
from .interface import create_gradio_interface
from .styles import CUSTOM_CSS

__all__ = [
    'UIComponents',
    'create_event_handlers',
    'create_gradio_interface',
    'CUSTOM_CSS'
]
