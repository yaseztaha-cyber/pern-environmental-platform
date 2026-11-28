process.env.DB_CONNECTION_TIMEOUT = '100';

/**
 * F-19: ship-path supertest coverage for routers that previously had no
 * dedicated route tests (sensors, readings, webhooks, notifications,
 * data-retention).
 *
 * Auth is bypassed via a factory mirroring authz-matrix.test.js, so the
 * authorization *inside* each router (requireRole / requireOwnership) is
 * exercised directly, and every failure returns the canonical F-16
 * `{success:false, error:{code,...}, path, timestamp}` envelope.
 */

const request = require('supertest');
const express = require('express');
const db = require('../db');

function authedApp(router, mount, role = 'viewer', sub = 'user-1', orgId = 'org-a') {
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

function appWithIngest(router, mount, role = 'viewer') {
  const app = authedApp(router, mount, role);
  app.set('ingestReading', fakeIngest);
  return app;
}

const fakeIngest = vi.fn().mockResolvedValue({ stored: true, accepted: 1, rejected: {} });

beforeEach(() => {
  delete process.env.DEMO_MODE;
  delete process.env.ENFORCE_AUTH;
  delete process.env.ENFORCE_DEVICE_AUTH;
  vi.restoreAllMocks();
  fakeIngest.mockClear();
  fakeIngest.mockResolvedValue({ stored: true, accepted: 1, rejected: {} });
});

describe('sensors (ship-path)', () => {
  const sensorsRouter = require('../routes/sensors');

  it('GET / returns 200 with normalized readings', async () => {
    vi.spyOn(db, 'getRecentReadings').mockResolvedValue([
      { device_id: 'dev1', timestamp: 1, sensors: { pm25: 5 } },
    ]);
    const res = await request(appWithIngest(sensorsRouter, '/api/sensors')).get('/api/sensors');
    expect(res.status).toBe(200);
    expect(res.body[0].device).toBe('dev1');
    expect(res.body[0].sensors.pm25).toBe(5);
  });

  it('GET / falls back to in-memory readings when the DB throws', async () => {
    vi.spyOn(db, 'getRecentReadings').mockRejectedValue(new Error('down'));
    const app = appWithIngest(sensorsRouter, '/api/sensors');
    app.set('sensorReadings', [{ device: 'fb', sensors: { pm25: 1 } }]);
    const res = await request(app).get('/api/sensors');
    expect(res.status).toBe(200);
    expect(res.body[0].device).toBe('fb');
  });

  it('POST / ingests a valid reading (device auth not enforced)', async () => {
    const res = await request(appWithIngest(sensorsRouter, '/api/sensors'))
      .post('/api/sensors').send({ device: 'dev1', sensors: { pm25: 10 } });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.accepted).toBe(1);
    expect(fakeIngest).toHaveBeenCalledWith(
      expect.objectContaining({ device: 'dev1', sensors: { pm25: 10 }, _source: 'http' }),
    );
  });

  it('POST / rejects a non-numeric sensor with a canonical 400', async () => {
    fakeIngest.mockResolvedValue({ stored: false, accepted: 0, rejected: { pm25: 'must be numeric' } });
    const res = await request(appWithIngest(sensorsRouter, '/api/sensors'))
      .post('/api/sensors').send({ device: 'dev1', sensors: { pm25: 'hot' } });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.path).toBeTruthy();
  });
});

