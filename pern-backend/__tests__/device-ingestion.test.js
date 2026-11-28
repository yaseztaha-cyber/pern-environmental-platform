/**
 * Readings ingestion endpoint tests — POST /api/readings
 *
 * Covers the canonical device telemetry contract consumed by the ESP32
 * firmware: device authentication via X-Api-Key, payload validation,
 * sequence de-duplication, timestamp handling, and response schema.
 *
 * Runs against an isolated express app with only the readings router
 * mounted, so no real database, MQTT, or WebSocket is required.
 */

const request = require('supertest');
const express = require('express');
const readingsRouter = require('../routes/readings');

// Scoped to this suite so other test files that unset device enforcement are
// not affected by module-level env mutation.
const SAVED_ENV = {
  ENFORCE_DEVICE_AUTH: process.env.ENFORCE_DEVICE_AUTH,
  DEVICE_API_KEYS: process.env.DEVICE_API_KEYS,
};

function buildApp(ingestReading) {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '100kb' }));
  app.set('ingestReading', ingestReading || defaultIngestReading);
  app.set('sensorReadings', []);
  app.set('transportStats', { http: {}, mqtt: {}, ws: {}, adapter: {} });
  app.use('/api/readings', readingsRouter);
  return app;
}

// Minimal stand-in mirroring lib/sensor-validation semantics:
// null / non-number / non-finite-string are rejected, never coerced to 0.
async function defaultIngestReading(reading) {
  const accepted = {};
  const rejected = {};
  for (const [k, raw] of Object.entries(reading.sensors || {})) {
    let v = raw;
    if (typeof v === 'string') {
      const trimmed = v.trim();
      if (trimmed === '') { rejected[k] = 'empty string'; continue; }
      v = Number(trimmed);
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      rejected[k] = 'not a finite number';
      continue;
    }
    accepted[k] = v;
  }
  if (Object.keys(accepted).length === 0) {
    return { stored: false, accepted: 0, rejected, reason: 'no valid sensor values' };
  }
  return { stored: true, accepted: Object.keys(accepted).length, rejected };
}

const VALID_KEY = 'test-device-key-abc123';
const DEVICE_ID = 'pern-esp32-01';

function validBody(overrides = {}) {
  return {
    device_id: DEVICE_ID,
    seq: 1,
    timestamp: Date.now(),
    sensors: { tmp: 24.5, hum: 55.0 },
    source: 'esp32-http',
    provenance: 'measured',
    ...overrides,
  };
}

describe('POST /api/readings — device ingestion contract', () => {
  beforeEach(() => {
    process.env.ENFORCE_DEVICE_AUTH = 'true';
    process.env.DEVICE_API_KEYS = 'test-device-key-abc123';
    // The per-device sequence guard is process-scoped; reset it so each test
    // starts from a clean sequence baseline.
    readingsRouter.lastSeqByDevice.clear();
  });

  afterEach(() => {
    readingsRouter.lastSeqByDevice.clear();
    require('../middleware/rate-limiter').__resetInMemoryWindows();
    require('../middleware/brute-force').__resetAttempts();
    for (const [k, v] of Object.entries(SAVED_ENV)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('rejects requests without an X-Api-Key header (401)', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/readings')
      .set('X-Device-Id', DEVICE_ID)
      .send(validBody());
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/X-Api-Key/);
  });

  it('rejects requests with an invalid X-Api-Key (401)', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/readings')
      .set('X-Api-Key', 'wrong-key')
      .set('X-Device-Id', DEVICE_ID)
      .send(validBody());
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Invalid API key/);
  });

  it('accepts a valid authenticated reading (200)', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/readings')
      .set('X-Api-Key', VALID_KEY)
      .set('X-Device-Id', DEVICE_ID)
      .send(validBody());
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.accepted).toBe(true);
    expect(res.body.device).toBe(DEVICE_ID);
    expect(typeof res.body.count).toBe('number');
  });

  it('rejects empty sensors object (400)', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/readings')
      .set('X-Api-Key', VALID_KEY)
      .set('X-Device-Id', DEVICE_ID)
      .send({ ...validBody(), sensors: {} });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects non-finite sensor values instead of coercing to 0 (400)', async () => {
    const app = buildApp();
    const res = await request(app)
      .post('/api/readings')
      .set('X-Api-Key', VALID_KEY)
      .set('X-Device-Id', DEVICE_ID)
      .send({ ...validBody(), sensors: { tmp: null, hum: 'not-a-number' } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('accepts a reading where only some sensors are valid (200)', async () => {
    const ingest = vi.fn(defaultIngestReading);
    const app = buildApp(ingest);
    const res = await request(app)
      .post('/api/readings')
      .set('X-Api-Key', VALID_KEY)
      .set('X-Device-Id', DEVICE_ID)
      .send({ ...validBody(), sensors: { tmp: 24, pm25: null } });
    expect(res.status).toBe(200);
    expect(ingest).toHaveBeenCalledTimes(1);
  });

  it('acknowledges duplicate sequence without storing (duplicate:true)', async () => {
    const app = buildApp();
    const body = validBody({ seq: 1000 });
    await request(app)
      .post('/api/readings')
      .set('X-Api-Key', VALID_KEY)
      .set('X-Device-Id', DEVICE_ID)
      .send(body);
    const res = await request(app)
      .post('/api/readings')
      .set('X-Api-Key', VALID_KEY)
      .set('X-Device-Id', DEVICE_ID)
      .send(body);
    expect(res.status).toBe(200);
    expect(res.body.duplicate).toBe(true);
    expect(res.body.accepted).toBe(true);
  });

  it('accepts a newer sequence after a duplicate (monotonic)', async () => {
    const app = buildApp();
    await request(app)
      .post('/api/readings')
      .set('X-Api-Key', VALID_KEY)
      .set('X-Device-Id', DEVICE_ID)
      .send(validBody({ seq: 2000 }));
    const res = await request(app)
      .post('/api/readings')
      .set('X-Api-Key', VALID_KEY)
      .set('X-Device-Id', DEVICE_ID)
      .send(validBody({ seq: 2001 }));
    expect(res.status).toBe(200);
    expect(res.body.duplicate).toBeUndefined();
    expect(res.body.success).toBe(true);
  });

  it('derives device id from X-Device-Id header when body omits it', async () => {
    const app = buildApp();
    const { device_id, ...rest } = validBody();
    const res = await request(app)
      .post('/api/readings')
      .set('X-Api-Key', VALID_KEY)
      .set('X-Device-Id', DEVICE_ID)
      .send(rest);
    expect(res.status).toBe(200);
    expect(res.body.device).toBe(DEVICE_ID);
  });

  it('does not require a timestamp (server-stamped when absent)', async () => {
    const app = buildApp();
    const { timestamp, ...rest } = validBody();
    const res = await request(app)
      .post('/api/readings')
      .set('X-Api-Key', VALID_KEY)
      .set('X-Device-Id', DEVICE_ID)
      .send(rest);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('applies the per-minute write rate limiter', async () => {
    const app = buildApp();
    // Unique forwarded IP keeps this test's shared Redis/in-memory rate-limit
    // bucket separate from every other suite.
    const ip = '203.0.113.250';
    let rateLimited = false;
    for (let i = 0; i < 121; i++) {
      const res = await request(app)
        .post('/api/readings')
        .set('X-Forwarded-For', ip)
        .set('X-Api-Key', VALID_KEY)
        .set('X-Device-Id', DEVICE_ID)
        .send(validBody({ seq: 3000 + i }));
      if (res.status === 429) rateLimited = true;
    }
    expect(rateLimited).toBe(true);
  }, 45000);
});
