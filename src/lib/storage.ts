export const PLAYBACK_RATES = [0.75, 0.9, 1.0, 1.1, 1.25] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export const FONT_SIZES = ['small', 'medium', 'large'] as const;
export type FontSize = (typeof FONT_SIZES)[number];
export const DEFAULT_FONT_SIZE: FontSize = 'medium';

const PLAYBACK_RATE_KEY = 'ty-daily-japanese:playback-rate';
export const FONT_SIZE_STORAGE_KEY = 'ty-daily-japanese:font-size';

export function isPlaybackRate(value: number): value is PlaybackRate {
  return (PLAYBACK_RATES as readonly number[]).includes(value);
}

export function isFontSize(value: unknown): value is FontSize {
  return typeof value === 'string' && (FONT_SIZES as readonly string[]).includes(value);
}

export function parseFontSize(raw: string | null | undefined): FontSize {
  return isFontSize(raw) ? raw : DEFAULT_FONT_SIZE;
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

export function getStoredFontSize(
  storage?: Pick<Storage, 'getItem'> | null,
): FontSize {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return DEFAULT_FONT_SIZE;
    return parseFontSize(target.getItem(FONT_SIZE_STORAGE_KEY));
  } catch {
    return DEFAULT_FONT_SIZE;
  }
}

export function setStoredFontSize(
  size: FontSize,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    target?.setItem(FONT_SIZE_STORAGE_KEY, size);
  } catch {
    // Ignore storage errors (e.g. Safari private mode quota).
  }
}

export function applyFontSize(
  size: FontSize,
  root?: Pick<HTMLElement, 'dataset'> | null,
): void {
  const target =
    root !== undefined
      ? root
      : typeof document !== 'undefined'
        ? document.documentElement
        : null;
  if (!target) return;
  target.dataset.fontSize = size;
}
