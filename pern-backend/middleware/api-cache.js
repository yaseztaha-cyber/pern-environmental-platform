/**
 * API response cache — Redis with in-memory fallback.
 * createApiCache(redisLib) exists for tests (dependency injection); the
 * default exports bind the real ../lib/redis module.
 */

const crypto = require('crypto');

// In-memory LRU fallback (500 entries max)
const MEM_CACHE_MAX = 500;

function createApiCache(redisLib) {
  const { getRedisClient, isRedisAvailable } = redisLib;
  const memCache = new Map();

  function memCacheGet(key) {
    const entry = memCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expires) { memCache.delete(key); return null; }
    return entry.value;
  }

  function memCacheSet(key, value, ttlMs) {
    if (memCache.size >= MEM_CACHE_MAX) {
      const oldest = memCache.keys().next().value;
      memCache.delete(oldest);
    }
    memCache.set(key, { value, expires: Date.now() + ttlMs });
  }

  function generateCacheKey(req) {
    const orgId = req.orgId || req.user?.organizationId || req.userId || 'anon';
    return `cache:${orgId}:${req.method}:${req.originalUrl}`;
  }

  function apiCache(ttlSeconds = 30) {
    return async (req, res, next) => {
      if (req.method !== 'GET') return next();

      const key = generateCacheKey(req);
      const ttlMs = ttlSeconds * 1000;

      // Try Redis first
      if (isRedisAvailable()) {
        try {
          const client = getRedisClient();
          const cached = await client.get(key);
          if (cached) {
            const data = JSON.parse(cached);
            res.setHeader('X-Cache', 'HIT');
            return res.json(data);
          }
        } catch (err) {
          // Redis unavailable, fall through to in-memory
        }
      }

      // Try in-memory
      const memHit = memCacheGet(key);
      if (memHit) {
        res.setHeader('X-Cache', 'HIT');
        return res.json(memHit);
      }

      // Cache miss — intercept res.json to cache the response
      res.setHeader('X-Cache', 'MISS');
      const originalJson = res.json.bind(res);
      res.json = (body) => {
        // Only successful responses are cacheable — caching 4xx/5xx would
        // serve stale errors for the whole TTL window.
        if (res.statusCode !== 200) {
          return originalJson(body);
        }

        const bodyStr = JSON.stringify(body);

        // Cache in Redis
        if (isRedisAvailable()) {
          getRedisClient().setex(key, ttlSeconds, bodyStr).catch(() => {});
        }

        // Cache in memory
        memCacheSet(key, body, ttlMs);

        // Add ETag
        const etag = '"' + crypto.createHash('md5').update(bodyStr).digest('hex') + '"';
        res.setHeader('ETag', etag);

        // Check If-None-Match
        if (req.headers['if-none-match'] === etag) {
          return res.status(304).end();
        }

        return originalJson(body);
      };

      next();
    };
  }

  // Cache invalidation helper. Keys are `cache:<orgId>:<method>:<url>`, so the
  // pattern (e.g. 'GET:/api/sensors') must be wildcarded on both sides when
  // matched against Redis — `keys('cache:GET:/api/sensors')` never matches a
  // real key. SCAN is bounded to avoid pathological loops on large keyspaces.
  const MAX_SCAN_ITERATIONS = 10;
  const SCAN_COUNT = 100;

  async function invalidateRedis(pattern) {
    const client = getRedisClient();
    const match = `cache:*:${pattern}*`;
    let cursor = '0';
    for (let i = 0; i < MAX_SCAN_ITERATIONS; i++) {
      const [next, keys] = await client.scan(cursor, 'MATCH', match, 'COUNT', SCAN_COUNT);
      if (keys.length > 0) await client.del(...keys);
      cursor = next;
      if (cursor === '0') break;
    }
  }

  function invalidateCache(pattern) {
    if (isRedisAvailable()) {
      invalidateRedis(pattern).catch(() => {});
    }
    // Also clear matching in-memory entries
    for (const key of memCache.keys()) {
      if (key.includes(pattern)) memCache.delete(key);
    }
  }

  return { apiCache, invalidateCache };
}

const defaultCache = createApiCache(require('../lib/redis'));

module.exports = {
  apiCache: defaultCache.apiCache,
  invalidateCache: defaultCache.invalidateCache,
  createApiCache,
};
