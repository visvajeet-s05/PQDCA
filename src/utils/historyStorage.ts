import type { SessionHistoryEntry } from '../components/HistoryView';

export const HISTORY_STORAGE_KEY = 'smart_pqtada_session_history_v1';
export const MAX_HISTORY_ENTRIES = 200;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access errors in restricted iframe/privacy contexts.
  }
  return null;
}

function isValidMode(mode: unknown): mode is SessionHistoryEntry['mode'] {
  return (
    mode === 'Image' ||
    mode === 'Video' ||
    mode === 'Live Camera' ||
    mode === 'Workspace Stream'
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isValidHistoryEntry(raw: unknown): raw is SessionHistoryEntry {
  if (!raw || typeof raw !== 'object') return false;
  const e = raw as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    e.id.length > 0 &&
    typeof e.timestampIso === 'string' &&
    typeof e.sourceName === 'string' &&
    isValidMode(e.mode) &&
    typeof e.queueType === 'string' &&
    isFiniteNumber(e.rawVisible) &&
    isFiniteNumber(e.waitingCount) &&
    isFiniteNumber(e.calibratedCount) &&
    isFiniteNumber(e.intervalLow) &&
    isFiniteNumber(e.intervalHigh) &&
    isFiniteNumber(e.reliabilityScore) &&
    typeof e.visibilityCondition === 'string' &&
    isFiniteNumber(e.waitTimeMin) &&
    typeof e.policyTier === 'string' &&
    typeof e.decisionTitle === 'string' &&
    isFiniteNumber(e.recommendedCounters) &&
    typeof e.approved === 'boolean' &&
    isFiniteNumber(e.inferenceMs)
  );
}

export function loadHistoryFromStorage(
  storage: StorageLike | null = getDefaultStorage()
): SessionHistoryEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidHistoryEntry).slice(0, MAX_HISTORY_ENTRIES);
  } catch {
    return [];
  }
}

export function saveHistoryToStorage(
  entries: SessionHistoryEntry[],
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    const bounded = entries.slice(0, MAX_HISTORY_ENTRIES);
    if (bounded.length === 0) {
      storage.removeItem(HISTORY_STORAGE_KEY);
    } else {
      storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(bounded));
    }
    return true;
  } catch {
    return false;
  }
}

export function clearHistoryStorage(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}
