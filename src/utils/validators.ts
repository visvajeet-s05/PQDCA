import {
  SUPPORTED_IMAGE_FORMATS,
  SUPPORTED_VIDEO_FORMATS,
  QUEUE_TYPES,
} from '../config/constants';

export interface FileValidationResult {
  isValid: boolean;
  fileType: 'image' | 'video' | null;
  errorMessage: string | null;
}

export function validateFile(file: File | null): FileValidationResult {
  if (!file) {
    return { isValid: false, fileType: null, errorMessage: 'No file uploaded' };
  }

  const dotIdx = file.name.lastIndexOf('.');
  const fileExt = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';

  if (SUPPORTED_IMAGE_FORMATS.includes(fileExt)) {
    return { isValid: true, fileType: 'image', errorMessage: null };
  }
  if (SUPPORTED_VIDEO_FORMATS.includes(fileExt)) {
    return { isValid: true, fileType: 'video', errorMessage: null };
  }

  return {
    isValid: false,
    fileType: null,
    errorMessage: `Unsupported file format: ${fileExt || 'unknown'}`,
  };
}

export function validateQueueType(queueType: string): boolean {
  return (QUEUE_TYPES as readonly string[]).includes(queueType);
}
