import crypto from 'node:crypto';
import path from 'node:path';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';

const FILE_CACHE_TTL_MS = 60_000;
const TOKEN_REFRESH_MARGIN_MS = 60_000;

const AUDIO_MIME_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

const IMAGE_MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

export interface ServiceAccountCredentials {
  clientEmail: string;
  privateKey: string;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  modifiedTime?: string;
}

export interface ParsedByteRange {
  start: number;
  end: number;
  length: number;
}

export class DriveConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriveConfigError';
  }
}

export class DriveNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriveNotFoundError';
  }
}

export class DriveUpstreamError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'DriveUpstreamError';
    this.status = status;
  }
}

interface TokenCacheEntry {
  clientEmail: string;
  accessToken: string;
  expiresAt: number;
}

interface FileCacheEntry {
  file: DriveFileMeta;
  expiresAt: number;
}

let tokenCache: TokenCacheEntry | null = null;
const fileCache = new Map<string, FileCacheEntry>();

export function getDriveRootFolderId(): string {
  const configured = process.env.DRIVE_FOLDER_ID?.trim();
  if (!configured) {
    throw new DriveConfigError('DRIVE_FOLDER_ID is not configured.');
  }
  return configured;
}

export function isValidDateSegment(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isValidAudioFilename(value: string): boolean {
  if (!value || value.includes('..') || value.includes('/') || value.includes('\\')) {
    return false;
  }
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.(mp3|m4a|wav|ogg)$/i.test(value);
}

export function getAudioContentType(filename: string, fallbackMimeType?: string): string {
  const ext = path.extname(filename).toLowerCase();
  return AUDIO_MIME_TYPES[ext] ?? fallbackMimeType ?? 'audio/mpeg';
}

export function isValidImageFilename(value: string): boolean {
  if (!value || value.includes('..') || value.includes('/') || value.includes('\\')) {
    return false;
  }
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\.(png|jpe?g|webp|gif|avif)$/i.test(value);
}

export function getImageContentType(filename: string, fallbackMimeType?: string): string {
  const ext = path.extname(filename).toLowerCase();
  return IMAGE_MIME_TYPES[ext] ?? fallbackMimeType ?? 'application/octet-stream';
}

export function parseByteRange(
  rangeHeader: string,
  totalSize: number,
): ParsedByteRange | null {
  if (!Number.isFinite(totalSize) || totalSize <= 0) {
    return null;
  }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) {
    return null;
  }

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) {
    return null;
  }

  let start: number;
  let end: number;

  if (!rawStart) {
    // Suffix byte range: bytes=-N (last N bytes)
    const suffixLength = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
      return null;
    }
    start = Math.max(totalSize - suffixLength, 0);
    end = totalSize - 1;
  } else {
    start = Number.parseInt(rawStart, 10);
    end = rawEnd ? Number.parseInt(rawEnd, 10) : totalSize - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end)) {
      return null;
    }
    if (start < 0 || start >= totalSize || end < start) {
      return null;
    }
    end = Math.min(end, totalSize - 1);
  }

  return {
    start,
    end,
    length: end - start + 1,
  };
}

function normalizePrivateKey(raw: string): string {
  let key = raw.trim();
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').trim();
}

export function hasDriveCredentials(): boolean {
  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) return true;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const key = process.env.GOOGLE_PRIVATE_KEY?.trim();
  return Boolean(email && key);
}

