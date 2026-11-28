/**
 * Validate-schemas test — every write route carrying a Zod schema must
 * reject invalid payloads with 400 (and the canonical validation shape).
 */
const request = require('supertest');
const express = require('express');

const db = require('../db');
const deviceRoutes = require('../routes/devices');
const thresholdRoutes = require('../routes/thresholds');
const webhookRoutes = require('../routes/webhooks');
const userRoutes = require('../routes/users');
const retentionRoutes = require('../routes/data-retention');
const alertRoutes = require('../routes/alerts');

function buildApp(mount, router) {
  const app = express();
  app.use(express.json());
  // Stub auth context: admin user + tenant org so requireRole/tenant
  // gates pass and only schema validation is exercised.
  app.use((req, _res, next) => {
    req.user = { sub: 'test-admin', role: 'admin' };
    req.userId = 'test-admin';
    req.orgId = 'test-org';
    next();
  });
  app.use(mount, router);
  return app;
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(db, 'upsertDevice').mockResolvedValue({});
  vi.spyOn(db, 'getDeviceMetadata').mockResolvedValue(null);
  vi.spyOn(db, 'upsertDeviceMetadata').mockResolvedValue({});
  vi.spyOn(db, 'saveThreshold').mockResolvedValue({});
  vi.spyOn(db, 'acknowledgeAlert').mockResolvedValue({});
  vi.spyOn(db, 'acknowledgeAlertHistory').mockResolvedValue({});
});

describe('Zod schema rollout', () => {
  it('PUT /api/devices/:id rejects non-object-coercible body (array) with 400', async () => {
    const app = buildApp('/api/devices', deviceRoutes);
    const res = await request(app).put('/api/devices/d1').send([1, 2, 3]);
    expect(res.status).toBe(400);
  });

  it('PUT /api/devices/:id/location rejects missing lat/lng with 400', async () => {
    const app = buildApp('/api/devices', deviceRoutes);
    const res = await request(app).put('/api/devices/d1/location').send({});
    expect(res.status).toBe(400);
  });

  it('PUT /api/devices/:id/location rejects non-numeric lat with 400', async () => {
    const app = buildApp('/api/devices', deviceRoutes);
    const res = await request(app).put('/api/devices/d1/location').send({ lat: 'far', lng: 31 });
    expect(res.status).toBe(400);
  });

  it('POST /api/devices/:id/actuator rejects missing actuator with 400', async () => {
    const app = buildApp('/api/devices', deviceRoutes);
    const res = await request(app).post('/api/devices/d1/actuator').send({ command: 'on' });
    expect(res.status).toBe(400);
  });

  it('POST /api/devices/:id/ota rejects missing firmware with 400', async () => {
    const app = buildApp('/api/devices', deviceRoutes);
    const res = await request(app).post('/api/devices/d1/ota').send({});
    expect(res.status).toBe(400);
  });

  it('POST /api/thresholds rejects missing sensor with 400', async () => {
    const app = buildApp('/api/thresholds', thresholdRoutes);
    const res = await request(app).post('/api/thresholds').send({ min: 1 });
    expect(res.status).toBe(400);
  });

  it('POST /api/webhooks rejects missing url with 400', async () => {
    const app = buildApp('/api/webhooks', webhookRoutes);
    const res = await request(app).post('/api/webhooks').send({});
    expect(res.status).toBe(400);
  });

  it('POST /api/webhooks rejects invalid url with 400', async () => {
    const app = buildApp('/api/webhooks', webhookRoutes);
    const res = await request(app).post('/api/webhooks').send({ url: 'not-a-url' });
    expect(res.status).toBe(400);
  });

  it('POST /api/users rejects invalid email with 400', async () => {
    const app = buildApp('/api/users', userRoutes);
    const res = await request(app).post('/api/users').send({ id: 'u1', email: 'bad' });
    expect(res.status).toBe(400);
  });

  it('POST /api/data-retention rejects missing table_name with 400', async () => {
    const app = buildApp('/api/data-retention', retentionRoutes);
    const res = await request(app).post('/api/data-retention').send({ retention_days: 30 });
    expect(res.status).toBe(400);
  });

  it('POST /api/data-retention rejects non-positive retention_days with 400', async () => {
    const app = buildApp('/api/data-retention', retentionRoutes);
    const res = await request(app).post('/api/data-retention').send({ table_name: 'sensor_readings', retention_days: -5 });
    expect(res.status).toBe(400);
  });

  it('POST /api/alerts/:id/acknowledge accepts empty body (permissive schema)', async () => {
    const app = buildApp('/api/alerts', alertRoutes);
    const res = await request(app).post('/api/alerts/1/acknowledge').send({});
    expect(res.status).toBe(200);
  });
});
