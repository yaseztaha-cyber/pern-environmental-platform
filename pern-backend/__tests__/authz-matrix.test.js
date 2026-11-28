process.env.DB_CONNECTION_TIMEOUT = '100';

process.env.DB_CONNECTION_TIMEOUT = '100';

/**
 * Authorization matrix regression tests (F-02/F-04 remediation).
 *
 * Policy under test (server-side, see middleware/rbac.js header):
 *   admin      — full access
 *   supervisor — oversight: alerts, reports, automation, keys, dashboards
 *   researcher — data science reads + EHI writes
 *   operator   — fleet ops: devices, firmware, actuators, automation
 *   viewer     — read-only
 * Reads are open to any authenticated identity; writes name explicit roles.
 * Tenant checks use server-resolved req.orgId; JWT organization_id wins over
 * client headers (tenant.js). Ownership uses JWT sub (never X-User-Id).
 */

const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');

const { _JWT_SECRET: JWT_SECRET } = require('../auth');
const db = require('../db');

function authedApp(router, mount, role, sub = 'user-1', orgId = 'org-a') {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { sub, role, organization_id: orgId };
    req.userId = sub;
    req.orgId = orgId;
    next();
  });
  app.use(mount, router);
  return app;
}

function signedToken(sub, role, organization_id = 'org-a') {
  return jwt.sign({ sub, role, organization_id }, JWT_SECRET, { expiresIn: '15m' });
}

beforeEach(() => {
  delete process.env.DEMO_MODE;
  delete process.env.ENFORCE_AUTH;
  delete process.env.ENFORCE_DEVICE_AUTH;
  vi.restoreAllMocks();
});

describe('rate-limiter bucket isolation', () => {
  const createRateLimiter = require('../middleware/rate-limiter');

  function probe(limiter, ip = '9.9.9.9') {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn(), setHeader: vi.fn() };
    let passed = false;
    limiter({ ip, headers: {}, connection: {} }, res, () => { passed = true; });
    return { passed, res };
  }

  it('limiters with different budgets do not share counters', () => {
    const strict = createRateLimiter(60000, 2);
    const lax = createRateLimiter(60000, 1000);
    // Exhaust the strict budget…
    expect(probe(strict).passed).toBe(true);
    expect(probe(strict).passed).toBe(true);
    expect(probe(strict).passed).toBe(false);
    // …without affecting the independent limiter on the same window.
    expect(probe(lax).passed).toBe(true);
  });
});

describe('devices fleet gates', () => {
  const devicesRouter = require('../routes/devices');

  beforeEach(() => {
    vi.spyOn(db, 'upsertDevice').mockResolvedValue({});
    vi.spyOn(db, 'deleteDevice').mockResolvedValue({});
  });

  it('viewer cannot create devices (403)', async () => {
    const res = await request(authedApp(devicesRouter, '/api/devices', 'viewer'))
      .post('/api/devices')
      .send({ id: 'd1', name: 'D1', type: 'ESP32' });
    expect(res.status).toBe(403);
    expect(db.upsertDevice).not.toHaveBeenCalled();
  });

  it('operator can create devices', async () => {
    const res = await request(authedApp(devicesRouter, '/api/devices', 'operator'))
      .post('/api/devices')
      .send({ id: 'd1', name: 'D1', type: 'ESP32' });
    expect(res.status).toBe(200);
    expect(db.upsertDevice).toHaveBeenCalled();
  });

  it('viewer cannot delete devices (403)', async () => {
    const res = await request(authedApp(devicesRouter, '/api/devices', 'viewer'))
      .delete('/api/devices/d1');
    expect(res.status).toBe(403);
    expect(db.deleteDevice).not.toHaveBeenCalled();
  });

  it('viewer cannot push OTA (403)', async () => {
    const res = await request(authedApp(devicesRouter, '/api/devices', 'viewer'))
      .post('/api/devices/d1/ota')
      .send({ firmware: 'aGVsbG8=' });
    expect(res.status).toBe(403);
  });

  it('viewer cannot issue device API keys (403)', async () => {
    const res = await request(authedApp(devicesRouter, '/api/devices', 'viewer'))
      .post('/api/devices/d1/api-key')
      .send({});
    expect(res.status).toBe(403);
  });
});

