"""
Analytics chart generation utilities.
"""

import numpy as np
import matplotlib.pyplot as plt
from matplotlib.figure import Figure
from PIL import Image
from typing import List

from utils.image_utils import convert_figure_to_image
from config.constants import ANALYTICS_COLORS


class AnalyticsGenerator:
    """Generate analytics charts and visualizations."""
    
    def create_image_analytics(self, count: int, compliance: float, wait_time: float) -> Image.Image:
        """
        Create analytics dashboard for image.
        
        Args:
            count: People count
            compliance: Compliance percentage
            wait_time: Wait time
            
        Returns:
            PIL Image of analytics
        """
        fig = Figure(figsize=(12, 4))
        
        ax1 = fig.add_subplot(131)
        metrics = ['People\nCount', 'Wait Time\n(min)', 'Compliance\n(%)']
        values = [count, wait_time, compliance]
        colors = [ANALYTICS_COLORS["PRIMARY"], ANALYTICS_COLORS["WARNING"], ANALYTICS_COLORS["SUCCESS"]]
        
        bars = ax1.barh(metrics, values, color=colors)
        ax1.set_xlabel('Value', fontsize=10)
        ax1.set_title('Key Metrics', fontsize=12, fontweight='bold')
        ax1.grid(axis='x', alpha=0.3)
        
        for bar, value in zip(bars, values):
            width = bar.get_width()
            ax1.text(width, bar.get_y() + bar.get_height()/2, 
                    f' {value:.1f}', va='center', fontsize=10, fontweight='bold')
        
        ax2 = fig.add_subplot(132)
        decision_categories = ['Go Now\n(<10min)', 'Moderate\n(10-20min)', 'Come Later\n(>20min)']
        decision_position = 0 if wait_time < 10 else (1 if wait_time <= 20 else 2)
        decision_colors = [ANALYTICS_COLORS["SUCCESS"], ANALYTICS_COLORS["WARNING"], ANALYTICS_COLORS["DANGER"]]
        
        ax2.bar(decision_categories, [1, 1, 1], color=['lightgray']*3, alpha=0.3)
        ax2.bar(decision_categories[decision_position], 1, color=decision_colors[decision_position])
        ax2.set_ylabel('Decision Level', fontsize=10)
        ax2.set_title('Decision Indicator', fontsize=12, fontweight='bold')
        ax2.set_ylim(0, 1.2)
        ax2.set_yticks([])
        
        ax3 = fig.add_subplot(133)
        compliance_data = [compliance, 100-compliance]
        colors_pie = [ANALYTICS_COLORS["SUCCESS"], '#FFCDD2']
        ax3.pie(compliance_data, labels=['Compliant', 'Gap'], autopct='%1.1f%%',
               colors=colors_pie, startangle=90)
        ax3.set_title('Social Distancing', fontsize=12, fontweight='bold')
        
        fig.tight_layout()
        
        img = convert_figure_to_image(fig)
        plt.close(fig)
        
        return img
    
    def create_video_analytics(
        self,
        frame_indices: List[int],
        frame_counts: List[int],
        compliance_scores: List[float],
        avg_count: float,
        max_count: int,
        flow_rate: float
    ) -> Image.Image:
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
            PIL Image of analytics
        """
        fig = Figure(figsize=(16, 10))
        
        ax1 = fig.add_subplot(231)
        ax1.plot(frame_indices, frame_counts, marker='o', linewidth=2, 
                markersize=4, color=ANALYTICS_COLORS["PRIMARY"], label='Detected People')
        ax1.axhline(y=avg_count, color=ANALYTICS_COLORS["WARNING"], linestyle='--', 
                   linewidth=2, label=f'Average: {avg_count:.1f}')
        ax1.axhline(y=max_count, color=ANALYTICS_COLORS["DANGER"], linestyle=':', 
                   linewidth=2, label=f'Maximum: {max_count}')
        ax1.set_xlabel('Frame Index', fontsize=10)
        ax1.set_ylabel('People Count', fontsize=10)
        ax1.set_title('People Count Over Time', fontsize=11, fontweight='bold')
        ax1.legend(fontsize=8)
        ax1.grid(True, alpha=0.3)
        
        ax2 = fig.add_subplot(232)
        stats = ['Average', 'Maximum', 'Minimum']
        values = [avg_count, max_count, np.min(frame_counts)]
        colors = [ANALYTICS_COLORS["SUCCESS"], ANALYTICS_COLORS["DANGER"], ANALYTICS_COLORS["PRIMARY"]]
        
        bars = ax2.bar(stats, values, color=colors, width=0.6)
        ax2.set_ylabel('People Count', fontsize=10)
        ax2.set_title('Queue Statistics', fontsize=11, fontweight='bold')
        ax2.grid(axis='y', alpha=0.3)
        
        for bar, value in zip(bars, values):
            height = bar.get_height()
            ax2.text(bar.get_x() + bar.get_width()/2., height,
                    f'{value:.1f}', ha='center', va='bottom', fontsize=9, fontweight='bold')
        
        ax3 = fig.add_subplot(233)
        ax3.plot(frame_indices, compliance_scores, marker='s', linewidth=2,
                markersize=4, color=ANALYTICS_COLORS["SUCCESS"], label='Compliance')
        ax3.axhline(y=70, color='red', linestyle='--', linewidth=1, label='Minimum (70%)')
        ax3.set_xlabel('Frame Index', fontsize=10)
        ax3.set_ylabel('Compliance (%)', fontsize=10)
        ax3.set_title('Social Distancing Compliance', fontsize=11, fontweight='bold')
        ax3.legend(fontsize=8)
        ax3.grid(True, alpha=0.3)
        ax3.set_ylim(0, 105)
        
        ax4 = fig.add_subplot(234)
        ax4.hist(frame_counts, bins=10, color=ANALYTICS_COLORS["PURPLE"], edgecolor='black', alpha=0.7)
        ax4.axvline(avg_count, color='red', linestyle='--', linewidth=2, label='Mean')
        ax4.set_xlabel('People Count', fontsize=10)
        ax4.set_ylabel('Frequency', fontsize=10)
        ax4.set_title('Count Distribution', fontsize=11, fontweight='bold')
        ax4.legend(fontsize=8)
        ax4.grid(axis='y', alpha=0.3)
        
        ax5 = fig.add_subplot(235)
        flow_categories = ['Fast\nDecrease', 'Stable', 'Slow\nIncrease']
        flow_position = 0 if flow_rate < -0.5 else (1 if abs(flow_rate) <= 0.5 else 2)
        flow_colors = [ANALYTICS_COLORS["SUCCESS"], ANALYTICS_COLORS["WARNING"], ANALYTICS_COLORS["DANGER"]]
        
        ax5.bar(flow_categories, [1, 1, 1], color=['lightgray']*3, alpha=0.3)
        ax5.bar(flow_categories[flow_position], 1, color=flow_colors[flow_position])
        ax5.set_ylabel('Flow Status', fontsize=10)
        ax5.set_title('Queue Flow Rate', fontsize=11, fontweight='bold')
        ax5.set_ylim(0, 1.2)
        ax5.set_yticks([])
        ax5.text(flow_position, 0.5, f'{flow_rate:.2f}', ha='center', va='center',
                fontsize=14, fontweight='bold', color='white')
        
        ax6 = fig.add_subplot(236)
        ax6.axis('off')
        summary_text = f"""
        SUMMARY INSIGHTS
        
        Total Frames: {len(frame_counts)}
        Avg People: {avg_count:.1f}
        Peak Count: {max_count}
        
        Avg Compliance: {np.mean(compliance_scores):.1f}%
        
        Flow Rate: {flow_rate:.2f}/frame
        Trend: {'Decreasing' if flow_rate < -0.3 else ('Stable' if abs(flow_rate) < 0.3 else 'Increasing')}
        """
        ax6.text(0.1, 0.5, summary_text, fontsize=10, family='monospace',
                verticalalignment='center', bbox=dict(boxstyle='round', 
                facecolor='wheat', alpha=0.5))
        
        fig.suptitle('COMPREHENSIVE VIDEO ANALYTICS DASHBOARD', 
                    fontsize=14, fontweight='bold', y=0.98)
        fig.tight_layout(rect=[0, 0, 1, 0.96])
        
        img = convert_figure_to_image(fig)
        plt.close(fig)
        
        return img
