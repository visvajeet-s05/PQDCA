"""
Main application initialization and launch.
"""

import matplotlib
matplotlib.use('Agg')

from config.settings import AppConfig
from core.people_detector import PeopleDetector
from core.social_distancing import SocialDistancingAnalyzer
from core.heatmap_generator import HeatmapGenerator
from core.flow_analyzer import FlowAnalyzer
from services.queue_analyzer import QueueAnalyzerService
from services.image_processor import ImageProcessorService
from services.video_processor import VideoProcessorService
from utils.analytics_generator import AnalyticsGenerator
from ui.interface import create_gradio_interface


def initialize_services():
    """
    Initialize all application services and dependencies.
    
    Returns:
        Tuple of (image_processor, video_processor)
    """
    print("Initializing Smart Queue Traffic Analyzer...")
    
    config = AppConfig()
    
    if not config.validate():
        raise ValueError("Configuration validation failed")
    
    print("Creating core components...")
    detector = PeopleDetector()
    social_analyzer = SocialDistancingAnalyzer()
    heatmap_gen = HeatmapGenerator()
    flow_analyzer = FlowAnalyzer()
    
    print("Creating service layer...")
    queue_analyzer = QueueAnalyzerService()
    analytics_gen = AnalyticsGenerator()
    
    image_processor = ImageProcessorService(
        detector=detector,
        social_analyzer=social_analyzer,
        heatmap_gen=heatmap_gen,
        queue_analyzer=queue_analyzer,
        analytics_gen=analytics_gen
    )
    
    video_processor = VideoProcessorService(
        detector=detector,
        social_analyzer=social_analyzer,
        heatmap_gen=heatmap_gen,
        flow_analyzer=flow_analyzer,
        queue_analyzer=queue_analyzer,
        analytics_gen=analytics_gen
    )
    
    print("Services initialized successfully!")
    return image_processor, video_processor


def main():
    """Main application entry point."""
    try:
        config = AppConfig()
        
        image_processor, video_processor = initialize_services()
        
        print("Creating Gradio interface...")
        interface = create_gradio_interface(image_processor, video_processor)
        
        print(f"Launching {config.APP_TITLE}...")
        interface.launch(
            server_port=config.SERVER_PORT,
            server_name=config.SERVER_NAME,
            share=config.SHARE_INTERFACE
        )
        
    except Exception as e:
        print(f"Error during application startup: {e}")
        raise


if __name__ == "__main__":
    main()
