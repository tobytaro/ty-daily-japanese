import { useEffect, useRef, useState, type ReactNode } from 'react';
import { pullGesture } from '../lib/pullRefresh';

interface PullToRefreshProps {
  refreshing: boolean;
  error: string | null;
  hasContent: boolean;
  disabled?: boolean;
  onRefresh: () => Promise<void> | void;
  children: ReactNode;
}

export function PullToRefresh({
  refreshing,
  error,
  hasContent,
  disabled = false,
  onRefresh,
  children,
}: PullToRefreshProps) {
  const [distance, setDistance] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'pulling' | 'ready'>('idle');
  const onRefreshRef = useRef(onRefresh);
  const refreshingRef = useRef(refreshing);
  const disabledRef = useRef(disabled);
  onRefreshRef.current = onRefresh;
  refreshingRef.current = refreshing;
  disabledRef.current = disabled;

  useEffect(() => {
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let engaged = false;
    let latestPhase: 'idle' | 'pulling' | 'ready' = 'idle';

    const atTop = () => (document.scrollingElement?.scrollTop ?? window.scrollY) <= 1;

    const ignoredTarget = (target: EventTarget | null) =>
      target instanceof Element &&
      Boolean(target.closest('.player-dock, button, input, textarea, select, a'));

    const resetVisual = () => {
      latestPhase = 'idle';
      engaged = false;
      tracking = false;
      setDistance(0);
      setPhase('idle');
    };

    const onMove = (event: TouchEvent) => {
      if (!tracking || event.touches.length !== 1) return;
      const point = event.touches[0];
      const dy = point.clientY - startY;
      const dx = point.clientX - startX;
      const gesture = pullGesture({ dy, dx });

      if (!engaged) {
        // Claim a downward drag at the top immediately. iOS standalone otherwise
        // turns the gesture into an overscroll and cancels the touch.
        if (dy > 0 && atTop()) {
          event.preventDefault();
        }
        if (gesture.phase === 'idle') {
          if (dy < -6 || Math.abs(dx) > 10) {
            window.removeEventListener('touchmove', onMove);
            resetVisual();
          }
          return;
        }
        if (!atTop()) {
          window.removeEventListener('touchmove', onMove);
          resetVisual();
          return;
        }
        engaged = true;
      }

      if (!atTop()) {
        window.removeEventListener('touchmove', onMove);
        resetVisual();
        return;
      }

      event.preventDefault();
      latestPhase = gesture.phase;
      setDistance(gesture.distance);
      setPhase(gesture.phase);
    };

    const onStart = (event: TouchEvent) => {
      if (disabledRef.current || refreshingRef.current || event.touches.length !== 1) return;
      if (!atTop() || ignoredTarget(event.target)) return;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      tracking = true;
      engaged = false;
      latestPhase = 'idle';
      window.addEventListener('touchmove', onMove, { passive: false });
    };

    const onEnd = (event: TouchEvent) => {
      if (!tracking) return;
      window.removeEventListener('touchmove', onMove);
      const commit = event.type === 'touchend' && engaged && latestPhase === 'ready';
      resetVisual();
      if (commit && !refreshingRef.current) {
        void onRefreshRef.current();
      }
    };

    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      window.removeEventListener('touchmove', onMove);
    };
  }, []);

  let label: string | null = null;
  if (phase === 'ready') {
    label = 'Release to refresh';
  } else if (phase === 'pulling') {
    label = 'Pull to refresh';
  } else if (refreshing) {
    label = 'Refreshing…';
  } else if (error) {
    label = hasContent
      ? `Couldn't refresh. ${error} Showing the last loaded reading.`
      : `Couldn't refresh. ${error}`;
  }

  const showError = Boolean(error) && phase === 'idle' && !refreshing;
  const height = phase !== 'idle' ? distance : refreshing ? 36 : undefined;

  return (
    <div className="pull-region">
      <div
        className={`pull-status${showError ? ' is-error' : ''}`}
        style={height === undefined ? undefined : { height }}
        role="status"
        aria-live="polite"
      >
        {label ? <span className="pull-status-label">{label}</span> : null}
      </div>
      {children}
    </div>
  );
}
