"""
Main Gradio interface assembly.
"""

import gradio as gr

from ui.components import UIComponents
from ui.event_handlers import create_event_handlers
from ui.styles import CUSTOM_CSS
from services.image_processor import ImageProcessorService
from services.video_processor import VideoProcessorService
from config.settings import AppConfig


def create_gradio_interface(
    image_processor: ImageProcessorService,
    video_processor: VideoProcessorService
) -> gr.Blocks:
    """
    Create and configure the Gradio interface.
    
    Args:
        image_processor: Image processing service
        video_processor: Video processing service
        
    Returns:
        Configured Gradio Blocks interface
    """
    config = AppConfig()
    ui_components = UIComponents()
    event_handlers = create_event_handlers(image_processor, video_processor)
    
    with gr.Blocks(theme=gr.themes.Soft(), title=config.APP_TITLE) as app:
        
        gr.Markdown(f"""
        # {config.APP_TITLE}
        ### {config.APP_DESCRIPTION}
        
        **New Features:** Crowd Density Heatmap | Queue Flow Analysis | Social Distancing Check | Smart Alerts | Peak Time Prediction
        """)
        
        with gr.Row():
            with gr.Column(scale=1):
                gr.Markdown("### Input Configuration")
                
                file_input = ui_components.create_file_input()
                queue_type = ui_components.create_queue_type_dropdown()
                show_analytics = ui_components.create_analytics_checkbox()
                analyze_btn = ui_components.create_analyze_button()
                
                gr.Markdown("""
                ---
                ### Enhanced Features
                
                - **Social Distancing Check**  
                - **Crowd Density Heatmap**  
                - **Queue Flow Rate (Video)**  
                - **Peak Time Predictions**  
                - **Smart Alert System**  
                - **Comprehensive Analytics**
                
                ---
                **Supported Formats:**
                - Images: JPG, PNG, BMP, WEBP
                - Videos: MP4, AVI, MOV
                """)
            
            with gr.Column(scale=2):
                gr.Markdown("### Analysis Dashboard")
                
                with gr.Tabs():
                    with gr.Tab("Annotated Output"):
                        output_image = ui_components.create_output_image("Detection & Analysis")
                    
                    with gr.Tab("Density Heatmap"):
                        output_heatmap = ui_components.create_output_image("Crowd Density Heatmap")
                
                output_metrics = ui_components.create_metrics_output()
                
                with gr.Accordion("Advanced Analytics", open=True):
                    output_chart = ui_components.create_output_chart()
        
        gr.Markdown("""
        ---
        ### About This Project
        
        **Technology Stack:** OpenCV HOG+SVM | Advanced Computer Vision | AI Analytics  
        **Project Type:** Final Year Engineering Project  
        **Innovation Level:** Conference-Ready with 5+ Innovative Features  
        **Deployment:** CPU-Optimized for Hugging Face Spaces (Free Tier)
        
        **Key Innovations:**
        1. Real-time crowd density heatmap visualization
        2. Social distancing compliance monitoring
        3. Queue flow rate prediction and trend analysis
        4. Intelligent peak-time recommendations
        5. Multi-metric smart alert system
        6. Comprehensive analytics dashboard
        
        **Use Cases:** Campus Management | Hospital Traffic Control | Public Transport | Retail Analytics
        """)
        
        analyze_btn.click(
            fn=event_handlers["analyze_queue"],
            inputs=[file_input, queue_type, show_analytics],
            outputs=[output_image, output_metrics, output_chart, output_heatmap]
        )
    
    return app
