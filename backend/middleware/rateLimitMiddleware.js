const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS_PER_PAIR = 5;
const MAX_FAILED_ATTEMPTS_PER_IP = 25;
const PRUNE_THRESHOLD = 200;

const attemptBuckets = new Map();

function getClientIp(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown').trim();
}

function getNormalizedEmail(req) {
  return typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
}

/**
 * Remove expired rate-limit entries so long-running single instances stay memory-bounded.
 */
function pruneExpiredBuckets(now = Date.now()) {
  let removed = 0;
  for (const [key, entry] of attemptBuckets.entries()) {
    if (!entry || now - entry.windowStart >= WINDOW_MS) {
      attemptBuckets.delete(key);
      removed += 1;
    }
  }
  return removed;
}

function getBucketRecord(key, now) {
  if (attemptBuckets.size >= PRUNE_THRESHOLD) {
    pruneExpiredBuckets(now);
  }
  const existing = attemptBuckets.get(key);
  if (!existing || now - existing.windowStart >= WINDOW_MS) {
    const fresh = { count: 0, windowStart: now };
    attemptBuckets.set(key, fresh);
    return fresh;
  }
  return existing;
}

/**
 * Block excessive repeated login attempts with HTTP 429 and Retry-After header.
 */
function loginRateLimiter(req, res, next) {
  const now = Date.now();
  const ip = getClientIp(req);
  const email = getNormalizedEmail(req);

  const ipBucket = getBucketRecord(`ip:${ip}`, now);
  const pairBucket = email ? getBucketRecord(`pair:${ip}:${email}`, now) : null;

  const isIpBlocked = ipBucket.count >= MAX_FAILED_ATTEMPTS_PER_IP;
  const isPairBlocked = pairBucket && pairBucket.count >= MAX_FAILED_ATTEMPTS_PER_PAIR;

  if (isIpBlocked || isPairBlocked) {
    const activeBucket = isPairBlocked ? pairBucket : ipBucket;
    const retrySeconds = Math.max(1, Math.ceil((WINDOW_MS - (now - activeBucket.windowStart)) / 1000));
    res.set('Retry-After', String(retrySeconds));
    return res.status(429).json({
      success: false,
      message: 'Too many failed login attempts. Please wait a few minutes and try again.',
    });
  }

  return next();
}

function recordFailedLoginAttempt(req) {
  const now = Date.now();
  const ip = getClientIp(req);
  const email = getNormalizedEmail(req);

  const ipBucket = getBucketRecord(`ip:${ip}`, now);
  ipBucket.count += 1;

  if (email) {
    const pairBucket = getBucketRecord(`pair:${ip}:${email}`, now);
    pairBucket.count += 1;
  }
}

function clearFailedLoginAttempts(req) {
  const ip = getClientIp(req);
  const email = getNormalizedEmail(req);
  if (email) {
    attemptBuckets.delete(`pair:${ip}:${email}`);
  }
}

function resetRateLimitStore() {
  attemptBuckets.clear();
}

function getRateLimitStoreSize() {
  return attemptBuckets.size;
}

module.exports = {
  MAX_FAILED_ATTEMPTS_PER_PAIR,
  WINDOW_MS,
  clearFailedLoginAttempts,
  getRateLimitStoreSize,
  loginRateLimiter,
  pruneExpiredBuckets,
  recordFailedLoginAttempt,
  resetRateLimitStore,
};
