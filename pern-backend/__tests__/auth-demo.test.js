process.env.DB_CONNECTION_TIMEOUT = '100';

/**
 * Demo-mode safety regression tests (F-01 remediation).
 *
 * Demo access is granted ONLY when ALL hold (server-side):
 *   1. DEMO_MODE === 'true' (explicit opt-in, never inferred from clients)
 *   2. NODE_ENV !== 'production'
 *   3. request originates from loopback (verified local environment)
 */

const request = require('supertest');
const express = require('express');

const auth = require('../auth');
const authRouter = require('../routes/auth');

const SAVED_ENV = {};
for (const key of ['DEMO_MODE', 'ENFORCE_AUTH', 'NODE_ENV']) SAVED_ENV[key] = process.env[key];

function setEnv(vars) {
  delete process.env.DEMO_MODE;
  delete process.env.ENFORCE_AUTH;
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

beforeEach(() => {
  setEnv({ NODE_ENV: 'test' });
});

afterAll(() => {
  for (const [k, v] of Object.entries(SAVED_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

function buildApp() {
  const app = express();
  app.use(express.json());
  app.get('/protected', auth.authenticateToken, (req, res) => {
    res.json({ sub: req.user.sub, role: req.user.role, demo: !!req.user.demo });
  });
  app.use('/api/auth', authRouter);
  return app;
}

describe('assertDemoConfigValid (startup fail-closed)', () => {
  it('throws when demo is enabled in production', () => {
    expect(() => auth.assertDemoConfigValid({ DEMO_MODE: 'true', NODE_ENV: 'production' }))
      .toThrow(/must not be enabled in production/);
  });

  it('passes when demo is disabled in production', () => {
    expect(() => auth.assertDemoConfigValid({ NODE_ENV: 'production' })).not.toThrow();
  });

  it('passes when demo is enabled outside production', () => {
    expect(() => auth.assertDemoConfigValid({ DEMO_MODE: 'true', NODE_ENV: 'development' })).not.toThrow();
  });

  it('passes when demo is unset', () => {
    expect(() => auth.assertDemoConfigValid({ NODE_ENV: 'development' })).not.toThrow();
  });
});

describe('isLoopbackIp', () => {
  it.each([
    ['127.0.0.1', true],
    ['::1', true],
    ['::ffff:127.0.0.1', true],
    ['localhost', true],
    ['  127.0.0.1  ', true],
  ])('treats %s as loopback', (ip, expected) => {
    expect(auth.isLoopbackIp(ip)).toBe(expected);
  });

  it.each([
    ['', false],
    [null, false],
    [undefined, false],
    ['203.0.113.5', false],
    ['10.0.0.1', false],
    ['192.168.1.10', false],
    ['::ffff:203.0.113.5', false],
    ['::', false],
  ])('rejects %s as non-loopback', (ip, expected) => {
    expect(auth.isLoopbackIp(ip)).toBe(expected);
  });
});

describe('isDemoMode', () => {
  it('is false by default (no opt-in)', () => {
    setEnv({ NODE_ENV: 'test' });
    expect(auth.isDemoMode()).toBe(false);
  });

  it('is true only with explicit opt-in outside production', () => {
    setEnv({ NODE_ENV: 'test', DEMO_MODE: 'true' });
    expect(auth.isDemoMode()).toBe(true);
  });

  it('is false in production even when requested', () => {
    setEnv({ NODE_ENV: 'production', DEMO_MODE: 'true' });
    expect(auth.isDemoMode()).toBe(false);
  });
});

describe('grantDemoIdentity', () => {
  const loopbackReq = (ip = '127.0.0.1') => ({ socket: { remoteAddress: ip }, headers: {} });

  it('returns null when demo is not opted in', () => {
    setEnv({ NODE_ENV: 'test' });
    expect(auth.grantDemoIdentity(loopbackReq())).toBeNull();
  });

  it('grants a labeled demo identity on loopback with opt-in', () => {
    setEnv({ NODE_ENV: 'test', DEMO_MODE: 'true' });
    const identity = auth.grantDemoIdentity(loopbackReq());
    expect(identity).toMatchObject({ sub: 'demo-user', demo: true });
    expect(identity.role).toBeDefined();
  });

  it('denies non-loopback origins even with opt-in', () => {
    setEnv({ NODE_ENV: 'test', DEMO_MODE: 'true' });
    expect(auth.grantDemoIdentity(loopbackReq('203.0.0.1'))).toBeNull();
    expect(auth.grantDemoIdentity(loopbackReq('192.168.1.5'))).toBeNull();
  });

  it('uses the socket address, never trust-proxy headers', () => {
    setEnv({ NODE_ENV: 'test', DEMO_MODE: 'true' });
    // Spoofed X-Forwarded-For claiming localhost must not grant access when
    // the real socket is remote.
    const spoofed = {
      socket: { remoteAddress: '203.0.0.1' },
      headers: { 'x-forwarded-for': '127.0.0.1' },
      ip: '127.0.0.1',
    };
    expect(auth.grantDemoIdentity(spoofed)).toBeNull();
  });
});

describe('HTTP demo enforcement', () => {
  it('rejects unauthenticated requests when demo is not opted in (no silent admin)', async () => {
    setEnv({ NODE_ENV: 'test' });
    const res = await request(buildApp()).get('/protected');
    expect(res.status).toBe(401);
  });

  it('grants demo identity on loopback with explicit opt-in', async () => {
    setEnv({ NODE_ENV: 'test', DEMO_MODE: 'true' });
    const res = await request(buildApp()).get('/protected');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ sub: 'demo-user', demo: true });
  });

  it('rejects even with opt-in when auth is enforced without a valid token', async () => {
    setEnv({ NODE_ENV: 'test', DEMO_MODE: 'true', ENFORCE_AUTH: 'true' });
    const res = await request(buildApp()).get('/protected');
    expect(res.status).toBe(401);
  });

  it('never honors client-controlled identity material', async () => {
    setEnv({ NODE_ENV: 'test', DEMO_MODE: 'true' });
    const res = await request(buildApp())
      .get('/protected?demo=true&role=admin')
      .set('X-User-Id', 'attacker')
      .set('X-Organization-Id', 'victim-org')
      .set('Authorization', 'Bearer garbage-token-value');
    // Demo may pass on loopback, but the identity must be the server's own.
    expect(res.body.sub).not.toBe('attacker');
    if (res.status === 200) {
      expect(res.body).toMatchObject({ sub: 'demo-user', demo: true });
    } else {
      expect(res.status).toBe(401);
    }
  });

  it('rejects garbage tokens when demo is off, even with spoof headers', async () => {
    setEnv({ NODE_ENV: 'test' });
    const res = await request(buildApp())
      .get('/protected')
      .set('X-User-Id', 'attacker')
      .set('Authorization', 'Bearer garbage-token-value');
    expect(res.status).toBe(401);
  });
});

describe('GET /api/auth/demo-status', () => {
  it('reports demoMode false by default', async () => {
    setEnv({ NODE_ENV: 'test' });
    const res = await request(buildApp()).get('/api/auth/demo-status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ demoMode: false });
  });

  it('reports demoMode true only with explicit opt-in', async () => {
    setEnv({ NODE_ENV: 'test', DEMO_MODE: 'true' });
    const res = await request(buildApp()).get('/api/auth/demo-status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ demoMode: true });
  });
});
