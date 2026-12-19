const { AUTH_COOKIE_NAME } = require('../utils/authTokens');

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function parseAllowedOrigins(rawClientUrl) {
  const value = rawClientUrl || 'http://localhost:5173';
  return String(value)
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function extractRequestOrigin(req) {
  const rawOrigin = req.headers?.origin;
  if (typeof rawOrigin === 'string' && rawOrigin.trim()) {
    return rawOrigin.trim().replace(/\/+$/, '');
  }

  const rawReferer = req.headers?.referer;
  if (typeof rawReferer === 'string' && rawReferer.trim()) {
    try {
      return new URL(rawReferer).origin.replace(/\/+$/, '');
    } catch {
      return 'INVALID_ORIGIN';
    }
  }

  return '';
}

function isBrowserStyleRequest(req) {
  const secFetchSite = String(req.headers?.['sec-fetch-site'] || '').trim();
  const secFetchDest = String(req.headers?.['sec-fetch-dest'] || '').trim();
  const userAgent = String(req.headers?.['user-agent'] || '');
  const contentType = String(req.headers?.['content-type'] || '').toLowerCase();

  const isHtmlFormContentType =
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data') ||
    contentType.includes('text/plain');

  // Note: Node built-in fetch (undici) sends sec-fetch-mode: cors with User-Agent: node,
  // so check browser-specific Sec-Fetch-Site / Sec-Fetch-Dest / Mozilla User-Agent / form MIME types.
  const hasBrowserHeaders =
    Boolean(secFetchSite) ||
    Boolean(secFetchDest) ||
    /^Mozilla\/5\.0/i.test(userAgent);

  return hasBrowserHeaders || isHtmlFormContentType;
}

/**
 * Validate Origin / Referer headers on state-changing API requests alongside CORS.
 * Rejects disallowed origins and missing Origin/Referer headers on cookie-authenticated
 * browser or HTML form requests, while preserving legitimate non-browser API clients.
 */
function createOriginValidationMiddleware(getAllowedOrigins) {
  return (req, res, next) => {
    if (!STATE_CHANGING_METHODS.has(req.method)) {
      return next();
    }

    const allowedOrigins = typeof getAllowedOrigins === 'function'
      ? getAllowedOrigins()
      : parseAllowedOrigins(process.env.CLIENT_URL);

    const requestOrigin = extractRequestOrigin(req);
    if (requestOrigin) {
      if (!allowedOrigins.includes(requestOrigin)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: request origin is not allowed',
        });
      }
      return next();
    }

    const hasSessionCookie = Boolean(req.cookies?.[AUTH_COOKIE_NAME]);
    const secFetchSite = String(req.headers?.['sec-fetch-site'] || '').trim().toLowerCase();

    if ((hasSessionCookie && isBrowserStyleRequest(req)) || secFetchSite === 'cross-site') {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: missing Origin or Referer header on browser request',
      });
    }

    return next();
  };
}

module.exports = {
  createOriginValidationMiddleware,
  extractRequestOrigin,
  isBrowserStyleRequest,
  parseAllowedOrigins,
};
