import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import {
  DriveConfigError,
  DriveNotFoundError,
  DriveUpstreamError,
  getImageContentType,
  isValidDateSegment,
  isValidImageFilename,
  openDriveMediaStream,
  resolveDayImageFile,
} from '../../_lib/drive.js';
import {
  IMAGE_CACHE_CONTROL,
  NO_STORE_CACHE_CONTROL,
  getPathnameSegments,
  getQueryParam,
  sendJson,
  sendMethodNotAllowed,
  type ApiRequest,
  type ApiResponse,
} from '../../_lib/http.js';

function extractParams(req: ApiRequest): { date: string | null; filename: string | null } {
  let date = getQueryParam(req, 'date');
  let filename = getQueryParam(req, 'filename');

  if (!date || !filename) {
    const segments = getPathnameSegments(req);
    // Expect /api/image/<date>/<filename>
    if (segments.length >= 4 && segments[0] === 'api' && segments[1] === 'image') {
      date = date ?? segments[2];
      filename = filename ?? segments[3];
    }
  }

  return { date, filename };
}

function isClientAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  const name = (err as { name?: string }).name;
  return (
    name === 'AbortError' ||
    code === 'ABORT_ERR' ||
    code === 'ERR_STREAM_PREMATURE_CLOSE' ||
    code === 'ECONNRESET'
  );
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendMethodNotAllowed(res, ['GET', 'HEAD']);
    return;
  }

  const { date, filename } = extractParams(req);
  if (!date || !isValidDateSegment(date)) {
    sendJson(
      res,
      400,
      { error: 'Invalid date parameter. Expected YYYY-MM-DD.' },
      NO_STORE_CACHE_CONTROL,
    );
    return;
  }

  if (!filename || !isValidImageFilename(filename)) {
    sendJson(
      res,
      400,
      { error: 'Invalid image filename.' },
      NO_STORE_CACHE_CONTROL,
    );
    return;
  }

  try {
    const fileMeta = await resolveDayImageFile(date, filename, false);
    if (!fileMeta) {
      sendJson(res, 404, { error: 'Image not found.' }, NO_STORE_CACHE_CONTROL);
      return;
    }

    const contentType = getImageContentType(filename, fileMeta.mimeType);

    if (req.method === 'HEAD') {
      res.statusCode = 200;
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', IMAGE_CACHE_CONTROL);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (fileMeta.size !== null) {
        res.setHeader('Content-Length', String(fileMeta.size));
      }
      res.end();
      return;
    }

    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    req.on('close', onClose);

    try {
      const { file, response: upstream } = await openDriveMediaStream(
        (bypassCache) => resolveDayImageFile(date, filename, bypassCache),
        'Image not found.',
        { signal: abortController.signal },
      );

      if (!upstream.ok) {
        sendJson(
          res,
          502,
          { error: 'Unable to load image from Google Drive.' },
          NO_STORE_CACHE_CONTROL,
        );
        return;
      }

      const upstreamContentLength = upstream.headers.get('content-length');

      res.statusCode = 200;
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', IMAGE_CACHE_CONTROL);
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (upstreamContentLength) {
        res.setHeader('Content-Length', upstreamContentLength);
      } else if (file.size !== null) {
        res.setHeader('Content-Length', String(file.size));
      }

      if (!upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(
        upstream.body as unknown as NodeReadableStream<Uint8Array>,
      );
      await pipeline(nodeStream, res);
    } finally {
      req.off('close', onClose);
    }
  } catch (err) {
    if (isClientAbortError(err)) {
      return;
    }
    if (res.headersSent) {
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }
    if (err instanceof DriveNotFoundError) {
      sendJson(res, 404, { error: 'Image not found.' }, NO_STORE_CACHE_CONTROL);
      return;
    }
    if (err instanceof DriveConfigError) {
      sendJson(res, 500, { error: err.message }, NO_STORE_CACHE_CONTROL);
      return;
    }
    if (err instanceof DriveUpstreamError) {
      sendJson(
        res,
        502,
        { error: 'Unable to load image from Google Drive.' },
        NO_STORE_CACHE_CONTROL,
      );
      return;
    }
    sendJson(
      res,
      500,
      { error: 'Unexpected error loading image.' },
      NO_STORE_CACHE_CONTROL,
    );
  }
}
