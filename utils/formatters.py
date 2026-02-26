"""
Data formatting utilities.
"""

from typing import List, Optional


def format_metrics(
    count: float,
    wait_time: float,
    decision_text: str,
    compliance: float,
    is_compliant: bool,
    violations: List,
    is_peak: bool,
    time_recommendations: List[str],
    alerts: List[str],
    is_video: bool = False,
    max_count: Optional[int] = None,
    min_count: Optional[int] = None,
    frames_analyzed: Optional[int] = None,
    flow_rate: Optional[float] = None,
    flow_desc: Optional[str] = None
) -> str:
    """
    Format metrics into markdown text.
    
    Args:
        count: People count (average for video)
        wait_time: Estimated wait time
        decision_text: Decision recommendation
        compliance: Social distancing compliance percentage
        is_compliant: Whether compliant
        violations: List of violations
        is_peak: Whether currently peak time
        time_recommendations: List of time recommendations
        alerts: List of alerts
        is_video: Whether processing video
        max_count: Maximum count (video only)
        min_count: Minimum count (video only)
        frames_analyzed: Number of frames (video only)
        flow_rate: Queue flow rate (video only)
        flow_desc: Flow description (video only)
        
    Returns:
        Formatted markdown string
    """
    if is_video:
        metrics = f"""
### Queue Analysis Results (Video)

**Average People Count:** {count:.1f}  
**Maximum Count:** {max_count}  
**Minimum Count:** {min_count}  
**Frames Analyzed:** {frames_analyzed}

**Estimated Waiting Time:** {wait_time:.0f} minutes

**Decision:** {decision_text}

---

### Queue Flow Analysis
**Flow Rate:** {flow_rate:.2f} people/frame  
**Status:** {flow_desc}

---

### Social Distancing (Video Avg)
**Average Compliance:** {compliance:.1f}%  
**Status:** {"Good" if compliance > 70 else "Needs Improvement"}

---

### Best Time to Visit
**Current Status:** {"Peak Hour" if is_peak else "Off-Peak"}  
**Recommendations:**  
{chr(10).join(f"- {rec}" for rec in time_recommendations)}

---

### Smart Alerts
{chr(10).join(f"- {alert}" for alert in alerts)}
"""
    else:
        metrics = f"""
### Queue Analysis Results

**People Count:** {int(count)}

**Estimated Waiting Time:** {wait_time:.0f} minutes

**Decision:** {decision_text}

---

### Social Distancing Analysis
**Compliance Score:** {compliance:.1f}%  
**Status:** {"Compliant" if is_compliant else "Violations Detected"}  
**Violations:** {len(violations)} pairs too close

---

### Best Time to Visit
**Current Status:** {"Peak Hour" if is_peak else "Off-Peak"}  
**Recommendations:**  
{chr(10).join(f"- {rec}" for rec in time_recommendations)}

---

### Smart Alerts
{chr(10).join(f"- {alert}" for alert in alerts)}
"""
    
    return metrics


def format_alerts(alerts: List[str]) -> str:
    """Format alerts list into markdown."""
    return "\n".join(f"- {alert}" for alert in alerts)


def format_time_recommendations(recommendations: List[str]) -> str:
    """Format time recommendations into markdown."""
    return "\n".join(f"- {rec}" for rec in recommendations)
