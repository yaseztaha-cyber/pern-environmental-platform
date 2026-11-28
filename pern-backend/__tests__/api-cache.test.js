/**
 * api-cache middleware tests — 200-only caching, memory + Redis invalidation.
 * Regression coverage for: caching error responses, and the Redis
 * invalidation pattern that never matched real `cache:<org>:...` keys.
 */

const express = require('express');
const request = require('supertest');
const { createApiCache } = require('../middleware/api-cache');

function memoryRedis() {
  return { isRedisAvailable: () => false, getRedisClient: () => null };
}

function makeApp(apiCache, status, payload) {
  let hits = 0;
  const app = express();
  app.get('/api/sensors', apiCache(30), (req, res) => {
    hits++;
    res.status(status).json(payload);
  });
  app.hits = () => hits;
  return app;
}

describe('apiCache middleware (memory)', () => {
  let apiCache, invalidateCache;

  beforeEach(() => {
    ({ apiCache, invalidateCache } = createApiCache(memoryRedis()));
  });

  it('serves a second GET from the cache with X-Cache HIT', async () => {
    const app = makeApp(apiCache, 200, { ok: true, n: 1 });
    const first = await request(app).get('/api/sensors');
    const second = await request(app).get('/api/sensors');
    expect(first.headers['x-cache']).toBe('MISS');
    expect(second.headers['x-cache']).toBe('HIT');
    expect(app.hits()).toBe(1);
  });

  it('does not cache non-200 responses', async () => {
    const app = makeApp(apiCache, 500, { error: 'boom' });
    await request(app).get('/api/sensors');
    const second = await request(app).get('/api/sensors');
    expect(second.headers['x-cache']).toBe('MISS');
    expect(app.hits()).toBe(2);
  });

  it('invalidateCache clears matching in-memory entries', async () => {
    const app = makeApp(apiCache, 200, { ok: true });
    await request(app).get('/api/sensors');
    invalidateCache('GET:/api/sensors');
    const after = await request(app).get('/api/sensors');
    expect(after.headers['x-cache']).toBe('MISS');
    expect(app.hits()).toBe(2);
  });
});

describe('apiCache middleware (Redis)', () => {
  it('serves a Redis hit without invoking the handler', async () => {
    const client = { get: vi.fn().mockResolvedValue(JSON.stringify({ from: 'redis' })) };
    const { apiCache } = createApiCache({ isRedisAvailable: () => true, getRedisClient: () => client });
    const app = makeApp(apiCache, 200, { ok: true });
    const res = await request(app).get('/api/sensors');
    expect(res.headers['x-cache']).toBe('HIT');
    expect(res.body.from).toBe('redis');
    expect(app.hits()).toBe(0);
  });

  it('scans with a wildcarded key pattern and deletes matches', async () => {
    const scan = vi.fn().mockResolvedValueOnce(['0', ['cache:org1:GET:/api/sensors']]);
    const del = vi.fn().mockResolvedValue(1);
    const { invalidateCache } = createApiCache({
      isRedisAvailable: () => true,
      getRedisClient: () => ({ scan, del }),
    });

    invalidateCache('GET:/api/sensors');

    await vi.waitFor(() => expect(del).toHaveBeenCalled());
    expect(scan).toHaveBeenCalledWith('0', 'MATCH', 'cache:*:GET:/api/sensors*', 'COUNT', 100);
    expect(del).toHaveBeenCalledWith('cache:org1:GET:/api/sensors');
  });
});
