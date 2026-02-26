"""
Event handlers for UI interactions.
"""

import os
from typing import Callable, Tuple, Optional
import numpy as np
from PIL import Image

from services.image_processor import ImageProcessorService
from services.video_processor import VideoProcessorService
from utils.validators import validate_file
from config.constants import ERROR_MESSAGES


def create_event_handlers(
    image_processor: ImageProcessorService,
    video_processor: VideoProcessorService
) -> dict:
    """
    Factory for event handlers with dependency injection.
    
    Args:
        image_processor: Image processing service
        video_processor: Video processing service
        
    Returns:
        Dictionary of event handler functions
    """
    
    def analyze_queue_handler(
        file,
        queue_type: str,
        show_analytics: bool
    ) -> Tuple[Optional[np.ndarray], str, Optional[Image.Image], Optional[np.ndarray]]:
        """
        Main analysis event handler.
        
        Args:
            file: Uploaded file object
            queue_type: Type of queue
            show_analytics: Whether to show analytics
            
        Returns:
            Tuple of (annotated_image, metrics_text, charts, heatmap)
        """
        if file is None:
            return None, ERROR_MESSAGES["NO_FILE"], None, None
        
        is_valid, file_type, error_msg = validate_file(file.name)
        
        if not is_valid:
            return None, f"{ERROR_MESSAGES['INVALID_FORMAT']} {error_msg}", None, None
        
        try:
            if file_type == "image":
                return image_processor.process(file.name, queue_type, show_analytics)
            elif file_type == "video":
                return video_processor.process(file.name, queue_type, show_analytics)
            else:
                return None, ERROR_MESSAGES["INVALID_FORMAT"], None, None
        except Exception as e:
            return None, f"{ERROR_MESSAGES['PROCESSING_ERROR']}: {str(e)}", None, None
    
    return {
        "analyze_queue": analyze_queue_handler
    }
