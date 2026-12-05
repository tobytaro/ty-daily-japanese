import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  findActiveSentenceIndex,
  formatDayDate,
  hasSentenceTimings,
  resolveArticleAudioUrl,
  resolveArticleImageUrl,
} from '../lib/content';
import type { AppRoute } from '../lib/router';
import {
  getStoredPlaybackRate,
  setStoredPlaybackRate,
  type PlaybackRate,
} from '../lib/storage';
import type { DayContent } from '../types/content';
import { ArticleCard } from './ArticleCard';
import { AudioPlayer } from './AudioPlayer';

interface DayReaderProps {
  day: DayContent;
  isLatest: boolean;
  showArchiveBackLink: boolean;
  onNavigate: (route: AppRoute) => void;
}

export function DayReader({
  day,
  isLatest,
  showArchiveBackLink,
  onNavigate,
}: DayReaderProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekRef = useRef<{ seconds: number; autoPlay: boolean } | null>(null);

  const [activeArticleId, setActiveArticleId] = useState<string>(
    day.articles[0]?.id ?? '',
  );
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(() =>
    getStoredPlaybackRate(),
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPlayerExpanded, setIsPlayerExpanded] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);

  // Reset player state cleanly when switching to a different day
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    pendingSeekRef.current = null;
    setActiveArticleId(day.articles[0]?.id ?? '');
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(null);
  }, [day.date, day.articles]);

  const activeArticle = useMemo(
    () => day.articles.find((a) => a.id === activeArticleId) ?? day.articles[0] ?? null,
    [day.articles, activeArticleId],
  );

  const activeAudioUrl = useMemo(
    () => (activeArticle ? resolveArticleAudioUrl(day.date, activeArticle.audio) : null),
    [activeArticle, day.date],
  );

  const activeHasTimings = useMemo(
    () => (activeArticle ? hasSentenceTimings(activeArticle.sentences) : false),
    [activeArticle],
  );

  const activeSentenceIndex = useMemo(() => {
    if (!activeArticle || !activeAudioUrl || !activeHasTimings || audioError) {
      return -1;
    }
    if (!isPlaying && currentTime === 0) {
      return -1;
    }
    return findActiveSentenceIndex(activeArticle.sentences, currentTime);
  }, [activeArticle, activeAudioUrl, activeHasTimings, audioError, isPlaying, currentTime]);

  const applyPlaybackRate = useCallback((rate: PlaybackRate) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
  }, []);

  useEffect(() => {
    applyPlaybackRate(playbackRate);
  }, [playbackRate, activeAudioUrl, applyPlaybackRate]);

  // Smooth polling while playing so sentence highlight tracks tightly on iOS Safari
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        setCurrentTime(audio.currentTime);
      }
    }, 120);
    return () => window.clearInterval(timer);
  }, [isPlaying]);

  const handleRateChange = useCallback(
    (rate: PlaybackRate) => {
      setPlaybackRate(rate);
      setStoredPlaybackRate(rate);
      applyPlaybackRate(rate);
    },
    [applyPlaybackRate],
  );

  const handleSelectArticle = useCallback(
    (articleId: string) => {
      if (articleId === activeArticleId) return;
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
      }
      pendingSeekRef.current = null;
      setActiveArticleId(articleId);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setAudioError(null);
    },
    [activeArticleId],
  );

  const handleTogglePlayerExpanded = useCallback(() => {
    setIsPlayerExpanded((prev) => !prev);
  }, []);

  const handleTogglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !activeAudioUrl || audioError) return;

    if (audio.paused) {
      applyPlaybackRate(playbackRate);
      void audio.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      audio.pause();
    }
  }, [activeAudioUrl, audioError, applyPlaybackRate, playbackRate]);

  const handleSeek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const max = Number.isFinite(audio.duration) ? audio.duration : seconds;
    const target = Math.max(0, Math.min(seconds, max));
    audio.currentTime = target;
    setCurrentTime(target);
  }, []);

  const handleSkip = useCallback(
    (deltaSeconds: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      handleSeek(audio.currentTime + deltaSeconds);
    },
    [handleSeek],
  );

  // Triggered directly from a user tap on a timed sentence (iOS gesture-safe)
  const handleSentenceTap = useCallback(
    (articleId: string, _sentenceIndex: number, startSeconds: number) => {
      const targetArticle = day.articles.find((a) => a.id === articleId);
      if (!targetArticle) return;
      const url = resolveArticleAudioUrl(day.date, targetArticle.audio);
      if (!url) return;

      const audio = audioRef.current;
      if (!audio) return;

      setAudioError(null);

      if (articleId !== activeArticleId) {
        setActiveArticleId(articleId);
        setCurrentTime(startSeconds);
        setDuration(0);
        pendingSeekRef.current = { seconds: startSeconds, autoPlay: true };
        audio.src = url;
        audio.load();
        applyPlaybackRate(playbackRate);
        void audio.play().catch(() => {
          // If metadata is still loading on iOS, onLoadedMetadata will finish seeking & playing.
        });
        return;
      }

      if (audio.readyState >= 1) {
        audio.currentTime = startSeconds;
        setCurrentTime(startSeconds);
        applyPlaybackRate(playbackRate);
        void audio.play().catch(() => {
          setIsPlaying(false);
        });
      } else {
        pendingSeekRef.current = { seconds: startSeconds, autoPlay: true };
        audio.load();
        applyPlaybackRate(playbackRate);
        void audio.play().catch(() => {
          // Wait for loadedmetadata
        });
      }
    },
    [activeArticleId, applyPlaybackRate, day.articles, day.date, playbackRate],
  );

  const handleLoadedMetadata = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    applyPlaybackRate(playbackRate);

    if (pendingSeekRef.current) {
      const { seconds, autoPlay } = pendingSeekRef.current;
      pendingSeekRef.current = null;
      audio.currentTime = seconds;
      setCurrentTime(seconds);
      if (autoPlay && audio.paused) {
        void audio.play().catch(() => {
          setIsPlaying(false);
        });
      }
    }
  }, [applyPlaybackRate, playbackRate]);

  const handleTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setCurrentTime(audio.currentTime);
  }, []);

  const handlePlayEvent = useCallback(() => {
    applyPlaybackRate(playbackRate);
    setIsPlaying(true);
  }, [applyPlaybackRate, playbackRate]);

  const handlePauseEvent = useCallback(() => {
    setIsPlaying(false);
  }, []);

  const handleEndedEvent = useCallback(() => {
    setIsPlaying(false);
  }, []);

  const handleAudioError = useCallback(() => {
    if (!activeAudioUrl) return;
    setIsPlaying(false);
    setAudioError('Audio not yet available.');
  }, [activeAudioUrl]);

  // Media Session API for iPhone/iPad lock screen & Control Center
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    const session = navigator.mediaSession;

    if (!activeArticle || !activeAudioUrl || audioError) {
      session.metadata = null;
      session.playbackState = 'none';
      return;
    }

    if (typeof MediaMetadata !== 'undefined') {
      session.metadata = new MediaMetadata({
        title: activeArticle.title,
        artist: 'T.Y.’s Daily Japanese',
        album: day.title,
        artwork: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
    }

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Unsupported Media Session action in this browser.
      }
    };

    safeSetHandler('play', () => {
      const audio = audioRef.current;
      if (audio) {
        applyPlaybackRate(playbackRate);
        void audio.play().catch(() => {});
      }
    });
    safeSetHandler('pause', () => {
      audioRef.current?.pause();
    });
    safeSetHandler('seekbackward', (details) => {
      handleSkip(-(details.seekOffset ?? 10));
    });
    safeSetHandler('seekforward', (details) => {
      handleSkip(details.seekOffset ?? 10);
    });
    safeSetHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        handleSeek(details.seekTime);
      }
    });
    safeSetHandler('stop', () => {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
        setCurrentTime(0);
      }
    });

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('seekbackward', null);
      safeSetHandler('seekforward', null);
      safeSetHandler('seekto', null);
      safeSetHandler('stop', null);
    };
  }, [
    activeArticle,
    activeAudioUrl,
    audioError,
    day.title,
    applyPlaybackRate,
    playbackRate,
    handleSkip,
    handleSeek,
  ]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const session = navigator.mediaSession;
    session.playbackState = activeAudioUrl && !audioError
      ? isPlaying
        ? 'playing'
        : 'paused'
      : 'none';

    if (
      typeof session.setPositionState === 'function' &&
      activeAudioUrl &&
      !audioError &&
      Number.isFinite(duration) &&
      duration > 0
    ) {
      try {
        session.setPositionState({
          duration,
          playbackRate,
          position: Math.min(Math.max(currentTime, 0), duration),
        });
      } catch {
        // Safari may reject transient values during seek.
      }
    }
  }, [activeAudioUrl, audioError, isPlaying, currentTime, duration, playbackRate]);

  const topics = day.topics ?? [];
  const sources = day.sources ?? [];

  return (
    <div className={`reader-shell${isPlayerExpanded ? ' is-player-expanded' : ''}`}>
      <main className="reader-main">
        {showArchiveBackLink && (
          <div className="breadcrumb-row">
            <a
              href="/archive"
              className="back-link"
              onClick={(e) => {
                e.preventDefault();
                onNavigate({ kind: 'archive' });
              }}
            >
              ← All Editions
            </a>
            {!isLatest && (
              <a
                href="/"
                className="back-link"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate({ kind: 'today' });
                }}
              >
                Go to Today
              </a>
            )}
          </div>
        )}

        <header className="edition-header">
          <div className="edition-intro">
            <div className="edition-meta">
              <time dateTime={day.date} className="edition-date">
                {formatDayDate(day.date)}
              </time>
              {day.level && (
                <>
                  <span className="meta-dot" aria-hidden="true">
                    ·
                  </span>
                  <span className="edition-level">{day.level}</span>
                </>
              )}
            </div>

            <h1 className="edition-title">{day.title}</h1>
            {day.translation && (
              <p className="edition-translation" lang="zh-Hans">
                {day.translation}
              </p>
            )}
            {day.summary && <p className="edition-summary">{day.summary}</p>}

            {topics.length > 0 && (
              <ul className="topic-list" aria-label="Topics">
                {topics.map((topic) => (
                  <li key={topic} className="topic-pill">
                    {topic}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {day.articles.length > 1 && (
            <nav className="article-jump-nav" aria-label="Jump to article">
              {day.articles.map((article, idx) => (
                <a
                  key={article.id}
                  href={`#article-${article.id}`}
                  className="jump-link"
                >
                  <span className="jump-line">
                    <span className="jump-num">{idx + 1}.</span> {article.title}
                  </span>
                  {article.translation && (
                    <span className="jump-translation" lang="zh-Hans">
                      {article.translation}
                    </span>
                  )}
                </a>
              ))}
            </nav>
          )}
        </header>

        <div className="articles-stack">
          {day.articles.map((article, idx) => {
            const url = resolveArticleAudioUrl(day.date, article.audio);
            const imageUrl = resolveArticleImageUrl(day.date, article.image);
            const isSelected = activeArticle?.id === article.id;
            return (
              <ArticleCard
                key={article.id}
                article={article}
                articleNumber={idx + 1}
                imageUrl={imageUrl}
                hasAudio={Boolean(url) && !(isSelected && Boolean(audioError))}
                isActiveArticle={isSelected}
                isPlaying={isPlaying}
                activeSentenceIndex={
                  isSelected ? activeSentenceIndex : -1
                }
                onSelectArticle={handleSelectArticle}
                onSentenceTap={handleSentenceTap}
              />
            );
          })}
        </div>

        {(sources.length > 0 || day.notes) && (
          <div className="edition-footer">
            {sources.length > 0 && (
              <section className="sources-section" aria-labelledby="sources-heading">
                <h2 id="sources-heading" className="section-label">
                  Sources
                </h2>
                <ol className="sources-list">
                  {sources.map((source) => (
                    <li key={source.href} className="source-item">
                      <a
                        href={source.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="source-link"
                      >
                        {source.title}
                      </a>
                      <span className="source-meta">
                        {source.site} · {source.date}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {day.notes && (
              <aside className="edition-notes" aria-label="Notes">
                <h2 className="section-label">Schedule Note</h2>
                <p className="notes-text">{day.notes}</p>
              </aside>
            )}
          </div>
        )}
      </main>

      <AudioPlayer
        articles={day.articles}
        activeArticle={activeArticle}
        audioUrl={activeAudioUrl}
        hasTimings={activeHasTimings}
        audioRef={audioRef}
        isExpanded={isPlayerExpanded}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        playbackRate={playbackRate}
        audioError={audioError}
        onToggleExpanded={handleTogglePlayerExpanded}
        onSelectArticle={handleSelectArticle}
        onTogglePlay={handleTogglePlay}
        onSeek={handleSeek}
        onSkip={handleSkip}
        onRateChange={handleRateChange}
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onPlayEvent={handlePlayEvent}
        onPauseEvent={handlePauseEvent}
        onEndedEvent={handleEndedEvent}
        onAudioError={handleAudioError}
      />
    </div>
  );
}