describe('actuator command gate', () => {
  const actuatorsRouter = require('../routes/actuators');

  beforeEach(() => {
    vi.spyOn(db, 'logActuatorCommand').mockResolvedValue({});
  });

  it('viewer cannot send actuator commands (403)', async () => {
    const res = await request(authedApp(actuatorsRouter, '/api/actuators', 'viewer'))
      .post('/api/actuators/command')
      .send({ deviceId: 'd1', actuator: 'fan', command: 'on' });
    expect(res.status).toBe(403);
  });

  it('operator passes the role gate (honest offline message, not auth failure)', async () => {
    const res = await request(authedApp(actuatorsRouter, '/api/actuators', 'operator'))
      .post('/api/actuators/command')
      .send({ deviceId: 'd1', actuator: 'fan', command: 'on' });
    // No MQTT client in test app → 200 with offline warning proves the role
    // gate passed (a role failure would be 403).
    expect(res.status).toBe(200);
    expect(res.body.warning).toMatch(/offline/i);
  });
});

describe('alerts rules + ehi gates', () => {
  const alertsRouter = require('../routes/alerts');
  const ehiRouter = require('../routes/ehi');

  beforeEach(() => {
    vi.spyOn(db, 'saveAlertRule').mockResolvedValue({});
    vi.spyOn(db, 'saveEHIHistory').mockResolvedValue({});
  });

  it('viewer cannot create alert rules (403)', async () => {
    const res = await request(authedApp(alertsRouter, '/api/alerts', 'viewer'))
      .post('/api/alerts/rules')
      .send({ name: 'r', sensor: 'tmp', operator: '>', threshold: 30 });
    expect(res.status).toBe(403);
  });

  it('viewer cannot write EHI history (403)', async () => {
    const res = await request(authedApp(ehiRouter, '/api/ehi-history', 'viewer'))
      .post('/api/ehi-history')
      .send({ ehi: 72 });
    expect(res.status).toBe(403);
    expect(db.saveEHIHistory).not.toHaveBeenCalled();
  });

  it('researcher can write EHI history', async () => {
    const res = await request(authedApp(ehiRouter, '/api/ehi-history', 'researcher'))
      .post('/api/ehi-history')
      .send({ ehi: 72 });
    expect(res.status).toBe(200);
  });
});

describe('persistence rules use server-side org', () => {
  const persistenceRouter = require('../routes/persistence');

  beforeEach(() => {
    vi.spyOn(db, 'saveAutomationRule').mockResolvedValue({});
    vi.spyOn(db, 'logAuditEvent').mockResolvedValue({});
  });

  it('viewer cannot batch-save rules (403)', async () => {
    const res = await request(authedApp(persistenceRouter, '/api/persistence', 'viewer'))
      .post('/api/persistence/rules')
      .send({ rules: [], organizationId: 'victim-org' });
    expect(res.status).toBe(403);
    expect(db.saveAutomationRule).not.toHaveBeenCalled();
  });

  it('supervisor saves under server org, ignoring body org spoof', async () => {
    const res = await request(authedApp(persistenceRouter, '/api/persistence', 'supervisor', 'u9', 'org-real'))
      .post('/api/persistence/rules')
      .send({ rules: [{ id: 'r1' }], organizationId: 'victim-org' });
    expect(res.status).toBe(200);
    expect(db.saveAutomationRule).toHaveBeenCalledWith(
      expect.objectContaining({ organization_id: 'org-real' })
    );
  });
});

describe('global-v3 gates', () => {
  const globalRouter = require('../routes/global-v3');

  it('viewer cannot create virtual sensors (403)', async () => {
    const res = await request(authedApp(globalRouter, '/api/v3', 'viewer'))
      .post('/api/v3/virtual-sensors')
      .send({ lat: 30, lng: 31 });
    expect(res.status).toBe(403);
  });

  it('edge ingest honors device-key enforcement', async () => {
    process.env.ENFORCE_DEVICE_AUTH = 'true';
    try {
      const res = await request(authedApp(globalRouter, '/api/v3', 'viewer'))
        .post('/api/v3/ingest')
        .send({ readings: [] });
      // No X-Api-Key → 401 from device auth, not silent acceptance.
      expect(res.status).toBe(401);
    } finally {
      delete process.env.ENFORCE_DEVICE_AUTH;
    }
  });
});

