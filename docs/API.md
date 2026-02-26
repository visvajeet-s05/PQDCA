# API Reference

## Overview

This document provides a comprehensive reference for all modules, classes, and functions in the Smart Queue Traffic Analyzer.

---

## Configuration Module (`config/`)

### `config.settings`

#### `AppConfig`

Application configuration class with environment variable support.

**Attributes:**

| Attribute | Type | Default | Description |
|-----------|------|---------|-------------|
| `APP_TITLE` | str | "Smart Public Queue Traffic Analyzer" | Application title |
| `APP_DESCRIPTION` | str | "AI-Powered Decision Assistant..." | Application description |
| `DETECTION_SCALE_THRESHOLD` | int | 800 | Image width threshold for scaling |
| `DETECTION_WIN_STRIDE` | int | 8 | HOG detection window stride |
| `DETECTION_PADDING` | int | 4 | HOG detection padding |
| `DETECTION_SCALE_FACTOR` | float | 1.05 | HOG detection scale factor |
| `MIN_DISTANCE_THRESHOLD` | int | 100 | Social distancing threshold (pixels) |
| `HEATMAP_GAUSSIAN_SIGMA` | int | 50 | Gaussian blur sigma for heatmap |
| `VIDEO_SAMPLE_INTERVAL` | int | 10 | Frame sampling interval for video |
| `SERVER_PORT` | int | 7860 | Server port |
| `SERVER_NAME` | str | "0.0.0.0" | Server bind address |
| `SHARE_INTERFACE` | bool | False | Enable Gradio sharing |
| `ENABLE_ANALYTICS_DEFAULT` | bool | True | Enable analytics by default |

**Methods:**

```python
@classmethod
def validate(cls) -> bool:
    """Validate configuration values."""
```

### `config.constants`

Application-wide constants.

**Constants:**

- `QUEUE_TYPES`: List of supported queue types
- `SERVICE_TIMES`: Service time per person by queue type (minutes)
- `PEAK_HOURS`: Peak hour ranges by queue type
- `ERROR_MESSAGES`: Error message templates
- `SUCCESS_MESSAGES`: Success message templates
- `DECISION_THRESHOLDS`: Wait time thresholds for decisions
- `SOCIAL_DISTANCING_CONFIG`: Social distancing configuration
- `SUPPORTED_IMAGE_FORMATS`: Supported image file extensions
- `SUPPORTED_VIDEO_FORMATS`: Supported video file extensions
- `ALERT_THRESHOLDS`: Threshold values for alerts
- `DECISION_COLORS`: RGB colors for decision visualization

---

## Core Module (`core/`)

### `core.people_detector`

#### `PeopleDetector`

People detection using HOG+SVM.

**Methods:**

```python
def __init__(self):
    """Initialize HOG descriptor with default people detector."""

def detect(self, image: np.ndarray) -> Tuple[List[List[int]], int, List[Tuple[int, int]]]:
    """
    Detect people in an image.
    
    Args:
        image: Input image as numpy array (RGB format)
        
    Returns:
        Tuple of (bounding_boxes, count, centroids)
        - bounding_boxes: List of [x, y, w, h] for each detection
        - count: Number of people detected
        - centroids: List of (cx, cy) centroid coordinates
    """
```

### `core.social_distancing`

#### `SocialDistancingAnalyzer`

Analyze social distancing compliance.

**Methods:**

```python
def __init__(self):
    """Initialize social distancing analyzer."""

def analyze(self, centroids: List[Tuple[int, int]]) -> Tuple[bool, float, List[Tuple[int, int, float]]]:
    """
    Check if people maintain safe distance.
    
    Args:
        centroids: List of (x, y) centroid coordinates
        
    Returns:
        Tuple of (is_compliant, compliance_percentage, violations)
        - is_compliant: True if no violations
        - compliance_percentage: Percentage of compliant pairs
        - violations: List of (person1_idx, person2_idx, distance)
    """
```

### `core.heatmap_generator`

#### `HeatmapGenerator`

Generate crowd density heatmaps.

**Methods:**

```python
def __init__(self):
    """Initialize heatmap generator."""

def generate(self, image_shape: Tuple[int, int, int], centroids: List[Tuple[int, int]]) -> np.ndarray:
    """
    Generate visual heatmap of crowd concentration.
    
    Args:
        image_shape: Shape of the original image (height, width, channels)
        centroids: List of (x, y) centroid coordinates
        
    Returns:
        Colored heatmap as numpy array (BGR format)
    """
```

### `core.flow_analyzer`

#### `FlowAnalyzer`

Analyze queue flow rate.

**Methods:**

```python
def calculate_flow_rate(self, frame_counts: List[int]) -> Tuple[float, str]:
    """
    Estimate how fast people are being served.
    
    Args:
        frame_counts: List of people counts across frames
        
    Returns:
        Tuple of (average_change, flow_description)
        - average_change: Average change in count per frame
        - flow_description: Human-readable flow status
    """
```

