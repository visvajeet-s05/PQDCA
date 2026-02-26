# Deployment Guide

## Overview

This guide covers deployment of Smart Queue Traffic Analyzer to various platforms.

## Table of Contents

1. [Local Development](#local-development)
2. [Hugging Face Spaces](#hugging-face-spaces)
3. [Docker Deployment](#docker-deployment)
4. [Cloud Platforms](#cloud-platforms)
5. [Troubleshooting](#troubleshooting)

---

## Local Development

### Prerequisites

- Python 3.8 or higher
- pip package manager
- 2GB RAM minimum
- CPU with SSE2 support

### Setup

```bash
# Clone repository
git clone <repository-url>
cd Smart-Traffic-Optimized

# Create virtual environment (recommended)
python -m venv venv

# Activate virtual environment
# Windows
venv\Scripts\activate
# Linux/Mac
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Run application
python app.py
```

### Configuration

1. Copy environment template:
```bash
cp .env.example .env
```

2. Edit `.env` with your settings:
```env
SERVER_PORT=7860
SERVER_NAME=0.0.0.0
SHARE_INTERFACE=false
```

3. Launch:
```bash
python app.py
```

Access at: `http://localhost:7860`

---

## Hugging Face Spaces

### Automatic Deployment

1. **Create Space**
   - Go to https://huggingface.co/spaces
   - Click "Create new Space"
   - Choose "Gradio" as SDK
   - Select SDK version: 6.5.1 or latest

2. **Upload Files**
   ```
   Required files:
   - app.py (entry point)
   - main.py
   - requirements.txt
   - All package directories (config/, core/, services/, ui/, utils/)
   - data/ (optional sample data)
   ```

3. **Configuration**
   
   Create/update `README.md` header:
   ```yaml
   ---
   title: Smart Queue Analyzer
   emoji: 🚦
   colorFrom: blue
   colorTo: green
   sdk: gradio
   sdk_version: 6.5.1
   app_file: app.py
   pinned: false
   ---
   ```

4. **Deploy**
   - Push to Space repository
   - Automatic build and deployment
   - Monitor logs for errors

### Hugging Face Specific Notes

**Entry Point**: Must be `app.py`

**Gradio Version**: Compatible with 6.x
```txt
# requirements.txt
gradio>=4.0.0,<5.0.0
```

**Resource Limits**:
- Free tier: 2 CPU cores, 16GB RAM
- CPU-optimized detection works well
- Video processing may be slower

**Environment Variables**:
Set in Space settings:
```
DETECTION_SCALE_THRESHOLD=800
VIDEO_SAMPLE_INTERVAL=15
```

---

## Docker Deployment

### Dockerfile

Create `Dockerfile`:

```dockerfile
FROM python:3.10-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender-dev \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application
COPY . .

# Expose port
EXPOSE 7860

# Run application
CMD ["python", "app.py"]
```

### Build and Run

```bash
# Build image
docker build -t smart-queue-analyzer .

# Run container
docker run -p 7860:7860 smart-queue-analyzer

# Run with environment variables
docker run -p 7860:7860 \
  -e SERVER_PORT=7860 \
  -e DETECTION_SCALE_THRESHOLD=800 \
  smart-queue-analyzer
```

### Docker Compose

Create `docker-compose.yml`:

```yaml
version: '3.8'

services:
  app:
    build: .
    ports:
      - "7860:7860"
    environment:
      - SERVER_PORT=7860
      - SERVER_NAME=0.0.0.0
    volumes:
      - ./data:/app/data
    restart: unless-stopped
```

Run:
```bash
docker-compose up -d
```

---

## Cloud Platforms

### AWS EC2

1. **Launch Instance**
   - Ubuntu 22.04 LTS
   - t3.medium or larger
   - Open port 7860

2. **Setup**
   ```bash
   # Update system
   sudo apt update && sudo apt upgrade -y
   
   # Install Python
   sudo apt install python3.10 python3-pip -y
   
   # Clone and setup
   git clone <repo-url>
   cd Smart-Traffic-Optimized
   pip3 install -r requirements.txt
   
   # Run with nohup
   nohup python3 app.py > app.log 2>&1 &
   ```

3. **Access**
   ```
   http://<ec2-public-ip>:7860
   ```

### Google Cloud Run

1. **Prepare**
   - Add Dockerfile
   - Configure port 8080

2. **Deploy**
   ```bash
   gcloud run deploy smart-queue-analyzer \
     --source . \
     --platform managed \
     --region us-central1 \
     --allow-unauthenticated
   ```

### Azure Container Instances

```bash
az container create \
  --resource-group myResourceGroup \
  --name smart-queue-analyzer \
  --image <your-registry>/smart-queue-analyzer \
  --dns-name-label smart-queue \
  --ports 7860
```

---

## Production Considerations

### Performance Optimization

1. **Image Scaling**
   ```env
   DETECTION_SCALE_THRESHOLD=600  # Lower for faster processing
   ```

2. **Video Sampling**
   ```env
   VIDEO_SAMPLE_INTERVAL=15  # Higher for faster video processing
   ```

3. **Concurrent Users**
   ```env
   MAX_CONCURRENT_USERS=10
   ```

### Monitoring

1. **Logging**
   ```python
   # Add to main.py
   import logging
   logging.basicConfig(level=logging.INFO)
   ```

2. **Health Checks**
   - Monitor `/` endpoint
   - Check response time
   - Monitor memory usage

3. **Metrics**
   - Request count
   - Processing time
   - Error rate

### Security

1. **Environment Variables**
   - Never commit `.env`
   - Use secrets management
   - Rotate credentials

2. **File Upload**
   - Validate file types
   - Limit file sizes
   - Scan for malware

3. **Network**
   - Use HTTPS
   - Configure CORS
   - Rate limiting

### Backup and Recovery

1. **Code Backup**
   - Git repository
   - Tagged releases
   - Backup branch

2. **Data Backup**
   - Regular backups
   - Offsite storage
   - Restore testing

---

## Troubleshooting

### Common Issues

#### Port Already in Use
```bash
# Find process using port
lsof -i :7860  # Linux/Mac
netstat -ano | findstr :7860  # Windows

# Kill process or change port
export SERVER_PORT=7861
python app.py
```

#### Module Not Found
```bash
# Verify all __init__.py files exist
find . -type d -name "config" -o -name "core" -o -name "services" | xargs -I {} ls {}/__init__.py

# Reinstall dependencies
pip install -r requirements.txt --force-reinstall
```

#### Out of Memory
```bash
# Reduce image scale threshold
export DETECTION_SCALE_THRESHOLD=400

# Increase video sample interval
export VIDEO_SAMPLE_INTERVAL=20
```

#### Slow Detection
```bash
# Optimize detection parameters
export DETECTION_SCALE_THRESHOLD=600
export DETECTION_WIN_STRIDE=16
```

### Debug Mode

```bash
# Enable debug logging
export LOG_LEVEL=DEBUG
python app.py
```

### Performance Profiling

```python
# Add to main.py
import cProfile
import pstats

profiler = cProfile.Profile()
profiler.enable()
# ... run application ...
profiler.disable()
stats = pstats.Stats(profiler)
stats.sort_stats('cumulative')
stats.print_stats(20)
```

---

## Platform-Specific Tips

### Hugging Face Spaces
- Use CPU-optimized settings
- Monitor build logs
- Test with sample data
- Enable analytics

### Docker
- Multi-stage builds for smaller images
- Use .dockerignore
- Health checks in compose
- Volume mounts for data

### Cloud Platforms
- Auto-scaling for traffic
- Load balancing
- CDN for static assets
- Monitoring and alerts

---

## Checklist

Before deploying to production:

- [ ] All tests passing
- [ ] Environment variables configured
- [ ] Secrets secured
- [ ] Logging enabled
- [ ] Monitoring setup
- [ ] Backup strategy in place
- [ ] Documentation updated
- [ ] Performance tested
- [ ] Security reviewed
- [ ] Rollback plan ready

---

## Support

For deployment issues:
1. Check logs
2. Review configuration
3. Consult documentation
4. Open GitHub issue
5. Contact support team

---

**Last Updated**: 2024
**Version**: 1.0.0
