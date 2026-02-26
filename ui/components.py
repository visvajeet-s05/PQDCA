"""
Reusable UI components.
"""

import gradio as gr
from typing import Dict, Any

from config.constants import QUEUE_TYPES, UI_CONFIG
from config.settings import AppConfig


class UIComponents:
    """Factory for creating UI components."""
    
    def __init__(self):
        """Initialize UI components factory."""
        self.config = AppConfig()
        self.ui_config = UI_CONFIG
    
    def create_file_input(self) -> gr.File:
        """Create file upload component."""
        return gr.File(
            label="Upload Image or Video",
            file_types=["image", "video"],
            type="filepath"
        )
    
    def create_queue_type_dropdown(self) -> gr.Dropdown:
        """Create queue type dropdown."""
        return gr.Dropdown(
            choices=QUEUE_TYPES,
            value=QUEUE_TYPES[0],
            label="Queue Type",
            info="Affects wait time calculation and peak hour prediction"
        )
    
    def create_analytics_checkbox(self) -> gr.Checkbox:
        """Create analytics toggle checkbox."""
        return gr.Checkbox(
            label="Enable Advanced Analytics",
            value=self.config.ENABLE_ANALYTICS_DEFAULT,
            info="Show comprehensive charts and heatmaps"
        )
    
    def create_analyze_button(self) -> gr.Button:
        """Create analyze button."""
        return gr.Button(
            "Analyze Queue",
            variant=self.ui_config["BUTTON_VARIANT"],
            size=self.ui_config["BUTTON_SIZE"]
        )
    
    def create_output_image(self, label: str) -> gr.Image:
        """Create output image component."""
        return gr.Image(
            label=label,
            type="numpy",
            height=self.ui_config["IMAGE_HEIGHT"]
        )
    
    def create_output_chart(self) -> gr.Image:
        """Create output chart component."""
        return gr.Image(
            label="Comprehensive Analytics Dashboard",
            type="pil"
        )
    
    def create_metrics_output(self) -> gr.Markdown:
        """Create metrics markdown output."""
        return gr.Markdown(
            value="*Upload a file and click Analyze to see results*"
        )
