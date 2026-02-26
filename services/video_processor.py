"""
Video processing service.
"""

import cv2
import numpy as np
from typing import Optional, Tuple, List

from core.people_detector import PeopleDetector
from core.social_distancing import SocialDistancingAnalyzer
from core.heatmap_generator import HeatmapGenerator
from core.flow_analyzer import FlowAnalyzer
from services.queue_analyzer import QueueAnalyzerService
from utils.formatters import format_metrics
from utils.image_utils import annotate_image
from utils.analytics_generator import AnalyticsGenerator
from config.settings import AppConfig
from config.constants import ERROR_MESSAGES


class VideoProcessorService:
    """Service for processing video files."""
    
    def __init__(
        self,
        detector: PeopleDetector,
        social_analyzer: SocialDistancingAnalyzer,
        heatmap_gen: HeatmapGenerator,
        flow_analyzer: FlowAnalyzer,
        queue_analyzer: QueueAnalyzerService,
        analytics_gen: AnalyticsGenerator
    ):
        """Initialize video processor service."""
        self.detector = detector
        self.social_analyzer = social_analyzer
        self.heatmap_gen = heatmap_gen
        self.flow_analyzer = flow_analyzer
        self.queue_analyzer = queue_analyzer
        self.analytics_gen = analytics_gen
        self.config = AppConfig()
    
    def process(
        self,
        video_path: str,
        queue_type: str,
        show_analytics: bool
    ) -> Tuple[Optional[np.ndarray], str, Optional[object], Optional[np.ndarray]]:
        """
        Process video with flow rate analysis.
        
        Args:
            video_path: Path to video file
            queue_type: Type of queue
            show_analytics: Whether to generate analytics charts
            
        Returns:
            Tuple of (annotated_frame, metrics_text, charts, heatmap)
        """
        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            return None, ERROR_MESSAGES["VIDEO_READ_ERROR"], None, None
        
        frame_counts = []
        frame_indices = []
        compliance_scores = []
        last_annotated = None
        last_centroids = []
        
        frame_idx = 0
        sample_interval = self.config.VIDEO_SAMPLE_INTERVAL
        
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            
            if frame_idx % sample_interval == 0:
                frame_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                boxes, count, centroids = self.detector.detect(frame_rgb)
                
                _, compliance, violations = self.social_analyzer.analyze(centroids)
                
                frame_counts.append(count)
                frame_indices.append(frame_idx)
                compliance_scores.append(compliance)
                
                if len(frame_counts) > 0:
                    wait_time = self.queue_analyzer.calculate_wait_time(count, queue_type)
                    decision_text, _ = self.queue_analyzer.make_decision(wait_time)
                    last_annotated = annotate_image(
                        frame_rgb, boxes, centroids, violations, count, wait_time, decision_text
                    )
                    last_centroids = centroids
            
            frame_idx += 1
        
        cap.release()
        
        if len(frame_counts) == 0:
            return None, ERROR_MESSAGES["NO_FRAMES"], None, None
        
        avg_count = np.mean(frame_counts)
        max_count = np.max(frame_counts)
        min_count = np.min(frame_counts)
        avg_compliance = np.mean(compliance_scores)
        
        flow_rate, flow_desc = self.flow_analyzer.calculate_flow_rate(frame_counts)
        
        wait_time = self.queue_analyzer.calculate_wait_time(avg_count, queue_type)
        decision_text, decision_type = self.queue_analyzer.make_decision(wait_time)
        
        is_peak, time_recommendations = self.queue_analyzer.predict_best_time(queue_type, int(avg_count))
        
        alerts = self.queue_analyzer.generate_smart_alerts(int(avg_count), wait_time, avg_compliance, queue_type)
        
        metrics = format_metrics(
            count=avg_count,
            wait_time=wait_time,
            decision_text=decision_text,
            compliance=avg_compliance,
            is_compliant=avg_compliance > 70,
            violations=[],
            is_peak=is_peak,
            time_recommendations=time_recommendations,
            alerts=alerts,
            is_video=True,
            max_count=max_count,
            min_count=min_count,
            frames_analyzed=len(frame_counts),
            flow_rate=flow_rate,
            flow_desc=flow_desc
        )
        
        charts = None
        heatmap = None
        if show_analytics:
            charts = self.analytics_gen.create_video_analytics(
                frame_indices, frame_counts, compliance_scores, avg_count, max_count, flow_rate
            )
            if last_centroids and last_annotated is not None:
                heatmap = self.heatmap_gen.generate(last_annotated.shape, last_centroids)
        
        return last_annotated, metrics, charts, heatmap
