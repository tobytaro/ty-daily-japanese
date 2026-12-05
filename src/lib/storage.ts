export const PLAYBACK_RATES = [0.75, 0.9, 1.0, 1.1, 1.25] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

const PLAYBACK_RATE_KEY = 'ty-daily-japanese:playback-rate';

export function isPlaybackRate(value: number): value is PlaybackRate {
  return (PLAYBACK_RATES as readonly number[]).includes(value);
}

export function getStoredPlaybackRate(): PlaybackRate {
  try {
    const raw = window.localStorage.getItem(PLAYBACK_RATE_KEY);
    if (!raw) return 1.0;
    const parsed = Number.parseFloat(raw);
    return isPlaybackRate(parsed) ? parsed : 1.0;
  } catch {
    return 1.0;
  }
}

export function setStoredPlaybackRate(rate: PlaybackRate): void {
  try {
    window.localStorage.setItem(PLAYBACK_RATE_KEY, String(rate));
  } catch {
    // Ignore storage errors (e.g. Safari private mode quota).
  }
}
