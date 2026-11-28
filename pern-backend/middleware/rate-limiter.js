/**
 * Rate Limiter Middleware
 *
 * Sliding-window implementation with per-store configuration.
 * Uses Redis INCR+EXPIRE for shared counters when Redis is available,
 * otherwise falls back to in-memory Map.
 */

const { getRedisClient, isRedisAvailable } = require('../lib/redis');
const logger = require('../utils/logger');
const { sendError } = require('./error-handler');

/** F-16: rate limits respond with the canonical error envelope. */
function sendRateLimited(res, retryAfter) {
  return sendError(res, Object.assign(
    new Error('Too many requests. Please wait before trying again.'),
    { code: 'RATE_LIMITED', details: { retryAfter } },
  ), 429);
}

const allStores = [];
const inMemoryWindows = new Map();

function createRateLimiter(windowMs = 60000, maxRequests = 30) {
  const meta = { windowMs, maxRequests };
  allStores.push({ meta });

  return (req, res, next) => {
    const ip = req.ip || req.connection.remoteAddress;
    // Bucket is per (ip, window, limit): limiters with different budgets must
    // not share a counter, otherwise traffic on one endpoint exhausts the
    // quota of every other endpoint using the same window.
    const windowKey = `ratelimit:${ip}:${windowMs}:${maxRequests}`;
    const windowSec = Math.ceil(windowMs / 1000);

    if (isRedisAvailable()) {
      const redis = getRedisClient();
      redis.multi()
        .incr(windowKey)
        .pttl(windowKey)
        .exec()
        .then((results) => {
          if (!results || results.some(r => r[0])) {
            throw new Error('Redis multi failed');
          }
          const count = Number(results[0][1]) || 0;
          const remainingTtl = Number(results[1][1]);

          if (remainingTtl === -1) {
            redis.expire(windowKey, windowSec).catch(() => {});
          }

          if (count > maxRequests) {
            const retryAfter = remainingTtl > 0 ? Math.ceil(remainingTtl / 1000) : windowSec;
            res.setHeader('Retry-After', retryAfter);
            res.setHeader('X-RateLimit-Limit', maxRequests);
            res.setHeader('X-RateLimit-Remaining', 0);
            res.setHeader('X-RateLimit-Reset', Math.ceil(Date.now() / 1000) + retryAfter);
            return sendRateLimited(res, retryAfter);
          }

          res.setHeader('X-RateLimit-Limit', maxRequests);
          res.setHeader('X-RateLimit-Remaining', maxRequests - count);
          res.setHeader('X-RateLimit-Reset', Math.ceil(Date.now() / 1000) + windowSec);
          next();
        })
        .catch(() => {
          handleInMemory(windowKey, windowMs, maxRequests, windowSec, ip, res, next);
        });
    } else {
      handleInMemory(windowKey, windowMs, maxRequests, windowSec, ip, res, next);
    }
  };
}

function handleInMemory(windowKey, windowMs, maxRequests, windowSec, ip, res, next) {
  const now = Date.now();
  const storeKey = windowKey;

  if (!inMemoryWindows.has(storeKey)) {
    inMemoryWindows.set(storeKey, []);
  }

  const requests = inMemoryWindows.get(storeKey);
  const validRequests = requests.filter(time => now - time < windowMs);

  if (validRequests.length >= maxRequests) {
    inMemoryWindows.set(storeKey, validRequests);
    const retryAfter = Math.ceil((validRequests[0] + windowMs - now) / 1000);
    res.setHeader('Retry-After', retryAfter);
    res.setHeader('X-RateLimit-Limit', maxRequests);
    res.setHeader('X-RateLimit-Remaining', 0);
    res.setHeader('X-RateLimit-Reset', Math.ceil((validRequests[0] + windowMs) / 1000));
    return sendRateLimited(res, retryAfter);
  }

  validRequests.push(now);
  inMemoryWindows.set(storeKey, validRequests);

  res.setHeader('X-RateLimit-Limit', maxRequests);
  res.setHeader('X-RateLimit-Remaining', maxRequests - validRequests.length);
  res.setHeader('X-RateLimit-Reset', Math.ceil((validRequests[0] + windowMs) / 1000));
  next();
}

// Cleanup stale in-memory entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, requests] of inMemoryWindows) {
    const windowMs = Number(key.split(':').pop()) || 60000;
    const valid = requests.filter(t => now - t < windowMs);
    if (valid.length === 0) {
      inMemoryWindows.delete(key);
    } else {
      inMemoryWindows.set(key, valid);
    }
  }
}, 120000).unref();

module.exports = createRateLimiter;
// Test-only hook: clears in-memory counters so a rate-limit test cannot
// exhaust the shared bucket for unrelated suites in the same process.
module.exports.__resetInMemoryWindows = () => inMemoryWindows.clear();