export function loadServiceAccountCredentials(): ServiceAccountCredentials {
  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    let parsed: unknown;
    try {
      const jsonText = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      parsed = JSON.parse(jsonText);
    } catch {
      throw new DriveConfigError(
        'GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON (or base64-encoded JSON).',
      );
    }

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as { client_email?: unknown }).client_email !== 'string' ||
      typeof (parsed as { private_key?: unknown }).private_key !== 'string'
    ) {
      throw new DriveConfigError(
        'GOOGLE_SERVICE_ACCOUNT_JSON must contain client_email and private_key.',
      );
    }

    const clientEmail = (parsed as { client_email: string }).client_email.trim();
    const privateKey = normalizePrivateKey(
      (parsed as { private_key: string }).private_key,
    );

    if (!clientEmail || !privateKey) {
      throw new DriveConfigError(
        'GOOGLE_SERVICE_ACCOUNT_JSON has an empty client_email or private_key.',
      );
    }
    return { clientEmail, privateKey };
  }

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawKey = process.env.GOOGLE_PRIVATE_KEY?.trim();

  if (!email || !rawKey) {
    throw new DriveConfigError(
      'Google Drive credentials are not configured. Set GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY (or GOOGLE_SERVICE_ACCOUNT_JSON).',
    );
  }

  return {
    clientEmail: email,
    privateKey: normalizePrivateKey(rawKey),
  };
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createServiceAccountJwt(credentials: ServiceAccountCredentials): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: credentials.clientEmail,
      scope: DRIVE_SCOPE,
      aud: OAUTH_TOKEN_URL,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );

  const signingInput = `${header}.${payload}`;
  let signature: Buffer;
  try {
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    signature = signer.sign(credentials.privateKey);
  } catch {
    throw new DriveConfigError(
      'Failed to sign Google OAuth JWT. Verify GOOGLE_PRIVATE_KEY formatting.',
    );
  }

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

async function getAccessToken(): Promise<string> {
  const credentials = loadServiceAccountCredentials();
  const now = Date.now();

  if (
    tokenCache &&
    tokenCache.clientEmail === credentials.clientEmail &&
    tokenCache.expiresAt - TOKEN_REFRESH_MARGIN_MS > now
  ) {
    return tokenCache.accessToken;
  }

  const assertion = createServiceAccountJwt(credentials);
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const response = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new DriveUpstreamError(
      response.status,
      `Google OAuth token exchange failed (${response.status}).`,
    );
  }

  const data = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    throw new DriveUpstreamError(502, 'Google OAuth response did not include an access token.');
  }

  const expiresInMs =
    typeof data.expires_in === 'number' && data.expires_in > 0
      ? data.expires_in * 1000
      : 3600 * 1000;

  tokenCache = {
    clientEmail: credentials.clientEmail,
    accessToken: data.access_token,
    expiresAt: now + expiresInMs,
  };

  return data.access_token;
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function getFileCacheKey(
  parentId: string,
  kind: 'folder' | 'file',
  name: string,
): string {
  return `${parentId}\0${kind}\0${name}`;
}

export async function findChildByName(
  parentId: string,
  name: string,
  kind: 'folder' | 'file',
  options?: { bypassCache?: boolean },
): Promise<DriveFileMeta | null> {
  const cacheKey = getFileCacheKey(parentId, kind, name);
  const now = Date.now();

  if (!options?.bypassCache) {
    const cached = fileCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.file;
    }
    if (cached) {
      fileCache.delete(cacheKey);
    }
  }

  const token = await getAccessToken();
  const mimeClause =
    kind === 'folder'
      ? `mimeType = '${FOLDER_MIME_TYPE}'`
      : `mimeType != '${FOLDER_MIME_TYPE}'`;

  const query = `'${escapeDriveQueryLiteral(parentId)}' in parents and name = '${escapeDriveQueryLiteral(name)}' and trashed = false and ${mimeClause}`;

  const params = new URLSearchParams({
    q: query,
    fields: 'files(id,name,mimeType,size,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: '1',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const response = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    throw new DriveUpstreamError(
      response.status,
      `Google Drive file lookup failed (${response.status}).`,
    );
  }

  const payload = (await response.json()) as {
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      size?: string;
      modifiedTime?: string;
    }>;
  };

  const first = payload.files?.[0];
  if (!first?.id || !first.name) {
    return null;
  }

  const parsedSize =
    typeof first.size === 'string' && /^\d+$/.test(first.size)
      ? Number.parseInt(first.size, 10)
      : null;

  const meta: DriveFileMeta = {
    id: first.id,
    name: first.name,
    mimeType: first.mimeType ?? 'application/octet-stream',
    size: parsedSize,
    modifiedTime: first.modifiedTime,
  };

  fileCache.set(cacheKey, {
    file: meta,
    expiresAt: now + FILE_CACHE_TTL_MS,
  });

  return meta;
}

