import type {
  ContentIndex,
  DayContent,
  ParagraphMeta,
  RubyToken,
  Sentence,
} from '../types/content';

const API_RUNTIME_CACHE = 'daily-japanese-api-v1';

export function freshApiUrl(path: string, stamp: number): string {
  const join = path.includes('?') ? '&' : '?';
  return `${path}${join}refresh=${stamp}`;
}

async function rememberFreshResponse(pathname: string, payload: unknown): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter((name) => name.includes('daily-japanese-api'))
        .map(async (name) => {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          await Promise.all(
            keys.map(async (request) => {
              const url = new URL(request.url);
              if (url.pathname === pathname) {
                await cache.delete(request);
              }
            }),
          );
        }),
    );

    const cache = await caches.open(API_RUNTIME_CACHE);
    await cache.put(
      pathname,
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      }),
    );
  } catch {
    // The screen already has the network payload if Cache Storage is unavailable.
  }
}

async function fetchJson<T>(pathname: string, fresh: boolean): Promise<T> {
  const url = fresh ? freshApiUrl(pathname, Date.now()) : pathname;
  const res = await fetch(url, { cache: fresh ? 'reload' : 'no-cache' });
  if (!res.ok) {
    return Promise.reject(res);
  }
  const data = (await res.json()) as T;
  if (fresh) {
    await rememberFreshResponse(pathname, data);
  }
  return data;
}

export async function fetchContentIndex(options?: { fresh?: boolean }): Promise<ContentIndex> {
  try {
    return await fetchJson<ContentIndex>('/api/index', options?.fresh === true);
  } catch (err) {
    const status = err instanceof Response ? err.status : null;
    throw new Error(
      status ? `Could not load reading index (${status})` : 'Could not load reading index.',
    );
  }
}

export async function fetchDayContent(
  date: string,
  options?: { fresh?: boolean },
): Promise<DayContent> {
  const pathname = `/api/day/${encodeURIComponent(date)}`;
  try {
    return await fetchJson<DayContent>(pathname, options?.fresh === true);
  } catch (err) {
    const status = err instanceof Response ? err.status : null;
    throw new Error(
      status
        ? `Could not load reading for ${date} (${status})`
        : `Could not load reading for ${date}.`,
    );
  }
}

export function resolveArticleAudioUrl(
  dayDate: string,
  audio?: string | null,
): string | null {
  if (!audio || !audio.trim()) return null;
  const trimmed = audio.trim();

  // Never allow direct browser requests to Google Drive or arbitrary external URLs.
  if (/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  if (trimmed.startsWith('/api/audio/')) {
    return trimmed;
  }

  const filename = trimmed.split('/').filter(Boolean).pop();
  if (!filename) return null;

  return `/api/audio/${encodeURIComponent(dayDate)}/${encodeURIComponent(filename)}`;
}

export function resolveArticleImageUrl(
  dayDate: string,
  image?: string | null,
): string | null {
  if (!image || !image.trim()) return null;
  const trimmed = image.trim();

  // Never allow direct browser requests to Google Drive or arbitrary external URLs.
  if (/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  if (trimmed.startsWith('/api/image/')) {
    return trimmed;
  }

  const filename = trimmed.split('/').filter(Boolean).pop();
  if (!filename) return null;

  return `/api/image/${encodeURIComponent(dayDate)}/${encodeURIComponent(filename)}`;
}

export function hasMatchingRubyTokens(
  sentence: Sentence,
): sentence is Sentence & { ruby: RubyToken[] } {
  if (!Array.isArray(sentence.ruby) || sentence.ruby.length === 0) {
    return false;
  }
  let combined = '';
  for (const token of sentence.ruby) {
    if (!token || typeof token.t !== 'string') {
      return false;
    }
    combined += token.t;
  }
  return combined === sentence.text;
}

export function isTimedSentence(
  sentence: Sentence,
): sentence is Sentence & { start: number; end: number } {
  return (
    typeof sentence.start === 'number' &&
    Number.isFinite(sentence.start) &&
    typeof sentence.end === 'number' &&
    Number.isFinite(sentence.end) &&
    sentence.end > sentence.start
  );
}

export function hasSentenceTimings(sentences: Sentence[]): boolean {
  return sentences.some(isTimedSentence);
}

export function findActiveSentenceIndex(
  sentences: Sentence[],
  currentTime: number,
): number {
  if (!Number.isFinite(currentTime) || currentTime < 0) return -1;
  if (!hasSentenceTimings(sentences)) return -1;

  for (let i = 0; i < sentences.length; i += 1) {
    const s = sentences[i];
    if (!isTimedSentence(s)) continue;
    if (currentTime >= s.start && currentTime < s.end) {
      return i;
    }
  }

  // If audio reached the very end of the last timed sentence, keep it highlighted briefly
  for (let i = sentences.length - 1; i >= 0; i -= 1) {
    const s = sentences[i];
    if (isTimedSentence(s) && currentTime >= s.start && currentTime <= s.end + 0.15) {
      return i;
    }
  }

  return -1;
}

export interface IndexedSentence {
  index: number;
  sentence: Sentence;
}

export interface ParagraphGroup {
  key: number | undefined;
  sentences: IndexedSentence[];
  translation: string | null;
}

export function groupSentencesIntoParagraphs(
  sentences: Sentence[],
  paragraphs?: ParagraphMeta[],
): ParagraphGroup[] {
  const rawGroups: Array<{ key: number | undefined; sentences: IndexedSentence[] }> = [];
  let currentKey: number | undefined;
  let currentGroup: IndexedSentence[] = [];

  sentences.forEach((sentence, index) => {
    const key = typeof sentence.paragraph === 'number' ? sentence.paragraph : undefined;
    if (currentGroup.length === 0) {
      currentKey = key;
      currentGroup.push({ index, sentence });
      return;
    }

    if (key !== undefined && key !== currentKey) {
      rawGroups.push({ key: currentKey, sentences: currentGroup });
      currentKey = key;
      currentGroup = [{ index, sentence }];
      return;
    }

    currentGroup.push({ index, sentence });
  });

  if (currentGroup.length > 0) {
    rawGroups.push({ key: currentKey, sentences: currentGroup });
  }

  const numericKeys = rawGroups
    .map((group) => group.key)
    .filter((key): key is number => typeof key === 'number');
  const minNumericKey = numericKeys.length > 0 ? Math.min(...numericKeys) : undefined;

  return rawGroups.map((group, groupIndex) => {
    let meta: ParagraphMeta | undefined;

    if (paragraphs && paragraphs.length > 0) {
      if (group.key !== undefined) {
        meta = paragraphs.find(
          (p) => typeof p.index === 'number' && p.index === group.key,
        );
      }

      if (!meta && group.key !== undefined && minNumericKey !== undefined) {
        if (minNumericKey === 0) {
          meta = paragraphs[group.key];
        } else if (minNumericKey === 1) {
          meta = paragraphs[group.key - 1];
        }
      }

      if (!meta) {
        meta = paragraphs[groupIndex];
      }
    }

    const translation =
      typeof meta?.translation === 'string' && meta.translation.trim().length > 0
        ? meta.translation.trim()
        : null;

    return {
      key: group.key,
      sentences: group.sentences,
      translation,
    };
  });
}

export function formatDayDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10) - 1;
  const day = Number.parseInt(match[3], 10);
  const utcDate = new Date(Date.UTC(year, month, day));

  return new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
  }).format(utcDate);
}

export function formatShortDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return dateStr;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10) - 1;
  const day = Number.parseInt(match[3], 10);
  const utcDate = new Date(Date.UTC(year, month, day));

  return new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate);
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
