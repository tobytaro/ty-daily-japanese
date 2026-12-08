import type { DayContent, DayIndexEntry } from '../types/content';
import type { AppRoute } from './router';

export const PULL_THRESHOLD = 64;
const PULL_MAX = 112;
const PULL_SLOP = 10;

const EDITION_TITLE_SUFFIX = ' — T.Y.’s Daily Japanese';

export function pullGesture(input: { dy: number; dx: number }): {
  phase: 'idle' | 'pulling' | 'ready';
  distance: number;
} {
  const { dy, dx } = input;
  if (dy <= PULL_SLOP || Math.abs(dx) > dy) {
    return { phase: 'idle', distance: 0 };
  }

  const distance = Math.min(PULL_MAX, Math.round((dy - PULL_SLOP) * 0.5));
  return {
    phase: distance >= PULL_THRESHOLD ? 'ready' : 'pulling',
    distance,
  };
}

export function targetDateFor(route: AppRoute, days: DayIndexEntry[]): string | null {
  if (route.kind === 'day') return route.date;
  if (route.kind === 'today') return days[0]?.date ?? null;
  return null;
}

export interface RefreshPlan {
  /** Set only when the day list should change. */
  days?: DayIndexEntry[];
  /**
   * Set to a day object to show that edition.
   * `null` clears the edition. Omit to leave the current edition on screen.
   */
  day?: DayContent | null;
  /** Skip the automatic day fetch for this date after the list updates. */
  loadedDate: string | null;
  refreshError: string | null;
  title: string | null;
  clearIndexError: boolean;
  /** Set when the empty-edition message should replace the reader. Omit to leave it. */
  dayError?: string | null;
}

type IndexResult =
  | { ok: true; days: DayIndexEntry[] }
  | { ok: false; error: string };

type DayResult =
  | { ok: true; day: DayContent }
  | { ok: false; error: string }
  | null;

function sameEdition(previous: DayContent | null, next: DayContent): boolean {
  if (!previous) return false;
  return JSON.stringify(previous) === JSON.stringify(next);
}

export function planRefreshUpdate(input: {
  route: AppRoute;
  previousDays: DayIndexEntry[];
  previousDay: DayContent | null;
  indexResult: IndexResult;
  dayResult: DayResult;
}): RefreshPlan {
  const { route, previousDays, previousDay, indexResult, dayResult } = input;

  if (!indexResult.ok) {
    return {
      loadedDate: null,
      refreshError: indexResult.error,
      title: null,
      clearIndexError: false,
    };
  }

  const nextDays = indexResult.days;
  const nextTarget = targetDateFor(route, nextDays);
  const previousTarget = targetDateFor(route, previousDays);

  if (route.kind === 'archive') {
    return {
      days: nextDays,
      loadedDate: null,
      refreshError: null,
      title: null,
      clearIndexError: true,
    };
  }

  if (!nextTarget) {
    return {
      days: nextDays,
      day: null,
      loadedDate: null,
      refreshError: null,
      title: null,
      clearIndexError: true,
      dayError: 'No reading edition found for this date.',
    };
  }

  if (!dayResult || !dayResult.ok) {
    const refreshError = dayResult?.error ?? 'Could not refresh this reading.';
    if (nextTarget !== previousTarget) {
      return {
        loadedDate: null,
        refreshError,
        title: null,
        clearIndexError: false,
      };
    }
    return {
      days: nextDays,
      loadedDate: null,
      refreshError,
      title: null,
      clearIndexError: true,
    };
  }

  const dateChanged = nextTarget !== previousTarget;
  return {
    days: nextDays,
    day: sameEdition(previousDay, dayResult.day) ? previousDay : dayResult.day,
    loadedDate: dateChanged ? nextTarget : null,
    refreshError: null,
    title: `${dayResult.day.title}${EDITION_TITLE_SUFFIX}`,
    clearIndexError: true,
    dayError: null,
  };
}
