/**
 * System mount test — ./routes/system must be mounted exactly once (root
 * mount in server.js) so /health/live, /metrics and /api/health each
 * resolve to a single handler with 200.
 */
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const express = require('express');

const systemRouter = require('../routes/system');

function buildApp() {
  const app = express();
  app.set('sensorReadings', []);
  app.set('transportStats', { http: {}, mqtt: {}, ws: {}, adapter: {} });
  app.set('mqttClient', null);
  // Mirror server.js: single root mount only.
  app.use(systemRouter);
  return app;
}

describe('system router mounts', () => {
  it('server.js keeps only the root mount of ./routes/system', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    expect(src).toContain("app.use(require('./routes/system'))");
    for (const prefixed of [
      "app.use('/api/health'",
      "app.use('/api/benchmark'",
      "app.use('/api/live'",
      "app.use('/api/audit-logs'",
      "app.use('/api/security'",
    ]) {
      expect(src).not.toContain(prefixed);
    }
  });

  it('declares /health/live, /metrics and /api/health exactly once each', () => {
    const paths = systemRouter.stack
      .filter((l) => l.route && l.route.path)
      .map((l) => `${Object.keys(l.route.methods).join(',')}:${l.route.path}`);
    const count = (p) => paths.filter((x) => x.endsWith(`:${p}`)).length;
    expect(count('/health/live')).toBe(1);
    expect(count('/metrics')).toBe(1);
    expect(count('/api/health')).toBe(1);
  });

  it('GET /health/live → 200', async () => {
    const res = await request(buildApp()).get('/health/live');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('alive');
  });

  it('GET /metrics → 200', async () => {
    const res = await request(buildApp()).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toContain('pern_uptime_seconds');
  });

  it('GET /api/health → 200', async () => {
    const res = await request(buildApp()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});
