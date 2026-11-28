/**
 * Advanced alert rules — DB source-of-truth path.
 * Regression coverage: DB-persisted rules must stay mutable/testable after a
 * restart (previously PUT/DELETE/test only searched the per-process in-memory
 * array), with org scoping applied on the DB path too.
 * The in-memory fallback path is covered in api.test.js.
 */

const request = require('supertest');
const express = require('express');
const db = require('../db');
const alertRulesRouter = require('../routes/alert-rules');

function makeApp(role = 'supervisor', orgId = 'org-a') {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { sub: 'u1', role };
    req.orgId = orgId;
    next();
  });
  app.use('/alert-rules', alertRulesRouter);
  return app;
}

const dbRow = (overrides = {}) => ({
  id: 'aar-1',
  name: 'old',
  conditions: [{ sensor: 'pm25', operator: '>', value: 35 }],
  logic: 'AND',
  action: { type: 'notification', target: '' },
  cooldown_minutes: 15,
  enabled: true,
  organization_id: 'org-a',
  created_at: new Date().toISOString(),
  ...overrides,
});

describe('Advanced alert rules (DB path)', () => {
  beforeEach(() => {
    vi.spyOn(db, 'isAvailable').mockReturnValue(true);
  });

  afterEach(() => vi.restoreAllMocks());

  it('updates a DB-persisted rule that is not in memory', async () => {
    const query = vi.spyOn(db.pool, 'query')
      .mockResolvedValueOnce({ rows: [dbRow()] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(makeApp()).put('/alert-rules/aar-1').send({ name: 'new' });

    expect(res.status).toBe(200);
    expect(res.body.rule.name).toBe('new');
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toContain('UPDATE advanced_alert_rules');
  });

  it('404s a cross-org update from a supervisor without writing', async () => {
    const query = vi.spyOn(db.pool, 'query')
      .mockResolvedValueOnce({ rows: [dbRow({ organization_id: 'org-b' })] });

    const res = await request(makeApp('supervisor', 'org-a'))
      .put('/alert-rules/aar-1')
      .send({ name: 'x' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('deletes a DB-persisted rule and issues the DELETE', async () => {
    const query = vi.spyOn(db.pool, 'query')
      .mockResolvedValueOnce({ rows: [dbRow({ id: 'aar-3' })] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(makeApp()).delete('/alert-rules/aar-3');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(query.mock.calls[1][0]).toContain('DELETE FROM advanced_alert_rules');
  });

  it('runs a test against a DB-persisted rule', async () => {
    vi.spyOn(db.pool, 'query').mockResolvedValueOnce({
      rows: [dbRow({ id: 'aar-4', conditions: [{ sensor: 'pm25', operator: '>', value: 10 }] })],
    });
    vi.spyOn(db, 'getRecentReadings').mockResolvedValue([{ sensors: { pm25: 25 } }]);

    const res = await request(makeApp()).post('/alert-rules/aar-4/test').send({});

    expect(res.status).toBe(200);
    expect(res.body.triggered).toBe(true);
    expect(res.body.conditions[0]).toMatchObject({ sensor: 'pm25', passed: true });
  });
});
