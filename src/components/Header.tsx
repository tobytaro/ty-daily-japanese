import type { AppRoute } from '../lib/router';
import { FONT_SIZES, type FontSize } from '../lib/storage';

const FONT_SIZE_OPTIONS: Record<FontSize, { shortLabel: string; label: string }> = {
  small: { shortLabel: 'S', label: 'Small text size' },
  medium: { shortLabel: 'M', label: 'Medium text size' },
  large: { shortLabel: 'L', label: 'Large text size' },
};

interface HeaderProps {
  route: AppRoute;
  fontSize: FontSize;
  onNavigate: (route: AppRoute) => void;
  onFontSizeChange: (size: FontSize) => void;
}

export function Header({
  route,
  fontSize,
  onNavigate,
  onFontSizeChange,
}: HeaderProps) {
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

        <div className="site-header-actions">
          <div className="font-size-control" role="group" aria-label="Text size">
            <span className="font-size-label" aria-hidden="true">
              Aa
            </span>
            {FONT_SIZES.map((tier) => {
              const active = fontSize === tier;
              const option = FONT_SIZE_OPTIONS[tier];
              return (
                <button
                  key={tier}
                  type="button"
                  className={`font-size-btn${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  aria-label={option.label}
                  title={option.label}
                  onClick={() => onFontSizeChange(tier)}
                >
                  {option.shortLabel}
                </button>
              );
            })}
          </div>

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
      </div>
    </header>
  );
}
