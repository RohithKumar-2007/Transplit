const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const AUTH_COOKIE_NAME = 'transplit_token';
const TOKEN_EXPIRES_IN = '7d';
const COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let devFallbackSecret = null;

/**
 * Resolve JWT signing secret safely. Production requires JWT_SECRET in environment variables.
 */
function getJwtSecret() {
  const configured = typeof process.env.JWT_SECRET === 'string' ? process.env.JWT_SECRET.trim() : '';
  if (configured.length >= 16) {
    return configured;
  }

  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
  if (isProd) {
    throw new Error('JWT_SECRET environment variable (at least 16 characters) is required in production');
  }

  if (!devFallbackSecret) {
    devFallbackSecret =
      configured ||
      crypto.createHash('sha256').update(`transplit-local-dev-${process.cwd()}`).digest('hex');
  }
  return devFallbackSecret;
}

/**
 * Determine HTTP-only cookie attributes appropriate for localhost HTTP vs Render/Vercel HTTPS.
 */
function getAuthCookieOptions() {
  const isCrossSiteHttps =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.RENDER) ||
    String(process.env.CLIENT_URL || '').startsWith('https://');

  return {
    httpOnly: true,
    secure: isCrossSiteHttps,
    sameSite: isCrossSiteHttps ? 'none' : 'lax',
    path: '/',
    maxAge: COOKIE_MAX_AGE_MS,
  };
}

function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      tokenVersion: Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0,
    },
    getJwtSecret(),
    { expiresIn: TOKEN_EXPIRES_IN }
  );
}

function verifyAuthToken(token, { ignoreExpiration = false } = {}) {
  return jwt.verify(token, getJwtSecret(), { ignoreExpiration });
}

function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
}

function clearAuthCookie(res) {
  const { maxAge, ...clearOpts } = getAuthCookieOptions();
  res.clearCookie(AUTH_COOKIE_NAME, clearOpts);
}

module.exports = {
  AUTH_COOKIE_NAME,
  clearAuthCookie,
  getAuthCookieOptions,
  getJwtSecret,
  setAuthCookie,
  signAuthToken,
  verifyAuthToken,
};