---

## Services Module (`services/`)

### `services.queue_analyzer`

#### `QueueAnalyzerService`

Service for queue analysis and decision making.

**Methods:**

```python
def __init__(self):
    """Initialize queue analyzer service."""

def calculate_wait_time(self, queue_size: int, queue_type: str) -> float:
    """
    Calculate estimated wait time.
    
    Args:
        queue_size: Number of people in queue
        queue_type: Type of queue
        
    Returns:
        Estimated wait time in minutes
    """

def make_decision(self, wait_time: float) -> Tuple[str, str]:
    """
    Make decision based on wait time.
    
    Args:
        wait_time: Estimated wait time in minutes
        
    Returns:
        Tuple of (decision_text, decision_type)
        - decision_text: Human-readable decision
        - decision_type: "success", "warning", or "error"
    """

def predict_best_time(self, queue_type: str, current_count: int) -> Tuple[bool, List[str]]:
    """
    Suggest best time to visit based on patterns.
    
    Args:
        queue_type: Type of queue
        current_count: Current people count
        
    Returns:
        Tuple of (is_peak, recommendations)
        - is_peak: True if currently peak time
        - recommendations: List of recommendation strings
    """

def generate_smart_alerts(self, count: int, wait_time: float, compliance: float, queue_type: str) -> List[str]:
    """
    Generate actionable alerts based on conditions.
    
    Args:
        count: Number of people
        wait_time: Estimated wait time
        compliance: Social distancing compliance percentage
        queue_type: Type of queue
        
    Returns:
        List of alert messages
    """
```

### `services.image_processor`

#### `ImageProcessorService`

Service for processing single images.

**Methods:**

```python
def __init__(self, detector, social_analyzer, heatmap_gen, queue_analyzer, analytics_gen):
    """Initialize image processor service with dependencies."""

def process(self, image_path: str, queue_type: str, show_analytics: bool) -> Tuple[Optional[np.ndarray], str, Optional[object], Optional[np.ndarray]]:
    """
    Process single image with enhanced analytics.
    
    Args:
        image_path: Path to image file
        queue_type: Type of queue
        show_analytics: Whether to generate analytics charts
        
    Returns:
        Tuple of (annotated_image, metrics_text, charts, heatmap)
        - annotated_image: Annotated numpy array or None
        - metrics_text: Formatted metrics markdown
        - charts: PIL Image of analytics or None
        - heatmap: Heatmap numpy array or None
    """
```

### `services.video_processor`

#### `VideoProcessorService`

Service for processing video files.

**Methods:**

```python
def __init__(self, detector, social_analyzer, heatmap_gen, flow_analyzer, queue_analyzer, analytics_gen):
    """Initialize video processor service with dependencies."""

def process(self, video_path: str, queue_type: str, show_analytics: bool) -> Tuple[Optional[np.ndarray], str, Optional[object], Optional[np.ndarray]]:
    """
    Process video with flow rate analysis.
    
    Args:
        video_path: Path to video file
        queue_type: Type of queue
        show_analytics: Whether to generate analytics charts
        
    Returns:
        Tuple of (annotated_frame, metrics_text, charts, heatmap)
        - annotated_frame: Last annotated frame or None
        - metrics_text: Formatted metrics markdown
        - charts: PIL Image of analytics or None
        - heatmap: Heatmap of last frame or None
    """
```

---

## Utilities Module (`utils/`)

### `utils.validators`

Input validation utilities.

**Functions:**

```python
def validate_file(file_path: Optional[str]) -> tuple[bool, str, Optional[str]]:
    """
    Validate uploaded file.
    
    Args:
        file_path: Path to uploaded file
        
    Returns:
        Tuple of (is_valid, file_type, error_message)
        - is_valid: True if file is valid
        - file_type: 'image', 'video', or None
        - error_message: Error description or None
    """

def validate_queue_type(queue_type: str) -> bool:
    """
    Validate queue type.
    
    Args:
        queue_type: Queue type string
        
    Returns:
        True if valid, False otherwise
    """
```

### `utils.formatters`

Data formatting utilities.

**Functions:**

```python
def format_metrics(count, wait_time, decision_text, compliance, is_compliant, violations, is_peak, time_recommendations, alerts, is_video=False, **kwargs) -> str:
    """
    Format metrics into markdown text.
    
    Args:
        count: People count
        wait_time: Estimated wait time
        decision_text: Decision recommendation
        compliance: Social distancing compliance percentage
        is_compliant: Whether compliant
        violations: List of violations
        is_peak: Whether currently peak time
        time_recommendations: List of time recommendations
        alerts: List of alerts
        is_video: Whether processing video
        **kwargs: Additional video-specific parameters
        
    Returns:
        Formatted markdown string
    """
```