describe('chatbot conversation ownership', () => {
  const chatbotRouter = require('../routes/chatbot');
  const conversationMemory = require('../services/conversation-memory');

  const ownerApp = (sub, role = 'viewer') => authedApp(chatbotRouter, '/api/chatbot', role, sub);

  it('user B cannot read user A conversation (403)', async () => {
    vi.spyOn(conversationMemory, 'getConversation').mockResolvedValue({
      id: 'conv-1', user_id: 'user-a', organization_id: 'org-a',
    });
    const res = await request(ownerApp('user-b')).get('/api/chatbot/conversations/conv-1/messages');
    expect(res.status).toBe(403);
  });

  it('owner can read own conversation', async () => {
    vi.spyOn(conversationMemory, 'getConversation').mockResolvedValue({
      id: 'conv-1', user_id: 'user-a', organization_id: 'org-a',
    });
    vi.spyOn(db, 'getMessages').mockResolvedValue([{ role: 'user', content: 'hi' }]);
    const res = await request(ownerApp('user-a')).get('/api/chatbot/conversations/conv-1/messages');
    expect(res.status).toBe(200);
  });

  it('admin can read any conversation', async () => {
    vi.spyOn(conversationMemory, 'getConversation').mockResolvedValue({
      id: 'conv-1', user_id: 'user-a', organization_id: 'org-a',
    });
    vi.spyOn(db, 'getMessages').mockResolvedValue([]);
    const res = await request(ownerApp('admin-1', 'admin')).get('/api/chatbot/conversations/conv-1/messages');
    expect(res.status).toBe(200);
  });

  it('user B cannot delete user A conversation (403)', async () => {
    vi.spyOn(conversationMemory, 'getConversation').mockResolvedValue({
      id: 'conv-1', user_id: 'user-a', organization_id: 'org-a',
    });
    vi.spyOn(db, 'deleteConversation').mockResolvedValue({});
    const res = await request(ownerApp('user-b')).delete('/api/chatbot/conversations/conv-1');
    expect(res.status).toBe(403);
    expect(db.deleteConversation).not.toHaveBeenCalled();
  });

  it('conversation list is scoped to caller, not query params', async () => {
    const spy = vi.spyOn(db, 'getConversations').mockResolvedValue([]);
    const res = await request(ownerApp('user-b')).get('/api/chatbot/conversations?userId=user-a');
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledWith('user-b', expect.anything(), expect.anything());
  });
});

describe('notifications self-or-admin', () => {
  const notificationsRouter = require('../routes/notifications');

  beforeEach(() => {
    vi.spyOn(db, 'getNotificationPreferences').mockResolvedValue([]);
    vi.spyOn(db, 'saveNotificationPreference').mockResolvedValue({});
  });

  it('user cannot read another user prefs (403)', async () => {
    const res = await request(authedApp(notificationsRouter, '/api/notifications', 'viewer', 'user-b'))
      .get('/api/notifications/preferences/user-a');
    expect(res.status).toBe(403);
  });

  it('user can read own prefs', async () => {
    const res = await request(authedApp(notificationsRouter, '/api/notifications', 'viewer', 'user-a'))
      .get('/api/notifications/preferences/user-a');
    expect(res.status).toBe(200);
  });

  it('non-admin save is forced to caller id (no spoofing others)', async () => {
    const res = await request(authedApp(notificationsRouter, '/api/notifications', 'viewer', 'user-b'))
      .post('/api/notifications/preferences')
      .send({ user_id: 'user-a', channel: 'email', enabled: true });
    expect(res.status).toBe(200);
    expect(db.saveNotificationPreference).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'user-b' })
    );
  });
});