export async function resolveIndexJsonFile(
  bypassCache = false,
): Promise<DriveFileMeta | null> {
  return findChildByName(getDriveRootFolderId(), 'index.json', 'file', {
    bypassCache,
  });
}

export async function resolveDayJsonFile(
  date: string,
  bypassCache = false,
): Promise<DriveFileMeta | null> {
  const folder = await findChildByName(getDriveRootFolderId(), date, 'folder', {
    bypassCache,
  });
  if (!folder) return null;
  return findChildByName(folder.id, 'day.json', 'file', { bypassCache });
}

export async function resolveDayAudioFile(
  date: string,
  filename: string,
  bypassCache = false,
): Promise<DriveFileMeta | null> {
  const folder = await findChildByName(getDriveRootFolderId(), date, 'folder', {
    bypassCache,
  });
  if (!folder) return null;
  return findChildByName(folder.id, filename, 'file', { bypassCache });
}

export async function resolveDayImageFile(
  date: string,
  filename: string,
  bypassCache = false,
): Promise<DriveFileMeta | null> {
  const folder = await findChildByName(getDriveRootFolderId(), date, 'folder', {
    bypassCache,
  });
  if (!folder) return null;
  return findChildByName(folder.id, filename, 'file', { bypassCache });
}

async function fetchDriveMedia(
  fileId: string,
  options?: { rangeHeader?: string; signal?: AbortSignal },
): Promise<Response> {
  const token = await getAccessToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (options?.rangeHeader) {
    headers.Range = options.rangeHeader;
  }

  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  return fetch(url, {
    method: 'GET',
    headers,
    signal: options?.signal,
  });
}

export async function downloadDriveJson<T>(
  resolveFile: (bypassCache: boolean) => Promise<DriveFileMeta | null>,
  notFoundMessage: string,
): Promise<T> {
  let file = await resolveFile(false);
  if (!file) {
    throw new DriveNotFoundError(notFoundMessage);
  }

  let response = await fetchDriveMedia(file.id);
  if (response.status === 404) {
    // Cached file ID may have been replaced; re-resolve once bypassing cache.
    file = await resolveFile(true);
    if (!file) {
      throw new DriveNotFoundError(notFoundMessage);
    }
    response = await fetchDriveMedia(file.id);
  }

  if (response.status === 404) {
    throw new DriveNotFoundError(notFoundMessage);
  }
  if (!response.ok) {
    throw new DriveUpstreamError(
      response.status,
      `Google Drive download failed (${response.status}).`,
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new DriveUpstreamError(502, 'Invalid JSON returned from Google Drive.');
  }
}

export async function openDriveMediaStream(
  resolveFile: (bypassCache: boolean) => Promise<DriveFileMeta | null>,
  notFoundMessage: string,
  options?: { rangeHeader?: string; signal?: AbortSignal },
): Promise<{ file: DriveFileMeta; response: Response }> {
  let file = await resolveFile(false);
  if (!file) {
    throw new DriveNotFoundError(notFoundMessage);
  }

  let response = await fetchDriveMedia(file.id, options);
  if (response.status === 404) {
    file = await resolveFile(true);
    if (!file) {
      throw new DriveNotFoundError(notFoundMessage);
    }
    response = await fetchDriveMedia(file.id, options);
  }

  if (response.status === 404) {
    throw new DriveNotFoundError(notFoundMessage);
  }

  return { file, response };
}
