# System Architecture

## Overview

Smart Queue Traffic Analyzer follows a clean, layered architecture with clear separation of concerns. The system is designed to be modular, testable, and maintainable.

## Architectural Layers

### 1. Presentation Layer (`ui/`)

Handles all user interface concerns using Gradio.

**Components:**
- `components.py`: Reusable UI component factory
- `event_handlers.py`: Event handling with dependency injection
- `interface.py`: Main interface assembly
- `styles.py`: CSS styling definitions

**Responsibilities:**
- Render user interface
- Handle user interactions
- Display results and visualizations
- Manage UI state

**Design Patterns:**
- Factory Pattern for component creation
- Dependency Injection for event handlers

### 2. Service Layer (`services/`)

Orchestrates business logic and coordinates between layers.

**Components:**
- `queue_analyzer.py`: Queue analysis and decision making
- `image_processor.py`: Image processing orchestration
- `video_processor.py`: Video processing orchestration

**Responsibilities:**
- Coordinate core components
- Implement business workflows
- Format results for presentation
- Handle errors and edge cases

**Design Patterns:**
- Service Layer Pattern
- Facade Pattern for complex operations

### 3. Core Business Logic (`core/`)

Contains domain-specific algorithms and processing.

**Components:**
- `people_detector.py`: HOG+SVM people detection
- `social_distancing.py`: Distance analysis
- `heatmap_generator.py`: Crowd density visualization
- `flow_analyzer.py`: Queue flow rate calculation

**Responsibilities:**
- People detection algorithms
- Social distancing calculations
- Heatmap generation
- Flow rate analysis

**Design Patterns:**
- Strategy Pattern for different detection methods
- Pure Functions for stateless operations

### 4. Utilities (`utils/`)

Shared utility functions and helpers.

**Components:**
- `validators.py`: Input validation
- `formatters.py`: Data formatting
- `image_utils.py`: Image manipulation
- `analytics_generator.py`: Chart generation

**Responsibilities:**
- Validation logic
- Data transformation
- Image annotation
- Analytics visualization

### 5. Configuration (`config/`)

Centralized configuration management.

**Components:**
- `settings.py`: Environment-based configuration
- `constants.py`: Application constants

**Responsibilities:**
- Environment variable management
- Default values
- Application constants
- Configuration validation

## Data Flow

### Image Processing Flow

```
User Upload → Validation → Detection → Analysis → Annotation → Display
                ↓              ↓          ↓           ↓
            validators    detector   analyzers   formatters
```

### Video Processing Flow

```
User Upload → Validation → Frame Sampling → Detection → Analysis → Aggregation → Display
                ↓              ↓               ↓          ↓            ↓
            validators    video_proc      detector   analyzers   formatters
```

## Component Interactions

### Dependency Graph

```
ui/interface.py
    ↓
services/image_processor.py, services/video_processor.py
    ↓
core/people_detector.py, core/social_distancing.py, core/heatmap_generator.py
    ↓
config/settings.py, config/constants.py
```

### Initialization Flow

```
main.py
    ↓
1. Load Configuration (AppConfig)
    ↓
2. Initialize Core Components
   - PeopleDetector
   - SocialDistancingAnalyzer
   - HeatmapGenerator
   - FlowAnalyzer
    ↓
3. Initialize Services
   - QueueAnalyzerService
   - ImageProcessorService
   - VideoProcessorService
    ↓
4. Create UI Interface
   - UIComponents
   - EventHandlers
   - GradioInterface
    ↓
5. Launch Application
```

## Design Principles

### 1. Separation of Concerns
Each module has a single, well-defined responsibility.

### 2. Dependency Injection
Dependencies are passed explicitly, not created internally.

```python
# Good
def __init__(self, detector: PeopleDetector):
    self.detector = detector

# Avoid
def __init__(self):
    self.detector = PeopleDetector()
```

### 3. Configuration Management
All configurable values are centralized in `config/`.

### 4. Pure Functions
Business logic functions are stateless where possible.

```python
def calculate_wait_time(queue_size: int, service_time: int) -> float:
    return queue_size * service_time
```

### 5. Type Hints
All functions use type hints for clarity and IDE support.

```python
def detect(self, image: np.ndarray) -> Tuple[List[List[int]], int, List[Tuple[int, int]]]:
    pass
```

## Scalability Considerations

### Horizontal Scaling
- Stateless design allows multiple instances
- No shared state between requests
- Session management handled by Gradio

### Performance Optimization
- Image scaling for faster detection
- Frame sampling for video processing
- Lazy loading of heavy components

### Memory Management
- Efficient numpy operations
- Proper resource cleanup
- Matplotlib figure closure

## Error Handling

### Strategy
1. Validate inputs early
2. Graceful degradation
3. User-friendly error messages
4. Logging for debugging

### Error Flow
```
Input → Validation → Processing → Error Handling → User Feedback
         ↓             ↓              ↓
      validators   try/except    error messages
```

## Testing Strategy

### Unit Tests
- Core algorithms (detection, analysis)
- Utility functions
- Validators and formatters

### Integration Tests
- Service layer workflows
- End-to-end processing

### UI Tests
- Component rendering
- Event handling
- User interactions

## Security Considerations

### Input Validation
- File type validation
- File size limits
- Path sanitization

### Configuration
- Environment variables for secrets
- No hardcoded credentials
- Secure defaults

## Future Enhancements

### Planned Features
1. Database integration for analytics
2. User authentication
3. Real-time video streaming
4. Multi-camera support
5. API endpoints for integration

### Architecture Evolution
1. Microservices for heavy processing
2. Message queue for async tasks
3. Caching layer for performance
4. Monitoring and observability

## Module Responsibilities Matrix

| Module | Detection | Analysis | UI | Config | Utils |
|--------|-----------|----------|-----|--------|-------|
| core/ | ✓ | ✓ | | | |
| services/ | | ✓ | | | |
| ui/ | | | ✓ | | |
| config/ | | | | ✓ | |
| utils/ | | | | | ✓ |

## Technology Decisions

### Why HOG+SVM?
- CPU-optimized
- No GPU required
- Good accuracy for queue scenarios
- Fast inference

### Why Gradio?
- Rapid UI development
- Built-in deployment support
- Excellent for ML applications
- Active community

### Why Layered Architecture?
- Clear separation of concerns
- Easy to test
- Maintainable
- Scalable

## Conclusion

This architecture provides a solid foundation for a maintainable, scalable queue analysis system. The modular design allows for easy extension and modification while maintaining code quality and testability.
