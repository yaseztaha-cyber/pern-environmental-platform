/**
 * F-12: exports must be honest.
 *  - empty result sets must NOT be served as a 200 headers-only file that the
 *    UI then reports as "Downloaded!" — they are 404 EXPORT_EMPTY;
 *  - real exports keep the formula-injection neutralisation (OWASP CSV).
 */
const request = require('supertest');
const express = require('express');
const db = require('../db');
const exportRouter = require('../routes/export');

function makeApp() {
  const app = express();
  app.use('/export', exportRouter);
  return app;
}

describe('Export honesty (F-12)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 404 EXPORT_EMPTY for readings when no rows match', async () => {
    vi.spyOn(db, 'getReadingsByDateRange').mockResolvedValue([]);
    const res = await request(makeApp()).get('/export/readings/csv');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('EXPORT_EMPTY');
    expect(res.body.error.message).toMatch(/nothing to download/i);
  });

  it('returns 404 EXPORT_EMPTY for alerts when history is empty', async () => {
    vi.spyOn(db, 'getAlertHistory').mockResolvedValue([]);
    const res = await request(makeApp()).get('/export/alerts/csv');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('EXPORT_EMPTY');
  });

  it('serves CSV with formula-injection neutralisation when readings exist', async () => {
    vi.spyOn(db, 'getReadingsByDateRange').mockResolvedValue([
      {
        created_at: '2026-10-01T00:00:00Z',
        device_id: '=cmd()',
        sensors: { pm25: 12.5 },
        provenance: 'measured',
        source: '+evil',
      },
    ]);
    const res = await request(makeApp()).get('/export/readings/csv');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('"\'=cmd()"');
    expect(res.text).toContain('"\'+evil"');
    expect(res.text).toContain('"measured"');
    expect(res.text).toContain('"12.5"');
  });

  it('serves alert history CSV with header row and values when alerts exist', async () => {
    vi.spyOn(db, 'getAlertHistory').mockResolvedValue([
      {
        id: 1,
        triggered_at: '2026-10-01T00:00:00Z',
        device_id: 'dev-1',
        sensor: 'pm25',
        value: 55,
        severity: 'warning',
        message: 'PM2.5 above threshold',
        acknowledged: false,
      },
    ]);
    const res = await request(makeApp()).get('/export/alerts/csv');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('"acknowledged"');
    expect(res.text).toContain('"dev-1"');
    expect(res.text).toContain('"false"');
  });
});
