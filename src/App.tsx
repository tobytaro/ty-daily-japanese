import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArchiveView } from './components/ArchiveView';
import { DayReader } from './components/DayReader';
import { Header } from './components/Header';
import { fetchContentIndex, fetchDayContent } from './lib/content';
import { parseRoute, routeToPath, type AppRoute } from './lib/router';
import type { DayContent, DayIndexEntry } from './types/content';

export function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRoute(window.location.pathname),
  );
  const [days, setDays] = useState<DayIndexEntry[]>([]);
  const [indexLoading, setIndexLoading] = useState(true);
  const [indexError, setIndexError] = useState<string | null>(null);

  const [dayContent, setDayContent] = useState<DayContent | null>(null);
  const [dayLoading, setDayLoading] = useState(false);
  const [dayError, setDayError] = useState<string | null>(null);

  const navigate = useCallback((nextRoute: AppRoute) => {
    const nextPath = routeToPath(nextRoute);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setRoute(nextRoute);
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

  const targetDate = useMemo(() => {
    if (route.kind === 'day') return route.date;
    if (route.kind === 'today') return latestDate;
    return null;
  }, [route, latestDate]);

  useEffect(() => {
    if (!targetDate) {
      setDayContent(null);
      setDayError(null);
      setDayLoading(false);
      return;
    }

    let cancelled = false;
    setDayLoading(true);
    setDayError(null);

    fetchDayContent(targetDate)
      .then((content) => {
        if (!cancelled) {
          setDayContent(content);
          setDayLoading(false);
          document.title = `${content.title} — T.Y.’s Daily Japanese`;
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setDayContent(null);
          setDayError(
            err instanceof Error ? err.message : 'Failed to load this reading.',
          );
          setDayLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [targetDate]);

  useEffect(() => {
    if (route.kind === 'archive') {
      document.title = 'Archive — T.Y.’s Daily Japanese';
    }
  }, [route.kind]);

  return (
    <div className="app-root">
      <Header route={route} onNavigate={navigate} />

      {indexLoading ? (
        <main className="status-main">
          <p className="status-message">Loading daily reading…</p>
        </main>
      ) : indexError ? (
        <main className="status-main">
          <p className="status-message is-error">{indexError}</p>
        </main>
      ) : route.kind === 'archive' ? (
        <ArchiveView days={days} onNavigate={navigate} />
      ) : dayLoading ? (
        <main className="status-main">
          <p className="status-message">Loading edition…</p>
        </main>
      ) : dayError || !dayContent ? (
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
      ) : (
        <DayReader
          day={dayContent}
          isLatest={dayContent.date === latestDate}
          showArchiveBackLink={route.kind === 'day'}
          onNavigate={navigate}
        />
      )}
    </div>
  );
}
