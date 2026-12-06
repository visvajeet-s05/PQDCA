export const QUEUE_TYPES = [
  'College Office',
  'Hospital',
  'Railway Counter',
  'Supermarket',
] as const;

export type QueueType = (typeof QUEUE_TYPES)[number];

export const SERVICE_TIMES: Record<string, number> = {
  'College Office': 2,
  Hospital: 5,
  'Railway Counter': 3,
  Supermarket: 1,
};

export const PEAK_HOURS: Record<string, Array<[number, number]>> = {
  'College Office': [
    [9, 11],
    [14, 16],
  ],
  Hospital: [
    [10, 12],
    [15, 17],
  ],
  'Railway Counter': [
    [7, 9],
    [17, 19],
  ],
  Supermarket: [[18, 20]],
};

export const ERROR_MESSAGES = {
  NO_FILE: 'Please upload an image or video file.',
  INVALID_FORMAT: 'Unsupported file format.',
  READ_ERROR: 'Could not read image.',
  VIDEO_READ_ERROR: 'Could not read video.',
  NO_FRAMES: 'No frames could be processed.',
  PROCESSING_ERROR: 'Error during processing',
} as const;

export const SUCCESS_MESSAGES = {
  ALL_CLEAR: 'ALL CLEAR: Good conditions for visit',
  NOW_GOOD_TIME: 'Now is a good time!',
} as const;

export const DECISION_THRESHOLDS = {
  GO_NOW: 10,
  MODERATE: 20,
} as const;

export const SOCIAL_DISTANCING_CONFIG = {
  COMPLIANCE_THRESHOLD: 70.0,
  MIN_COMPLIANCE_GOOD: 70.0,
} as const;

export const UI_CONFIG = {
  IMAGE_HEIGHT: 400,
  THEME: 'soft',
  BUTTON_SIZE: 'lg',
  BUTTON_VARIANT: 'primary',
} as const;

export const SUPPORTED_IMAGE_FORMATS = ['.jpg', '.jpeg', '.png', '.bmp', '.webp'];
export const SUPPORTED_VIDEO_FORMATS = ['.mp4', '.avi', '.mov', '.mkv', '.webm'];

export const ALERT_THRESHOLDS = {
  HIGH_CROWD: 15,
  MODERATE_CROWD: 10,
  LONG_WAIT: 30,
  HOSPITAL_CROWD: 8,
  SUPERMARKET_CROWD: 12,
} as const;

export const QUEUE_SPECIFIC_RECOMMENDATIONS: Record<string, string> = {
  'College Office': 'Best: Early morning (8-9 AM) or late afternoon (4-5 PM)',
  Hospital: 'Best: Early morning (8-9 AM) to avoid crowds',
  'Railway Counter': 'Best: Mid-day (11 AM - 2 PM) for shorter queues',
  Supermarket: 'Best: Weekday mornings (9-11 AM)',
};

export const DECISION_COLORS = {
  GO_NOW: '#00FF00',
  MODERATE: '#FFFF00',
  COME_LATER: '#FF0000',
} as const;

export const ANALYTICS_COLORS = {
  PRIMARY: '#2196F3',
  WARNING: '#FF9800',
  SUCCESS: '#4CAF50',
  DANGER: '#F44336',
  PURPLE: '#9C27B0',
} as const;
