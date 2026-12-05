import { formatShortDate } from '../lib/content';
import type { AppRoute } from '../lib/router';
import type { DayIndexEntry } from '../types/content';

interface ArchiveViewProps {
  days: DayIndexEntry[];
  onNavigate: (route: AppRoute) => void;
}

export function ArchiveView({ days, onNavigate }: ArchiveViewProps) {
  return (
    <main className="archive-main">
      <header className="archive-header">
        <h1 className="edition-title">Reading Archive</h1>
        <p className="edition-summary">
          Every daily Japanese edition, newest first. Tap any day to open the full reader.
        </p>
      </header>

      {days.length === 0 ? (
        <p className="empty-message">No reading editions published yet.</p>
      ) : (
        <ol className="archive-list">
          {days.map((day, idx) => {
            const topics = day.topics ?? [];
            return (
              <li key={day.date} className="archive-item">
                <a
                  href={`/day/${day.date}`}
                  className="archive-card"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate({ kind: 'day', date: day.date });
                  }}
                >
                  <div className="archive-card-meta">
                    <time dateTime={day.date} className="archive-date">
                      {formatShortDate(day.date)}
                    </time>
                    {idx === 0 && <span className="latest-badge">Latest</span>}
                  </div>
                  <h2 className="archive-card-title">{day.title}</h2>
                  {day.translation && (
                    <p className="archive-card-translation" lang="zh-Hans">
                      {day.translation}
                    </p>
                  )}
                  {topics.length > 0 && (
                    <ul className="topic-list" aria-label="Topics">
                      {topics.map((topic) => (
                        <li key={topic} className="topic-pill">
                          {topic}
                        </li>
                      ))}
                    </ul>
                  )}
                </a>
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}
