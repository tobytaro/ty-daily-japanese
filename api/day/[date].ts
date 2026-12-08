import {
  DriveConfigError,
  DriveNotFoundError,
  DriveUpstreamError,
  downloadDriveJson,
  isValidDateSegment,
  resolveDayJsonFile,
} from '../_lib/drive.js';
import {
  NO_STORE_CACHE_CONTROL,
  getPathnameSegments,
  getQueryParam,
  jsonCacheControl,
  requestWantsFreshData,
  sendJson,
  sendMethodNotAllowed,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/http.js';

function extractDateParam(req: ApiRequest): string | null {
  const fromQuery = getQueryParam(req, 'date');
  if (fromQuery) return fromQuery;

  const segments = getPathnameSegments(req);
  // Expect /api/day/<date>
  if (segments.length >= 3 && segments[0] === 'api' && segments[1] === 'day') {
    return segments[2];
  }
  return null;
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendMethodNotAllowed(res, ['GET', 'HEAD']);
    return;
  }

  const date = extractDateParam(req);
  if (!date || !isValidDateSegment(date)) {
    sendJson(
      res,
      400,
      { error: 'Invalid date parameter. Expected YYYY-MM-DD.' },
      NO_STORE_CACHE_CONTROL,
    );
    return;
  }

  try {
    const fresh = requestWantsFreshData(req);
    const data = await downloadDriveJson<unknown>(
      fresh
        ? async () => resolveDayJsonFile(date, true)
        : (bypassCache) => resolveDayJsonFile(date, bypassCache),
      `Reading edition for ${date} was not found.`,
    );

    sendJson(res, 200, data, jsonCacheControl(req, res), req.method === 'HEAD');
  } catch (err) {
    if (err instanceof DriveNotFoundError) {
      sendJson(res, 404, { error: err.message }, NO_STORE_CACHE_CONTROL);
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
        { error: `Unable to read edition for ${date} from Google Drive.` },
        NO_STORE_CACHE_CONTROL,
      );
      return;
    }
    sendJson(
      res,
      500,
      { error: `Unexpected error loading edition for ${date}.` },
      NO_STORE_CACHE_CONTROL,
    );
  }
}
