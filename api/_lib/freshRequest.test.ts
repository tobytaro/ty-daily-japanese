import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { IncomingMessage } from 'node:http';
import {
  JSON_CACHE_CONTROL,
  NO_STORE_CACHE_CONTROL,
  jsonCacheControl,
  requestWantsFreshData,
  type ApiResponse,
} from './http.ts';

function request(url: string, query?: Record<string, string>): IncomingMessage & {
  query?: Record<string, string>;
} {
  return { url, query } as IncomingMessage & { query?: Record<string, string> };
}

describe('requestWantsFreshData', () => {
  it('is true when the refresh query is present on the URL or req.query', () => {
    assert.equal(requestWantsFreshData(request('/api/index?refresh=1700000000000')), true);
    assert.equal(requestWantsFreshData(request('/api/index', { refresh: '1' })), true);
    assert.equal(requestWantsFreshData(request('/api/day/2026-12-08')), false);
  });
});

describe('jsonCacheControl', () => {
  it('keeps the normal JSON policy and marks a refresh response uncacheable', () => {
    const headers = new Map<string, string>();
    const res = {
      setHeader(name: string, value: string) {
        headers.set(name, value);
      },
    } as unknown as ApiResponse;

    assert.equal(jsonCacheControl(request('/api/index'), res), JSON_CACHE_CONTROL);
    assert.equal(headers.size, 0);

    assert.equal(
      jsonCacheControl(request('/api/day/2026-12-08?refresh=9'), res),
      NO_STORE_CACHE_CONTROL,
    );
    assert.equal(headers.get('CDN-Cache-Control'), 'no-store');
    assert.equal(headers.get('Vercel-CDN-Cache-Control'), 'no-store');
  });
});
