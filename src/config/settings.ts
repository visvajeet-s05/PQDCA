export interface RuntimeConfig {
  APP_TITLE: string;
  APP_DESCRIPTION: string;
  YOLO_INPUT_SIZE: number;
  YOLO_CONFIDENCE: number;
  YOLO_NMS_THRESHOLD: number;
  DETECTION_SCALE_THRESHOLD: number;
  DETECTION_WIN_STRIDE: number;
  DETECTION_PADDING: number;
  DETECTION_SCALE_FACTOR: number;
  MIN_DISTANCE_THRESHOLD: number;
  HEATMAP_GAUSSIAN_SIGMA: number;
  VIDEO_SAMPLE_INTERVAL: number;
  ENABLE_ANALYTICS_DEFAULT: boolean;
}

export const DEFAULT_CONFIG: RuntimeConfig = {
  APP_TITLE: 'Smart Public Queue Traffic Analyzer',
  APP_DESCRIPTION: 'AI-Powered Decision Assistant with Advanced Analytics',
  YOLO_INPUT_SIZE: 416,
  YOLO_CONFIDENCE: 0.3,
  YOLO_NMS_THRESHOLD: 0.4,
  DETECTION_SCALE_THRESHOLD: 1600,
  DETECTION_WIN_STRIDE: 8,
  DETECTION_PADDING: 4,
  DETECTION_SCALE_FACTOR: 1.05,
  MIN_DISTANCE_THRESHOLD: 100,
  HEATMAP_GAUSSIAN_SIGMA: 50,
  VIDEO_SAMPLE_INTERVAL: 10,
  ENABLE_ANALYTICS_DEFAULT: true,
};

let activeConfig: RuntimeConfig = { ...DEFAULT_CONFIG };

export function getAppConfig(): RuntimeConfig {
  return activeConfig;
}

export function updateAppConfig(partial: Partial<RuntimeConfig>): RuntimeConfig {
  activeConfig = { ...activeConfig, ...partial };
  return activeConfig;
}

export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      const serverConfig = (await res.json()) as Partial<RuntimeConfig>;
      activeConfig = { ...DEFAULT_CONFIG, ...serverConfig };
    }
  } catch {
    // Fall back to default configuration if server config endpoint is unavailable
  }
  return activeConfig;
}