describe('shared dashboards ownership + tenancy', () => {
  const dashboardsRouter = require('../routes/shared-dashboards');

  const dashA = { id: 'd1', user_id: 'user-a', organization_id: 'org-a', is_public: false, name: 'A' };

  it('user B gets 404 (not 403) on user A private dashboard', async () => {
    vi.spyOn(db, 'query').mockResolvedValue({ rows: [dashA] });
    const res = await request(authedApp(dashboardsRouter, '/api/shared-dashboards', 'viewer', 'user-b', 'org-b'))
      .get('/api/shared-dashboards/d1');
    expect(res.status).toBe(404);
  });

  it('same-org member can read org-shared dashboard', async () => {
    vi.spyOn(db, 'query').mockResolvedValue({ rows: [dashA] });
    const res = await request(authedApp(dashboardsRouter, '/api/shared-dashboards', 'viewer', 'user-c', 'org-a'))
      .get('/api/shared-dashboards/d1');
    expect(res.status).toBe(200);
  });

  it('user B cannot update user A dashboard (404, no leak)', async () => {
    vi.spyOn(db, 'query').mockResolvedValue({ rows: [dashA] });
    const res = await request(authedApp(dashboardsRouter, '/api/shared-dashboards', 'viewer', 'user-b', 'org-b'))
      .put('/api/shared-dashboards/d1')
      .send({ name: 'hijacked' });
    expect(res.status).toBe(404);
  });

  it('user B cannot delete user A dashboard (404, row untouched)', async () => {
    const spy = vi.spyOn(db, 'query').mockResolvedValue({ rows: [dashA] });
    const res = await request(authedApp(dashboardsRouter, '/api/shared-dashboards', 'viewer', 'user-b', 'org-b'))
      .delete('/api/shared-dashboards/d1');
    expect(res.status).toBe(404);
    expect(spy).not.toHaveBeenCalledWith(expect.stringContaining('DELETE'), expect.anything());
  });

  it('admin can update any dashboard', async () => {
    vi.spyOn(db, 'query')
      .mockResolvedValueOnce({ rows: [dashA] })
      .mockResolvedValueOnce({ rows: [{ ...dashA, name: 'renamed' }] });
    const res = await request(authedApp(dashboardsRouter, '/api/shared-dashboards', 'admin', 'admin-1', 'org-b'))
      .put('/api/shared-dashboards/d1')
      .send({ name: 'renamed' });
    expect(res.status).toBe(200);
  });

  it('create stamps server-side caller + org, ignoring spoofs', async () => {
    vi.spyOn(db, 'query').mockResolvedValue({ rows: [{ id: 'dash-x' }] });
    const res = await request(authedApp(dashboardsRouter, '/api/shared-dashboards', 'viewer', 'user-b', 'org-b'))
      .post('/api/shared-dashboards')
      .send({ name: 'mine' });
    expect(res.status).toBe(201);
    const insertCall = db.query.mock.calls.find(c => String(c[0]).includes('INSERT'));
    expect(insertCall[1]).toEqual(expect.arrayContaining(['user-b', 'org-b']));
  });
});

describe('organizations membership + branding', () => {
  const orgsRouter = require('../routes/organizations');

  beforeEach(() => {
    vi.spyOn(db, 'isOrganizationMember').mockResolvedValue(false);
    vi.spyOn(db, 'getTeamMembers').mockResolvedValue([]);
  });

  it('non-member cannot list another org members (403)', async () => {
    const res = await request(authedApp(orgsRouter, '/api/organizations', 'viewer', 'user-x', 'org-a'))
      .get('/api/organizations/org-b/members');
    expect(res.status).toBe(403);
    expect(db.getTeamMembers).not.toHaveBeenCalled();
  });

  it('member can list own org members', async () => {
    db.isOrganizationMember.mockResolvedValue(true);
    const res = await request(authedApp(orgsRouter, '/api/organizations', 'viewer', 'user-x', 'org-a'))
      .get('/api/organizations/org-a/members');
    expect(res.status).toBe(200);
  });

  it('viewer cannot save branding (403)', async () => {
    const res = await request(authedApp(orgsRouter, '/api/organizations', 'viewer', 'user-x', 'org-a'))
      .put('/api/organizations/org-a/branding')
      .send({ company_name: 'Evil' });
    expect(res.status).toBe(403);
  });
});

describe('sessions ownership', () => {
  const authRouter = require('../routes/auth');

  function sessionApp(sub) {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      // Real JWT like production: extractUserId verifies this itself.
      req.headers.authorization = `Bearer ${signedToken(sub, 'viewer')}`;
      next();
    });
    app.use('/api/auth', authRouter);
    return app;
  }

  it('cannot revoke another user session (404, no leak)', async () => {
    vi.spyOn(db, 'getSessionById').mockResolvedValue({ id: 's1', user_id: 'user-a' });
    vi.spyOn(db, 'revokeSession').mockResolvedValue({});
    const res = await request(sessionApp('user-b')).delete('/api/auth/sessions/s1');
    expect(res.status).toBe(404);
    expect(db.revokeSession).not.toHaveBeenCalled();
  });

  it('can revoke own session', async () => {
    vi.spyOn(db, 'getSessionById').mockResolvedValue({ id: 's1', user_id: 'user-a' });
    vi.spyOn(db, 'revokeSession').mockResolvedValue({});
    const res = await request(sessionApp('user-a')).delete('/api/auth/sessions/s1');
    expect(res.status).toBe(200);
  });
});

