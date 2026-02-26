"""
Input validation utilities.
"""

import os
from typing import Optional

from config.constants import SUPPORTED_IMAGE_FORMATS, SUPPORTED_VIDEO_FORMATS, QUEUE_TYPES


def validate_file(file_path: Optional[str]) -> tuple[bool, str, Optional[str]]:
    """
    Validate uploaded file.
    
    Args:
        file_path: Path to uploaded file
        
    Returns:
        Tuple of (is_valid, file_type, error_message)
        file_type is 'image', 'video', or None
    """
    if file_path is None:
        return False, None, "No file uploaded"
    
    if not os.path.exists(file_path):
        return False, None, "File does not exist"
    
    file_ext = os.path.splitext(file_path)[1].lower()
    
    if file_ext in SUPPORTED_IMAGE_FORMATS:
        return True, "image", None
    elif file_ext in SUPPORTED_VIDEO_FORMATS:
        return True, "video", None
    else:
        return False, None, f"Unsupported file format: {file_ext}"


def validate_queue_type(queue_type: str) -> bool:
    """
    Validate queue type.
    
    Args:
        queue_type: Queue type string
        
    Returns:
        True if valid, False otherwise
    """
    return queue_type in QUEUE_TYPES
