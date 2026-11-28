/**
 * F1 regression: with ENFORCE_AUTH=true the /api auth gate must keep the
 * public health probe reachable (it is declared "no auth" and k8s/LB probes
 * cannot present a JWT), while every other /api path stays authenticated.
 *
 * Mirrors the real server.js order: gate mounted at '/api' BEFORE the route
 * handlers (which declare absolute paths and are mounted at root).
 */

process.env.ENFORCE_AUTH = 'true';

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { _JWT_SECRET: JWT_SECRET } = require('../auth');
const { createApiAuthGate, createPublicPathBypass } = require('../middleware/api-auth-gate');
const { resolveTenant } = require('../middleware/tenant');

const PUBLIC_API_PATHS = ['/api/health'];

function buildApp() {
  const app = express();
  app.use('/api', createApiAuthGate(PUBLIC_API_PATHS));
  app.use('/api', createPublicPathBypass(PUBLIC_API_PATHS, resolveTenant));
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/api/protected', (req, res) => res.json({ ok: true, user: req.userId, org: req.orgId }));
  return app;
}

describe('API auth gate (ENFORCE_AUTH=true)', () => {
  const app = buildApp();

  it('serves /api/health without a token (probe reachable)', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('rejects protected /api routes without a token', async () => {
    const res = await request(app).get('/api/protected');
    expect(res.status).toBe(401);
  });

  it('serves protected /api routes with a valid token', async () => {
    const token = jwt.sign({ sub: 'gate-test-user', role: 'admin', organization_id: 'org-gate' }, JWT_SECRET, { expiresIn: '15m' });
    const res = await request(app).get('/api/protected').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toBe('gate-test-user');
    expect(res.body.org).toBe('org-gate');
  });

  it('ignores the query string when matching the public allowlist', async () => {
    const res = await request(app).get('/api/health?verbose=1');
    expect(res.status).toBe(200);
  });

  it('tenant resolution alone rejects the token-less probe (bypass is load-bearing)', async () => {
    const bare = express();
    bare.get('/api/health', resolveTenant, (req, res) => res.json({ status: 'ok' }));
    const res = await request(bare).get('/api/health');
    expect(res.status).toBe(403);
  });
});