describe('JWT carries organization claim; tenant prefers it over headers', () => {
  const { resolveTenant } = require('../middleware/tenant');

  it('login tokens embed organization_id', async () => {
    const bcrypt = require('bcrypt');
    const pwHash = await bcrypt.hash('testpassword123', 4);
    vi.spyOn(db, 'getUserByEmail').mockResolvedValue({
      id: 'u1', email: 'a@test.com', name: 'A', role: 'researcher',
      password_hash: pwHash, organization_id: 'org-research', email_verified: true,
      two_factor_enabled: false,
    });
    vi.spyOn(db, 'updateUserLastLogin').mockResolvedValue({});
    vi.spyOn(db, 'createSession').mockResolvedValue({});
    const app = express();
    app.use(express.json());
    const authRouterLocal = require('../routes/auth');
    app.use('/api/auth', authRouterLocal);
    const res = await request(app).post('/api/auth/login').send({ email: 'a@test.com', password: 'testpassword123' });
    expect(res.status).toBe(200);
    const decoded = jwt.verify(res.body.accessToken, JWT_SECRET);
    expect(decoded.organization_id).toBe('org-research');
  });

  it('tenant resolves from JWT claim even with spoofed header', async () => {
    const req = {
      user: { sub: 'u1', role: 'viewer', organization_id: 'org-real' },
      headers: { 'x-organization-id': 'org-evil' },
    };
    let nextCalled = false;
    await resolveTenant(req, {}, () => { nextCalled = true; });
    expect(nextCalled).toBe(true);
    expect(req.orgId).toBe('org-real');
  });

  it('real authenticateToken + tenant chain denies cross-org spoof', async () => {
    const { authenticateToken } = require('../auth');
    const token = signedToken('u1', 'viewer', 'org-real');
    const app = express();
    app.use(express.json());
    app.get('/whoami', authenticateToken, resolveTenant, (req, res) => {
      res.json({ sub: req.user.sub, orgId: req.orgId });
    });
    const res = await request(app).get('/whoami')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Organization-Id', 'org-evil');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sub: 'u1', orgId: 'org-real' });
  });
});

describe('support + firmware machine paths', () => {
  const supportRouter = require('../routes/support');
  const firmwareRouter = require('../routes/firmware');

  function openApp(router, mount) {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { sub: 'user-1', role: 'viewer' };
      req.orgId = 'org-a';
      next();
    });
    app.use(mount, router);
    return app;
  }

  it('ticket list requires admin/supervisor (PII)', async () => {
    const res = await request(openApp(supportRouter, '/api/support')).get('/api/support/tickets');
    expect(res.status).toBe(403);
  });

  it('ticket submission stays public (contact form) with validation', async () => {
    const res = await request(openApp(supportRouter, '/api/support'))
      .post('/api/support/ticket')
      .send({ name: 'n' });
    expect(res.status).toBe(400);
  });

  it('firmware update check stays open for devices (machine path)', async () => {
    vi.spyOn(db, 'getLatestFirmware').mockResolvedValue(null);
    const res = await request(openApp(firmwareRouter, '/api/firmware'))
      .post('/api/firmware/d1/update')
      .send({});
    expect(res.status).toBe(404);
  });
});

describe('automation control + alert-rules org scope', () => {
  const automationControl = require('../routes/automation-control');
  const alertRules = require('../routes/alert-rules');

  function roleApp(router, mount, role, orgId = 'org-a') {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { sub: 'u1', role };
      req.orgId = orgId;
      next();
    });
    app.use(mount, router);
    return app;
  }

  it('viewer cannot reload automation rules (403)', async () => {
    const res = await request(roleApp(automationControl, '/api/automation'))
      .post('/api/automation/reload-rules');
    expect(res.status).toBe(403);
  });

  it('supervisor of another org cannot delete the rule (404, no leak)', async () => {
    const created = await request(roleApp(alertRules, '/api/alert-rules', 'admin'))
      .post('/api/alert-rules')
      .send({ name: 'r', conditions: [{ sensor: 'tmp', operator: '>', value: 30 }] });
    expect(created.status).toBe(200);
    const ruleId = created.body.rule.id;
    // Supervisor passes the role gate but belongs to org-b; rule is org-a.
    const res = await request(roleApp(alertRules, '/api/alert-rules', 'supervisor', 'org-b'))
      .delete(`/api/alert-rules/${ruleId}`);
    expect(res.status).toBe(404);
  });
});
