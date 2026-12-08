import type { IncomingMessage, ServerResponse } from 'node:http';

export type ApiRequest = IncomingMessage & {
  query?: Record<string, string | string[] | undefined>;
};

export type ApiResponse = ServerResponse;

export const JSON_CACHE_CONTROL = 'public, max-age=60, stale-while-revalidate=300';
export const AUDIO_CACHE_CONTROL = 'public, max-age=3600, stale-while-revalidate=86400';
export const IMAGE_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';
export const NO_STORE_CACHE_CONTROL = 'no-store';

export function sendJson(
  res: ApiResponse,
  statusCode: number,
  payload: unknown,
  cacheControl: string = NO_STORE_CACHE_CONTROL,
  headOnly = false,
): void {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Length', Buffer.byteLength(body, 'utf8'));
  if (headOnly) {
    res.end();
    return;
  }
  res.end(body);
}

export function sendMethodNotAllowed(
  res: ApiResponse,
  allowed: readonly string[],
): void {
  res.setHeader('Allow', allowed.join(', '));
  sendJson(res, 405, { error: 'Method not allowed.' }, NO_STORE_CACHE_CONTROL);
}

export function jsonCacheControl(req: ApiRequest, res: ApiResponse): string {
  if (!requestWantsFreshData(req)) return JSON_CACHE_CONTROL;
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  return NO_STORE_CACHE_CONTROL;
}

export function requestWantsFreshData(req: ApiRequest): boolean {
  if (getQueryParam(req, 'refresh')) return true;
  try {
    const parsed = new URL(req.url ?? '/', 'http://localhost');
    const refresh = parsed.searchParams.get('refresh');
    return refresh !== null && refresh.length > 0;
  } catch {
    return false;
  }
}

export function getQueryParam(req: ApiRequest, key: string): string | null {
  const raw = req.query?.[key];
  if (typeof raw === 'string' && raw.length > 0) {
    return raw;
  }
  if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].length > 0) {
    return raw[0];
  }
  return null;
}

export function getPathnameSegments(req: ApiRequest): string[] {
  try {
    const parsed = new URL(req.url ?? '/', 'http://localhost');
    return parsed.pathname
      .split('/')
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment));
  } catch {
    return [];
  }
}
