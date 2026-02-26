"""
Image manipulation utilities.
"""

import cv2
import numpy as np
import io
from PIL import Image
from matplotlib.figure import Figure
from matplotlib.backends.backend_agg import FigureCanvasAgg
from typing import List, Tuple

from config.constants import DECISION_COLORS


def annotate_image(
    image: np.ndarray,
    boxes: List[List[int]],
    centroids: List[Tuple[int, int]],
    violations: List[Tuple[int, int, float]],
    count: int,
    wait_time: float,
    decision: str
) -> np.ndarray:
    """
    Enhanced annotation with social distancing violations.
    
    Args:
        image: Original image
        boxes: Bounding boxes
        centroids: Centroid coordinates
        violations: List of violations
        count: People count
        wait_time: Wait time
        decision: Decision text
        
    Returns:
        Annotated image
    """
    annotated = image.copy()
    
    for idx, (x, y, w, h) in enumerate(boxes):
        is_violation = any(idx in [v[0], v[1]] for v in violations)
        color = (0, 0, 255) if is_violation else (0, 255, 0)
        cv2.rectangle(annotated, (x, y), (x + w, y + h), color, 2)
    
    for (i, j, dist) in violations:
        cv2.line(annotated, centroids[i], centroids[j], (0, 0, 255), 2)
        mid_x = (centroids[i][0] + centroids[j][0]) // 2
        mid_y = (centroids[i][1] + centroids[j][1]) // 2
        cv2.putText(annotated, f"{dist:.0f}px", (mid_x, mid_y),
                   cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
    
    overlay_height = 120
    overlay = annotated.copy()
    cv2.rectangle(overlay, (0, 0), (annotated.shape[1], overlay_height), 
                 (0, 0, 0), -1)
    cv2.addWeighted(overlay, 0.7, annotated, 0.3, 0, annotated)
    
    font = cv2.FONT_HERSHEY_SIMPLEX
    cv2.putText(annotated, f"People Count: {count}", (10, 30),
               font, 1, (255, 255, 255), 2)
    cv2.putText(annotated, f"Wait Time: {wait_time:.0f} min", (10, 70),
               font, 1, (255, 255, 255), 2)
    
    decision_color = get_decision_color(wait_time)
    cv2.putText(annotated, f"Decision: {decision}", (10, 110),
               font, 1, decision_color, 2)
    
    return annotated


def get_decision_color(wait_time: float) -> Tuple[int, int, int]:
    """Get color based on wait time."""
    if wait_time < 10:
        return DECISION_COLORS["GO_NOW"]
    elif wait_time <= 20:
        return DECISION_COLORS["MODERATE"]
    else:
        return DECISION_COLORS["COME_LATER"]


def convert_figure_to_image(fig: Figure) -> Image.Image:
    """
    Convert matplotlib figure to PIL Image.
    
    Args:
        fig: Matplotlib figure
        
    Returns:
        PIL Image
    """
    canvas = FigureCanvasAgg(fig)
    canvas.draw()
    buf = io.BytesIO()
    canvas.print_png(buf)
    buf.seek(0)
    img = Image.open(buf)
    return img
