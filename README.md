---
title: Smart PQTADA
emoji: 🏃
colorFrom: green
colorTo: blue
sdk: gradio
sdk_version: 6.6.0
app_file: app.py
pinned: false
short_description: Smart Public Queue Traffic Analyzer and Decision Assistant
---


<!-- ---
title: Smart Queue Traffic Analyzer
emoji: 🚦
colorFrom: blue
colorTo: green
sdk: gradio
sdk_version: 4.44.0
python_version: 3.11
app_file: app.py
pinned: false
--- -->


# Smart Public Queue Traffic Analyzer

> AI-Powered Decision Assistant with Advanced Analytics for Queue Management

[![Gradio](https://img.shields.io/badge/Gradio-4.0+-orange)](https://gradio.app/)
[![Python](https://img.shields.io/badge/Python-3.8+-blue)](https://www.python.org/)
[![OpenCV](https://img.shields.io/badge/OpenCV-4.8+-green)](https://opencv.org/)
[![License](https://img.shields.io/badge/License-MIT-yellow)](LICENSE)

## Overview

Smart Queue Traffic Analyzer is an enterprise-level computer vision application that analyzes crowd density in public queues and provides intelligent recommendations. Built with a modular, scalable architecture, it combines HOG+SVM people detection with advanced analytics to deliver actionable insights.

## Key Features

### Core Capabilities
- **Real-time People Detection**: HOG+SVM based detection optimized for CPU
- **Social Distancing Analysis**: Automated compliance monitoring
- **Crowd Density Heatmaps**: Visual representation of crowd concentration
- **Queue Flow Analysis**: Track queue dynamics over time (video)
- **Smart Decision System**: AI-powered visit recommendations
- **Peak Time Predictions**: Intelligent scheduling suggestions
- **Multi-metric Alerts**: Comprehensive alert system

### Supported Queue Types
- College Office
- Hospital
- Railway Counter
- Supermarket

## Quick Start

### Prerequisites
- Python 3.8 or higher
- pip package manager

### Installation

```bash
# Clone the repository
git clone <repository-url>
cd Smart-Traffic-Optimized

# Install dependencies
pip install -r requirements.txt

# Run the application
python app.py
```

The application will launch at `http://localhost:7860`

### Using Docker (Optional)

```bash
# Build the image
docker build -t smart-queue-analyzer .

# Run the container
docker run -p 7860:7860 smart-queue-analyzer
```

## Project Structure

```
Smart-Traffic-Optimized/
├── app.py                    # Entry point (minimal)
├── main.py                   # Main application logic
├── requirements.txt          # Dependencies
├── .env.example             # Environment template
├── .gitignore               # Git ignore rules
│
├── config/                   # Configuration management
│   ├── __init__.py
│   ├── settings.py          # Environment-based config
│   └── constants.py         # Application constants
│
├── core/                     # Core business logic
│   ├── __init__.py
│   ├── people_detector.py   # HOG+SVM detection
│   ├── social_distancing.py # Distance analysis
│   ├── heatmap_generator.py # Heatmap creation
│   └── flow_analyzer.py     # Flow rate analysis
│
├── services/                 # Business services layer
│   ├── __init__.py
│   ├── queue_analyzer.py    # Queue analysis service
│   ├── image_processor.py   # Image processing
│   └── video_processor.py   # Video processing
│
├── ui/                       # User interface
│   ├── __init__.py
│   ├── components.py        # UI component factory
│   ├── event_handlers.py    # Event handling
│   ├── interface.py         # Interface assembly
│   └── styles.py            # CSS styling
│
├── utils/                    # Utility functions
│   ├── __init__.py
│   ├── validators.py        # Input validation
│   ├── formatters.py        # Data formatting
│   ├── image_utils.py       # Image manipulation
│   └── analytics_generator.py # Chart generation
│
├── docs/                     # Documentation
│   ├── ARCHITECTURE.md      # System architecture
│   ├── DEPLOYMENT.md        # Deployment guide
│   └── API.md               # API reference
│
├── backup/                   # Original code backup
│   └── app_original_working.py
│
└── data/                     # Sample data
    └── *.mp4                # Sample videos
```

## Usage

### Basic Usage

1. **Upload File**: Select an image or video file
2. **Choose Queue Type**: Select the appropriate queue category
3. **Enable Analytics**: Toggle advanced analytics (optional)
4. **Analyze**: Click the analyze button
5. **Review Results**: View annotated output, metrics, and charts

### Supported Formats

**Images**: JPG, JPEG, PNG, BMP, WEBP  
**Videos**: MP4, AVI, MOV, MKV, WEBM

### Configuration

Copy `.env.example` to `.env` and customize:

```bash
cp .env.example .env
```

Key configuration options:
- `APP_TITLE`: Application title
- `DETECTION_SCALE_THRESHOLD`: Image scaling threshold
- `MIN_DISTANCE_THRESHOLD`: Social distancing threshold (pixels)
- `SERVER_PORT`: Server port (default: 7860)

## Technology Stack

- **Framework**: Gradio 4.x
- **Computer Vision**: OpenCV (HOG+SVM)
- **Analytics**: Matplotlib, NumPy
- **Image Processing**: Pillow
- **Architecture**: Layered, modular design

## Architecture

The application follows a clean, layered architecture:

```
Presentation Layer (ui/)
    ↓
Service Layer (services/)
    ↓
Core Business Logic (core/)
    ↓
Configuration (config/)
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detailed architecture documentation.

## Deployment

### Hugging Face Spaces

The application is optimized for Hugging Face Spaces deployment:

1. Ensure `app.py` is the entry point
2. Dependencies are compatible with Gradio 6.x
3. CPU-optimized for free tier

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for platform-specific guides.

### Local Development

```bash
# Install dependencies
pip install -r requirements.txt

# Run in development mode
python app.py
```

## API Reference

See [docs/API.md](docs/API.md) for complete API documentation.

## Contributing

Contributions are welcome! Please follow these guidelines:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## Testing

```bash
# Run tests (when implemented)
pytest tests/

# Run with coverage
pytest --cov=. tests/
```

## Performance

- **Detection Speed**: ~1-2 seconds per image (CPU)
- **Video Processing**: ~10 frames/second sampling
- **Memory Usage**: <500MB typical
- **Scalability**: Supports concurrent users

## Troubleshooting

### Common Issues

**Issue**: Module not found errors  
**Solution**: Ensure all `__init__.py` files exist in package directories

**Issue**: Slow detection  
**Solution**: Adjust `DETECTION_SCALE_THRESHOLD` in configuration

**Issue**: Port already in use  
**Solution**: Change `SERVER_PORT` in `.env` file

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for more troubleshooting tips.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Acknowledgments

- OpenCV community for HOG+SVM implementation
- Gradio team for the excellent UI framework
- Contributors and testers

## Contact

For questions, issues, or suggestions:
- Open an issue on GitHub
- Contact the development team

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for version history and changes.

---

**Built with for efficient queue management**