describe('readings (ship-path)', () => {
  const readingsRouter = require('../routes/readings');

  it('POST / ingests a valid reading', async () => {
    const res = await request(appWithIngest(readingsRouter, '/api/readings'))
      .post('/api/readings').send({ device: 'dev1', sensors: { tds: 300 } });
    expect(res.status).toBe(200);
    expect(res.body.accepted).toBe(true);
    expect(res.body.device).toBe('dev1');
    expect(fakeIngest).toHaveBeenCalledWith(
      expect.objectContaining({ device: 'dev1', sensors: { tds: 300 } }),
    );
  });

  it('POST / rejects a short device id with canonical 400', async () => {
    const res = await request(appWithIngest(readingsRouter, '/api/readings'))
      .post('/api/readings').send({ device: 'ab', sensors: { tds: 300 } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST / rejects non-numeric values ("12abc" is not truncated)', async () => {
    const res = await request(appWithIngest(readingsRouter, '/api/readings'))
      .post('/api/readings').send({ device: 'dev1', sensors: { pm25: '12abc' } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('webhooks (ship-path)', () => {
  const webhooksRouter = require('../routes/webhooks');

  it('GET / is gated to admin/supervisor (viewer 403)', async () => {
    const res = await request(appWithIngest(webhooksRouter, '/api/webhooks', 'viewer')).get('/api/webhooks');
    expect(res.status).toBe(403);
  });

  it('GET / lists webhooks (200)', async () => {
    const res = await request(appWithIngest(webhooksRouter, '/api/webhooks', 'admin')).get('/api/webhooks');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('POST / creates a webhook (supervisor)', async () => {
    const res = await request(appWithIngest(webhooksRouter, '/api/webhooks', 'supervisor'))
      .post('/api/webhooks').send({ url: 'https://example.com/hook', events: ['alert'] });
    expect(res.status).toBe(200);
    expect(res.body.url).toBe('https://example.com/hook');
  });

  it('POST / rejects a bad URL with canonical 400', async () => {
    const res = await request(appWithIngest(webhooksRouter, '/api/webhooks', 'admin'))
      .post('/api/webhooks').send({ url: 'not a url' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('DELETE /:id returns 404 for unknown webhook', async () => {
    const res = await request(appWithIngest(webhooksRouter, '/api/webhooks', 'admin')).delete('/api/webhooks/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('DELETE /:id removes a registered webhook', async () => {
    const app = appWithIngest(webhooksRouter, '/api/webhooks', 'admin');
    const created = await request(app).post('/api/webhooks').send({ url: 'https://example.com/h' });
    const res = await request(app).delete(`/api/webhooks/${created.body.id}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});

describe('notifications (ship-path)', () => {
  const notificationsRouter = require('../routes/notifications');

  it('GET /preferences/:userId allows self (viewer)', async () => {
    vi.spyOn(db, 'getNotificationPreferences').mockResolvedValue([]);
    const res = await request(appWithIngest(notificationsRouter, '/api/notifications', 'viewer', 'user-1'))
      .get('/api/notifications/preferences/user-1');
    expect(res.status).toBe(200);
  });

  it('GET /preferences/:userId rejects other users (403)', async () => {
    const res = await request(appWithIngest(notificationsRouter, '/api/notifications', 'viewer', 'user-1'))
      .get('/api/notifications/preferences/user-2');
    expect(res.status).toBe(403);
  });

  it('POST /preferences forces the caller id for non-admins', async () => {
    vi.spyOn(db, 'saveNotificationPreference').mockResolvedValue({});
    const res = await request(appWithIngest(notificationsRouter, '/api/notifications', 'viewer', 'user-1'))
      .post('/api/notifications/preferences')
      .send({ userId: 'someone-else', channel: 'email', enabled: true });
    expect(res.status).toBe(200);
    expect(db.saveNotificationPreference).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'user-1', channel: 'email', enabled: true }),
    );
  });

  it('POST /preferences as admin preserves the requested userId', async () => {
    vi.spyOn(db, 'saveNotificationPreference').mockResolvedValue({});
    const res = await request(appWithIngest(notificationsRouter, '/api/notifications', 'admin', 'admin-1'))
      .post('/api/notifications/preferences')
      .send({ userId: 'someone-else', channel: 'push', enabled: false });
    expect(res.status).toBe(200);
    expect(db.saveNotificationPreference).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'someone-else', channel: 'push', enabled: false }),
    );
  });
});

describe('data-retention (ship-path)', () => {
  const drRouter = require('../routes/data-retention');

  it('GET / lists policies (authenticated)', async () => {
    vi.spyOn(db, 'getDataRetentionPolicies').mockResolvedValue([]);
    const res = await request(appWithIngest(drRouter, '/api/data-retention', 'viewer')).get('/api/data-retention');
    expect(res.status).toBe(200);
  });

  it('POST / is gated to admin/supervisor (viewer 403)', async () => {
    const res = await request(appWithIngest(drRouter, '/api/data-retention', 'viewer'))
      .post('/api/data-retention').send({ table_name: 'sensor_readings', retention_days: 30 });
    expect(res.status).toBe(403);
  });

  it('POST / creates a policy (supervisor)', async () => {
    vi.spyOn(db, 'saveDataRetentionPolicy').mockResolvedValue({});
    const res = await request(appWithIngest(drRouter, '/api/data-retention', 'supervisor'))
      .post('/api/data-retention').send({ table_name: 'sensor_readings', retention_days: 30 });
    expect(res.status).toBe(200);
    expect(db.saveDataRetentionPolicy).toHaveBeenCalledWith(
      expect.objectContaining({ sensor: 'sensor_readings', retention_days: 30, enabled: true }),
    );
  });

  it('DELETE /:id is admin-only (supervisor 403)', async () => {
    vi.spyOn(db, 'deleteDataRetentionPolicy').mockResolvedValue({});
    const res = await request(appWithIngest(drRouter, '/api/data-retention', 'supervisor')).delete('/api/data-retention/r1');
    expect(res.status).toBe(403);
  });
});

describe('alerts (ship-path)', () => {
  const alertsRouter = require('../routes/alerts');

  it('GET /rules 403 without org context', async () => {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { sub: 'user-1', role: 'admin', organization_id: undefined };
      req.orgId = undefined;
      next();
    });
    app.use('/api/alerts', alertsRouter);
    const res = await request(app).get('/api/alerts/rules');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORG_REQUIRED');
  });

  it('GET /rules lists rules (viewer)', async () => {
    vi.spyOn(db, 'getAlertRules').mockResolvedValue([{ id: 'r1', name: 'High PM2.5' }]);
    const res = await request(appWithIngest(alertsRouter, '/api/alerts', 'viewer')).get('/api/alerts/rules');
    expect(res.status).toBe(200);
    expect(res.body[0].id).toBe('r1');
  });

  it('POST /rules is gated to admin/supervisor (viewer 403)', async () => {
    const res = await request(appWithIngest(alertsRouter, '/api/alerts', 'viewer'))
      .post('/api/alerts/rules').send({ name: 'R1', sensor: 'pm25', operator: '>', threshold: 45 });
    expect(res.status).toBe(403);
  });

  it('POST /rules creates a rule (supervisor)', async () => {
    vi.spyOn(db, 'saveAlertRule').mockResolvedValue({});
    const res = await request(appWithIngest(alertsRouter, '/api/alerts', 'supervisor'))
      .post('/api/alerts/rules').send({ name: 'R1', sensor: 'pm25', operator: '>', threshold: 45 });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(db.saveAlertRule).toHaveBeenCalledWith(expect.objectContaining({ organization_id: 'org-a', sensor: 'pm25' }));
  });

  it('DELETE /rules/:id 404 for cross-org rule (supervisor)', async () => {
    // getAlertRules(orgId) returns only that org's rules; org-b's rule is absent.
    vi.spyOn(db, 'getAlertRules').mockResolvedValue([{ id: 'r1', organization_id: 'org-a' }]);
    const res = await request(appWithIngest(alertsRouter, '/api/alerts', 'supervisor')).delete('/api/alerts/rules/r2');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('DELETE /rules/:id deletes own-org rule (admin)', async () => {
    vi.spyOn(db, 'getAlertRules').mockResolvedValue([{ id: 'r1', organization_id: 'org-a' }]);
    vi.spyOn(db, 'deleteAlertRule').mockResolvedValue({});
    const res = await request(appWithIngest(alertsRouter, '/api/alerts', 'admin')).delete('/api/alerts/rules/r1');
    expect(res.status).toBe(200);
    expect(db.deleteAlertRule).toHaveBeenCalledWith('r1');
  });

  it('GET /history lists alert history', async () => {
    vi.spyOn(db, 'getAlertHistory').mockResolvedValue([]);
    const res = await request(appWithIngest(alertsRouter, '/api/alerts', 'viewer')).get('/api/alerts/history');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('POST /history/:id/acknowledge acknowledges an alert', async () => {
    vi.spyOn(db, 'acknowledgeAlertHistory').mockResolvedValue({});
    const res = await request(appWithIngest(alertsRouter, '/api/alerts', 'viewer'))
      .post('/api/alerts/history/h1/acknowledge').send({ note: 'acknowledged' });
    expect(res.status).toBe(200);
    expect(db.acknowledgeAlertHistory).toHaveBeenCalledWith('h1', 'user-1');
  });

  it('GET /stats returns severity breakdown', async () => {
    vi.spyOn(db.pool, 'query').mockResolvedValue({ rows: [{ severity: 'high', acknowledged: false, count: 3 }] });
    const res = await request(appWithIngest(alertsRouter, '/api/alerts', 'viewer')).get('/api/alerts/stats');
    expect(res.status).toBe(200);
    expect(res.body.bySeverity.high).toBe(3);
  });
});

describe('organizations (ship-path)', () => {
  const orgsRouter = require('../routes/organizations');

  it('GET / lists organizations', async () => {
    vi.spyOn(db, 'getOrganizations').mockResolvedValue([{ id: 'org-a', name: 'Org A' }]);
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'viewer')).get('/api/organizations');
    expect(res.status).toBe(200);
    expect(res.body[0].id).toBe('org-a');
  });

  it('GET /:id returns 404 for missing org', async () => {
    vi.spyOn(db, 'getOrganization').mockResolvedValue(null);
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'viewer')).get('/api/organizations/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('POST / creates an org (admin)', async () => {
    vi.spyOn(db, 'upsertOrganization').mockResolvedValue({});
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'admin'))
      .post('/api/organizations').send({ id: 'org-x', name: 'Org X' });
    expect(res.status).toBe(200);
    expect(db.upsertOrganization).toHaveBeenCalledWith(expect.objectContaining({ id: 'org-x', name: 'Org X' }));
  });

  it('POST / rejects missing id/name with canonical 400', async () => {
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'admin'))
      .post('/api/organizations').send({ name: 'Org X' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST / creates an org is gated to admin (supervisor 403)', async () => {
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'supervisor'))
      .post('/api/organizations').send({ id: 'org-x', name: 'Org X' });
    expect(res.status).toBe(403);
  });

  it('PUT /:id updates an org (admin)', async () => {
    vi.spyOn(db, 'getOrganization').mockResolvedValue({ id: 'org-a', name: 'Org A', settings: {} });
    vi.spyOn(db, 'upsertOrganization').mockResolvedValue({});
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'admin'))
      .put('/api/organizations/org-a').send({ name: 'Org A2' });
    expect(res.status).toBe(200);
  });

  it('PUT /:id rejects unknown fields', async () => {
    vi.spyOn(db, 'getOrganization').mockResolvedValue({ id: 'org-a', name: 'Org A', settings: {} });
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'admin'))
      .put('/api/organizations/org-a').send({ bogus: true });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('DELETE /:id deletes an org (admin)', async () => {
    vi.spyOn(db, 'deleteOrganization').mockResolvedValue({});
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'admin')).delete('/api/organizations/org-a');
    expect(res.status).toBe(200);
  });

  it('GET /:id/members lists members (requireOrgMembership)', async () => {
    vi.spyOn(db, 'getTeamMembers').mockResolvedValue([]);
    vi.spyOn(db, 'isOrganizationMember').mockResolvedValue(true);
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'viewer', 'user-1', 'org-a'))
      .get('/api/organizations/org-a/members');
    expect(res.status).toBe(200);
  });

  it('POST /:id/members adds a member (supervisor)', async () => {
    vi.spyOn(db, 'addTeamMember').mockResolvedValue({});
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'supervisor', 'user-1', 'org-a'))
      .post('/api/organizations/org-a/members').send({ userId: 'u2', role: 'viewer' });
    expect(res.status).toBe(200);
    expect(db.addTeamMember).toHaveBeenCalledWith(expect.objectContaining({ orgId: 'org-a', userId: 'u2', role: 'viewer' }));
  });

  it('PUT /:id/members/:userId/role validates role enum', async () => {
    vi.spyOn(db, 'updateTeamMemberRole').mockResolvedValue({});
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'admin', 'user-1', 'org-a'))
      .put('/api/organizations/org-a/members/u2/role').send({ role: 'god' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /:id/branding returns branding config', async () => {
    vi.spyOn(db, 'getOrganizationBranding').mockResolvedValue({ logo_url: '', primary_color: '#7c3aed', company_name: '' });
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'viewer')).get('/api/organizations/org-a/branding');
    expect(res.status).toBe(200);
    expect(res.body.primary_color).toBe('#7c3aed');
  });

  it('PUT /:id/branding updates branding (admin)', async () => {
    vi.spyOn(db, 'getOrganization').mockResolvedValue({ id: 'org-a', name: 'Org A' });
    vi.spyOn(db, 'updateOrganizationBranding').mockResolvedValue({});
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'admin'))
      .put('/api/organizations/org-a/branding').send({ company_name: 'ACME' });
    expect(res.status).toBe(200);
  });

  it('PUT /:id/branding is gated to admin (supervisor 403)', async () => {
    const res = await request(appWithIngest(orgsRouter, '/api/organizations', 'supervisor'))
      .put('/api/organizations/org-a/branding').send({ company_name: 'ACME' });
    expect(res.status).toBe(403);
  });
});
