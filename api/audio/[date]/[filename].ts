import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import {
  DriveConfigError,
  DriveNotFoundError,
  DriveUpstreamError,
  getAudioContentType,
  isValidAudioFilename,
  isValidDateSegment,
  openDriveMediaStream,
  parseByteRange,
  resolveDayAudioFile,
} from '../../_lib/drive.js';
import {
  AUDIO_CACHE_CONTROL,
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
    // Expect /api/audio/<date>/<filename>
    if (segments.length >= 4 && segments[0] === 'api' && segments[1] === 'audio') {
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

  if (!filename || !isValidAudioFilename(filename)) {
    sendJson(
      res,
      400,
      { error: 'Invalid audio filename.' },
      NO_STORE_CACHE_CONTROL,
    );
    return;
  }

  const rawRangeHeader =
    typeof req.headers.range === 'string' && req.headers.range.trim().length > 0
      ? req.headers.range.trim()
      : undefined;

  try {
    const fileMeta = await resolveDayAudioFile(date, filename, false);
    if (!fileMeta) {
      sendJson(res, 404, { error: 'Audio not yet available.' }, NO_STORE_CACHE_CONTROL);
      return;
    }

    const contentType = getAudioContentType(filename, fileMeta.mimeType);
    let normalizedRangeHeader: string | undefined;
    let parsedRange: ReturnType<typeof parseByteRange> = null;

    if (rawRangeHeader) {
      if (fileMeta.size !== null) {
        parsedRange = parseByteRange(rawRangeHeader, fileMeta.size);
        if (!parsedRange) {
          res.statusCode = 416;
          res.setHeader('Accept-Ranges', 'bytes');
          res.setHeader('Content-Range', `bytes */${fileMeta.size}`);
          res.setHeader('Cache-Control', NO_STORE_CACHE_CONTROL);
          res.end();
          return;
        }
        normalizedRangeHeader = `bytes=${parsedRange.start}-${parsedRange.end}`;
      } else {
        normalizedRangeHeader = rawRangeHeader;
      }
    }

    if (req.method === 'HEAD') {
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', AUDIO_CACHE_CONTROL);
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (parsedRange && fileMeta.size !== null) {
        res.statusCode = 206;
        res.setHeader(
          'Content-Range',
          `bytes ${parsedRange.start}-${parsedRange.end}/${fileMeta.size}`,
        );
        res.setHeader('Content-Length', String(parsedRange.length));
      } else {
        res.statusCode = 200;
        if (fileMeta.size !== null) {
          res.setHeader('Content-Length', String(fileMeta.size));
        }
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
        (bypassCache) => resolveDayAudioFile(date, filename, bypassCache),
        'Audio not yet available.',
        {
          rangeHeader: normalizedRangeHeader,
          signal: abortController.signal,
        },
      );

      if (upstream.status === 416) {
        const upstreamContentRange = upstream.headers.get('content-range');
        res.statusCode = 416;
        res.setHeader('Accept-Ranges', 'bytes');
        if (upstreamContentRange) {
          res.setHeader('Content-Range', upstreamContentRange);
        } else if (file.size !== null) {
          res.setHeader('Content-Range', `bytes */${file.size}`);
        }
        res.setHeader('Cache-Control', NO_STORE_CACHE_CONTROL);
        res.end();
        return;
      }

      if (upstream.status !== 200 && upstream.status !== 206) {
        sendJson(
          res,
          502,
          { error: 'Unable to stream audio from Google Drive.' },
          NO_STORE_CACHE_CONTROL,
        );
        return;
      }

      const upstreamContentRange = upstream.headers.get('content-range');
      const upstreamContentLength = upstream.headers.get('content-length');
      const isPartial = upstream.status === 206;

      res.statusCode = isPartial ? 206 : 200;
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', AUDIO_CACHE_CONTROL);
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (isPartial) {
        if (upstreamContentRange) {
          res.setHeader('Content-Range', upstreamContentRange);
        } else if (parsedRange && file.size !== null) {
          res.setHeader(
            'Content-Range',
            `bytes ${parsedRange.start}-${parsedRange.end}/${file.size}`,
          );
        }
      }

      if (upstreamContentLength) {
        res.setHeader('Content-Length', upstreamContentLength);
      } else if (isPartial && parsedRange) {
        res.setHeader('Content-Length', String(parsedRange.length));
      } else if (!isPartial && file.size !== null) {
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
      sendJson(res, 404, { error: 'Audio not yet available.' }, NO_STORE_CACHE_CONTROL);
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
        { error: 'Unable to stream audio from Google Drive.' },
        NO_STORE_CACHE_CONTROL,
      );
      return;
    }
    sendJson(
      res,
      500,
      { error: 'Unexpected error streaming audio.' },
      NO_STORE_CACHE_CONTROL,
    );
  }
}
