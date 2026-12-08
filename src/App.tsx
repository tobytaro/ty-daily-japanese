import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArchiveView } from './components/ArchiveView';
import { DayReader } from './components/DayReader';
import { Header } from './components/Header';
import { PullToRefresh } from './components/PullToRefresh';
import { fetchContentIndex, fetchDayContent } from './lib/content';
import { planRefreshUpdate, targetDateFor } from './lib/pullRefresh';
import { parseRoute, routeToPath, type AppRoute } from './lib/router';
import {
  FONT_SIZE_STORAGE_KEY,
  applyFontSize,
  getStoredFontSize,
  parseFontSize,
  setStoredFontSize,
  type FontSize,
} from './lib/storage';
import type { DayContent, DayIndexEntry } from './types/content';

export function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRoute(window.location.pathname),
  );
  const [fontSize, setFontSize] = useState<FontSize>(() => getStoredFontSize());
  const [days, setDays] = useState<DayIndexEntry[]>([]);
  const [indexLoading, setIndexLoading] = useState(true);
  const [indexError, setIndexError] = useState<string | null>(null);

  const [dayContent, setDayContent] = useState<DayContent | null>(null);
  const [dayLoading, setDayLoading] = useState(false);
  const [dayError, setDayError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const refreshingRef = useRef(false);
  const skipDayLoadRef = useRef<string | null>(null);
  const dayRequestRef = useRef(0);
  const routeRef = useRef(route);
  const daysRef = useRef(days);
  const dayContentRef = useRef(dayContent);
  routeRef.current = route;
  daysRef.current = days;
  dayContentRef.current = dayContent;

  const navigate = useCallback((nextRoute: AppRoute) => {
    const nextPath = routeToPath(nextRoute);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute(nextRoute);
    setRefreshError(null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIndexLoading(true);
    setIndexError(null);

    fetchContentIndex()
      .then((index) => {
        if (!cancelled) {
          setDays(index.days ?? []);
          setIndexLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setIndexError(
            err instanceof Error ? err.message : 'Failed to load reading list.',
          );
          setIndexLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const latestDate = days[0]?.date ?? null;

  const targetDate = useMemo(
    () => targetDateFor(route, days),
    [route, days],
  );

  const refresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    setRefreshError(null);

    const routeNow = routeRef.current;
    const previousDays = daysRef.current;
    const previousDay = dayContentRef.current;
    const knownDate = routeNow.kind === 'day' ? routeNow.date : null;

    try {
      const indexPromise = fetchContentIndex({ fresh: true }).then(
        (index) => ({ ok: true as const, days: index.days ?? [] }),
        (err: unknown) => ({
          ok: false as const,
          error: err instanceof Error ? err.message : 'Could not refresh.',
        }),
      );
      const knownDayPromise = knownDate
        ? fetchDayContent(knownDate, { fresh: true }).then(
            (day) => ({ ok: true as const, day }),
            (err: unknown) => ({
              ok: false as const,
              error: err instanceof Error ? err.message : 'Could not refresh.',
            }),
          )
        : null;

      const indexResult = await indexPromise;
      let dayResult: { ok: true; day: DayContent } | { ok: false; error: string } | null =
        null;
      if (indexResult.ok && routeNow.kind !== 'archive') {
        const nextTarget = targetDateFor(routeNow, indexResult.days);
        if (nextTarget && knownDayPromise && nextTarget === knownDate) {
          dayResult = await knownDayPromise;
        } else if (nextTarget) {
          try {
            dayResult = {
              ok: true,
              day: await fetchDayContent(nextTarget, { fresh: true }),
            };
          } catch (err) {
            dayResult = {
              ok: false,
              error: err instanceof Error ? err.message : 'Could not refresh.',
            };
          }
        }
      }

      const plan = planRefreshUpdate({
        route: routeNow,
        previousDays,
        previousDay,
        indexResult,
        dayResult,
      });

      if (plan.loadedDate) skipDayLoadRef.current = plan.loadedDate;
      if (plan.day !== undefined || plan.loadedDate) {
        dayRequestRef.current += 1;
      }
      if (plan.days) setDays(plan.days);
      if (plan.day !== undefined) {
        setDayContent(plan.day);
        setDayLoading(false);
      }
      if (plan.clearIndexError) setIndexError(null);
      if (plan.dayError !== undefined) setDayError(plan.dayError);
      if (plan.title) document.title = plan.title;
      setRefreshError(plan.refreshError);
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!targetDate) {
      skipDayLoadRef.current = null;
      setDayContent(null);
      setDayError(null);
      setDayLoading(false);
      return;
    }

    if (skipDayLoadRef.current === targetDate) {
      return;
    }
    skipDayLoadRef.current = null;

    const requestId = ++dayRequestRef.current;
    let cancelled = false;
    setDayLoading(true);
    setDayError(null);

    fetchDayContent(targetDate)
      .then((content) => {
        if (cancelled || requestId !== dayRequestRef.current) return;
        setDayContent(content);
        setDayLoading(false);
        document.title = `${content.title} — T.Y.’s Daily Japanese`;
      })
      .catch((err: unknown) => {
        if (cancelled || requestId !== dayRequestRef.current) return;
        setDayContent(null);
        setDayError(
          err instanceof Error ? err.message : 'Failed to load this reading.',
        );
        setDayLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [targetDate]);

  const handleFontSizeChange = useCallback((nextSize: FontSize) => {
    setFontSize(nextSize);
    setStoredFontSize(nextSize);
    applyFontSize(nextSize);
  }, []);

  useEffect(() => {
    applyFontSize(fontSize);
  }, [fontSize]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== FONT_SIZE_STORAGE_KEY) return;
      setFontSize(parseFontSize(event.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (route.kind === 'archive') {
      document.title = 'Archive — T.Y.’s Daily Japanese';
    }
  }, [route.kind]);

  const hasContent = days.length > 0 || dayContent !== null;
  let body: ReactNode;
  if (indexLoading && days.length === 0) {
    body = (
      <main className="status-main">
        <p className="status-message">Loading daily reading…</p>
      </main>
    );
  } else if (indexError && days.length === 0 && !refreshing) {
    body = (
      <main className="status-main">
        <p className="status-message is-error">{indexError}</p>
      </main>
    );
  } else if (route.kind === 'archive') {
    body = <ArchiveView days={days} onNavigate={navigate} />;
  } else if ((dayLoading || refreshing) && !dayContent) {
    body = (
      <main className="status-main">
        <p className="status-message">Loading edition…</p>
      </main>
    );
  } else if ((dayError || !dayContent) && !refreshing) {
    body = (
      <main className="status-main">
        <p className="status-message is-error">
          {dayError ?? 'No reading edition found for this date.'}
        </p>
        <button
          type="button"
          className="primary-btn"
          onClick={() => navigate({ kind: 'archive' })}
        >
          Open Archive
        </button>
      </main>
    );
  } else if (dayContent) {
    body = (
      <DayReader
        day={dayContent}
        isLatest={dayContent.date === latestDate}
        showArchiveBackLink={route.kind === 'day'}
        onNavigate={navigate}
      />
    );
  } else {
    body = (
      <main className="status-main">
        <p className="status-message">Loading edition…</p>
      </main>
    );
  }

  return (
    <div className="app-root">
      <Header
        route={route}
        fontSize={fontSize}
        onNavigate={navigate}
        onFontSizeChange={handleFontSizeChange}
      />
      <PullToRefresh
        refreshing={refreshing}
        error={refreshError}
        hasContent={hasContent}
        disabled={indexLoading && days.length === 0}
        onRefresh={refresh}
      >
        {body}
      </PullToRefresh>
    </div>
  );
}