### `utils.image_utils`

Image manipulation utilities.

**Functions:**

```python
def annotate_image(image, boxes, centroids, violations, count, wait_time, decision) -> np.ndarray:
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
        Annotated image as numpy array
    """

def get_decision_color(wait_time: float) -> Tuple[int, int, int]:
    """Get RGB color based on wait time."""

def convert_figure_to_image(fig: Figure) -> Image.Image:
    """Convert matplotlib figure to PIL Image."""
```

### `utils.analytics_generator`

#### `AnalyticsGenerator`

Generate analytics charts.

**Methods:**

```python
def create_image_analytics(self, count: int, compliance: float, wait_time: float) -> Image.Image:
    """
    Create analytics dashboard for image.
    
    Args:
        count: People count
        compliance: Compliance percentage
        wait_time: Wait time
        
    Returns:
        PIL Image of analytics dashboard
    """

def create_video_analytics(self, frame_indices, frame_counts, compliance_scores, avg_count, max_count, flow_rate) -> Image.Image:
    """
    Create comprehensive analytics for video.
    
    Args:
        frame_indices: Frame index list
        frame_counts: People count per frame
        compliance_scores: Compliance scores per frame
        avg_count: Average count
        max_count: Maximum count
        flow_rate: Flow rate
        
    Returns:
        PIL Image of analytics dashboard
    """
```

---

## UI Module (`ui/`)

### `ui.components`

#### `UIComponents`

Factory for creating UI components.

**Methods:**

```python
def create_file_input(self) -> gr.File:
    """Create file upload component."""

def create_queue_type_dropdown(self) -> gr.Dropdown:
    """Create queue type dropdown."""

def create_analytics_checkbox(self) -> gr.Checkbox:
    """Create analytics toggle checkbox."""

def create_analyze_button(self) -> gr.Button:
    """Create analyze button."""

def create_output_image(self, label: str) -> gr.Image:
    """Create output image component."""

def create_output_chart(self) -> gr.Image:
    """Create output chart component."""

def create_metrics_output(self) -> gr.Markdown:
    """Create metrics markdown output."""
```

### `ui.event_handlers`

**Functions:**

```python
def create_event_handlers(image_processor, video_processor) -> dict:
    """
    Factory for event handlers with dependency injection.
    
    Args:
        image_processor: Image processing service
        video_processor: Video processing service
        
    Returns:
        Dictionary of event handler functions
    """
```

### `ui.interface`

**Functions:**

```python
def create_gradio_interface(image_processor, video_processor) -> gr.Blocks:
    """
    Create and configure the Gradio interface.
    
    Args:
        image_processor: Image processing service
        video_processor: Video processing service
        
    Returns:
        Configured Gradio Blocks interface
    """
```

---

## Main Module

### `main`

**Functions:**

```python
def initialize_services() -> Tuple[ImageProcessorService, VideoProcessorService]:
    """
    Initialize all application services and dependencies.
    
    Returns:
        Tuple of (image_processor, video_processor)
    """

def main():
    """Main application entry point."""
```

---

## Usage Examples

### Basic Detection

```python
from core.people_detector import PeopleDetector
import cv2

detector = PeopleDetector()
image = cv2.imread("queue.jpg")
image_rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)

boxes, count, centroids = detector.detect(image_rgb)
print(f"Detected {count} people")
```

### Social Distancing Analysis

```python
from core.social_distancing import SocialDistancingAnalyzer

analyzer = SocialDistancingAnalyzer()
is_compliant, compliance, violations = analyzer.analyze(centroids)
print(f"Compliance: {compliance:.1f}%")
```

### Queue Analysis

```python
from services.queue_analyzer import QueueAnalyzerService

service = QueueAnalyzerService()
wait_time = service.calculate_wait_time(10, "Hospital")
decision, decision_type = service.make_decision(wait_time)
print(f"Wait time: {wait_time} min - {decision}")
```

### Complete Processing

```python
from main import initialize_services

image_processor, video_processor = initialize_services()
annotated, metrics, charts, heatmap = image_processor.process(
    "queue.jpg", 
    "College Office", 
    show_analytics=True
)
```

---

## Error Handling

All functions handle errors gracefully and return appropriate error messages or None values.

**Common Error Returns:**

- `None` for failed operations
- Error message strings in metrics
- Empty lists for no results
- Default values for missing data

---

## Type Hints

All functions use comprehensive type hints for better IDE support and code clarity.

**Common Types:**

```python
from typing import List, Tuple, Optional, Dict, Any
import numpy as np
from PIL import Image
```

---

## Performance Notes

- **Detection**: ~1-2 seconds per image on CPU
- **Video**: Processes every Nth frame (configurable)
- **Memory**: Efficient numpy operations
- **Scaling**: Stateless design for horizontal scaling

---

**Last Updated**: 2024  
**Version**: 1.0.0
