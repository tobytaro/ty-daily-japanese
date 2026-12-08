import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DayContent, DayIndexEntry } from '../types/content';
import type { AppRoute } from './router';
import { freshApiUrl } from './content.ts';
import {
  PULL_THRESHOLD,
  planRefreshUpdate,
  pullGesture,
} from './pullRefresh.ts';

const dayA: DayIndexEntry = { date: '2026-12-07', title: 'Older' };
const dayB: DayIndexEntry = { date: '2026-12-08', title: 'Newer' };

function edition(date: string, title: string): DayContent {
  return {
    date,
    title,
    articles: [{ id: 'a', title, sentences: [{ text: title }] }],
  };
}

const contentA = edition('2026-12-07', 'Older edition');
const contentB = edition('2026-12-08', 'Newer edition');

describe('pullGesture', () => {
  it('ignores upward and mostly horizontal movement', () => {
    assert.equal(pullGesture({ dy: -20, dx: 0 }).phase, 'idle');
    assert.equal(pullGesture({ dy: 12, dx: 40 }).phase, 'idle');
  });

  it('tracks a downward pull and arms refresh past the threshold', () => {
    const tracking = pullGesture({ dy: 40, dx: 2 });
    assert.equal(tracking.phase, 'pulling');
    assert.ok(tracking.distance > 0);
    assert.ok(tracking.distance < PULL_THRESHOLD);

    const ready = pullGesture({ dy: 160, dx: 4 });
    assert.equal(ready.phase, 'ready');
    assert.ok(ready.distance >= PULL_THRESHOLD);
  });
});

describe('freshApiUrl', () => {
  it('adds a unique refresh query so CDN and service-worker caches miss', () => {
    assert.equal(freshApiUrl('/api/index', 1700000000000), '/api/index?refresh=1700000000000');
    assert.equal(
      freshApiUrl('/api/day/2026-12-08', 42),
      '/api/day/2026-12-08?refresh=42',
    );
  });
});

describe('planRefreshUpdate', () => {
  const today: AppRoute = { kind: 'today' };

  it('keeps the previous edition when a fresh day fetch fails', () => {
    const plan = planRefreshUpdate({
      route: today,
      previousDays: [dayA],
      previousDay: contentA,
      indexResult: { ok: true, days: [dayB, dayA] },
      dayResult: { ok: false, error: 'Could not load reading for 2026-12-08 (502)' },
    });

    assert.equal(plan.days, undefined);
    assert.equal(plan.day, undefined);
    assert.equal(plan.refreshError, 'Could not load reading for 2026-12-08 (502)');
    assert.equal(plan.loadedDate, null);
  });

  it('commits a newer edition without asking the reader effect to load it again', () => {
    const plan = planRefreshUpdate({
      route: today,
      previousDays: [dayA],
      previousDay: contentA,
      indexResult: { ok: true, days: [dayB, dayA] },
      dayResult: { ok: true, day: contentB },
    });

    assert.deepEqual(plan.days, [dayB, dayA]);
    assert.equal(plan.day, contentB);
    assert.equal(plan.loadedDate, '2026-12-08');
    assert.equal(plan.refreshError, null);
    assert.equal(plan.title, 'Newer edition — T.Y.’s Daily Japanese');
  });

  it('keeps the same day object when the refreshed payload matches', () => {
    const plan = planRefreshUpdate({
      route: { kind: 'day', date: '2026-12-07' },
      previousDays: [dayA],
      previousDay: contentA,
      indexResult: { ok: true, days: [dayA] },
      dayResult: { ok: true, day: edition('2026-12-07', 'Older edition') },
    });

    assert.equal(plan.day, contentA);
    assert.equal(plan.loadedDate, null);
  });

  it('updates the archive list without loading an edition', () => {
    const plan = planRefreshUpdate({
      route: { kind: 'archive' },
      previousDays: [dayA],
      previousDay: contentA,
      indexResult: { ok: true, days: [dayB, dayA] },
      dayResult: null,
    });

    assert.deepEqual(plan.days, [dayB, dayA]);
    assert.equal(plan.day, undefined);
    assert.equal(plan.refreshError, null);
  });

  it('keeps the previous list when the index fetch fails', () => {
    const plan = planRefreshUpdate({
      route: today,
      previousDays: [dayA],
      previousDay: contentA,
      indexResult: { ok: false, error: 'Could not load reading index (503)' },
      dayResult: null,
    });

    assert.equal(plan.days, undefined);
    assert.equal(plan.day, undefined);
    assert.equal(plan.refreshError, 'Could not load reading index (503)');
  });
});
