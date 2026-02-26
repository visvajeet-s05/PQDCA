"""
Image processing service.
"""

import cv2
import numpy as np
from typing import Optional, Tuple

from core.people_detector import PeopleDetector
from core.social_distancing import SocialDistancingAnalyzer
from core.heatmap_generator import HeatmapGenerator
from services.queue_analyzer import QueueAnalyzerService
from utils.formatters import format_metrics
from utils.image_utils import annotate_image
from utils.analytics_generator import AnalyticsGenerator
from config.constants import ERROR_MESSAGES


class ImageProcessorService:
    """Service for processing single images."""
    
    def __init__(
        self,
        detector: PeopleDetector,
        social_analyzer: SocialDistancingAnalyzer,
        heatmap_gen: HeatmapGenerator,
        queue_analyzer: QueueAnalyzerService,
        analytics_gen: AnalyticsGenerator
    ):
        """Initialize image processor service."""
        self.detector = detector
        self.social_analyzer = social_analyzer
        self.heatmap_gen = heatmap_gen
        self.queue_analyzer = queue_analyzer
        self.analytics_gen = analytics_gen
    
    def process(
        self,
        image_path: str,
        queue_type: str,
        show_analytics: bool
    ) -> Tuple[Optional[np.ndarray], str, Optional[object], Optional[np.ndarray]]:
        """
        Process single image with enhanced analytics.
        
        Args:
            image_path: Path to image file
            queue_type: Type of queue
            show_analytics: Whether to generate analytics charts
            
        Returns:
            Tuple of (annotated_image, metrics_text, charts, heatmap)
        """
        image = cv2.imread(image_path)
        if image is None:
            return None, ERROR_MESSAGES["READ_ERROR"], None, None
        
        image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        
        boxes, count, centroids = self.detector.detect(image)
        
        is_compliant, compliance, violations = self.social_analyzer.analyze(centroids)
        
        wait_time = self.queue_analyzer.calculate_wait_time(count, queue_type)
        decision_text, decision_type = self.queue_analyzer.make_decision(wait_time)
        
        is_peak, time_recommendations = self.queue_analyzer.predict_best_time(queue_type, count)
        
        alerts = self.queue_analyzer.generate_smart_alerts(count, wait_time, compliance, queue_type)
        
        annotated = annotate_image(image, boxes, centroids, violations, count, wait_time, decision_text)
        
        metrics = format_metrics(
            count=count,
            wait_time=wait_time,
            decision_text=decision_text,
            compliance=compliance,
            is_compliant=is_compliant,
            violations=violations,
            is_peak=is_peak,
            time_recommendations=time_recommendations,
            alerts=alerts,
            is_video=False
        )
        
        charts = None
        heatmap = None
        if show_analytics and count > 0:
            charts = self.analytics_gen.create_image_analytics(count, compliance, wait_time)
            heatmap = self.heatmap_gen.generate(image.shape, centroids)
        
        return annotated, metrics, charts, heatmap
