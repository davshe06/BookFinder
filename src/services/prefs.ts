import * as SecureStore from 'expo-secure-store';

const THRESHOLD_KEY = 'shelfmatch_match_threshold';

export const DEFAULT_MATCH_THRESHOLD = 0.75;
export const MIN_MATCH_THRESHOLD = 0.5;
export const MAX_MATCH_THRESHOLD = 0.95;

export async function getMatchThreshold(): Promise<number> {
  try {
    const raw = await SecureStore.getItemAsync(THRESHOLD_KEY);
    const value = raw ? parseFloat(raw) : NaN;
    if (Number.isFinite(value)) {
      return Math.min(MAX_MATCH_THRESHOLD, Math.max(MIN_MATCH_THRESHOLD, value));
    }
  } catch {
    // fall through to default
  }
  return DEFAULT_MATCH_THRESHOLD;
}

export async function setMatchThreshold(value: number): Promise<void> {
  await SecureStore.setItemAsync(THRESHOLD_KEY, String(value));
}
