import type { AppRoute } from '../lib/router';

interface HeaderProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export function Header({ route, onNavigate }: HeaderProps) {
  const isToday = route.kind === 'today';
  const isArchive = route.kind === 'archive';

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <a
          href="/"
          className="brand-link"
          onClick={(e) => {
            e.preventDefault();
            onNavigate({ kind: 'today' });
          }}
        >
          <span className="brand-mark" aria-hidden="true">
            TY
          </span>
          <span className="brand-text">Daily Japanese</span>
        </a>

        <nav className="site-nav" aria-label="Primary">
          <a
            href="/"
            className={`nav-link${isToday ? ' is-active' : ''}`}
            aria-current={isToday ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              onNavigate({ kind: 'today' });
            }}
          >
            Today
          </a>
          <a
            href="/archive"
            className={`nav-link${isArchive ? ' is-active' : ''}`}
            aria-current={isArchive ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              onNavigate({ kind: 'archive' });
            }}
          >
            Archive
          </a>
        </nav>
      </div>
    </header>
  );
}
