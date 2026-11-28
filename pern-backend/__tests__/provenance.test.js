process.env.DB_CONNECTION_TIMEOUT = '100';

/**
 * Provenance contract regression tests (F-05/F-08 remediation).
 *
 * Contract: measured | external_observation | simulated | derived |
 * forecast | unknown. Synthetic rows must never persist as observations.
 */

const request = require('supertest');
const express = require('express');

const {
  PROVENANCE_VALUES,
  normalizeProvenance,
  normalizeSource,
  isSimulatorDevice,
  resolveIngestProvenance,
} = require('../lib/provenance');
const db = require('../db');
const { pool } = require('../models/connection');

describe('provenance contract', () => {
  it('exposes exactly the six contract values', () => {
    expect([...PROVENANCE_VALUES].sort()).toEqual(
      ['derived', 'external_observation', 'forecast', 'measured', 'simulated', 'unknown'].sort()
    );
  });

  it('normalizeProvenance allowlists, defaulting to unknown', () => {
    expect(normalizeProvenance('measured')).toBe('measured');
    expect(normalizeProvenance('SIMULATED')).toBe('simulated');
    expect(normalizeProvenance('  derived  ')).toBe('derived');
    expect(normalizeProvenance('fabricated')).toBe('unknown');
    expect(normalizeProvenance('')).toBe('unknown');
    expect(normalizeProvenance(null)).toBe('unknown');
    expect(normalizeProvenance(undefined, 'measured')).toBe('measured');
  });

  it('normalizeSource trims, caps length, and defaults empty', () => {
    expect(normalizeSource('mqtt')).toBe('mqtt');
    expect(normalizeSource('  x  ')).toBe('x');
    expect(normalizeSource('')).toBe('');
    expect(normalizeSource(null, 'fallback')).toBe('fallback');
    expect(normalizeSource('a'.repeat(200)).length).toBe(100);
  });

  it('flags known simulator device IDs', () => {
    expect(isSimulatorDevice('ESP32-Cairo-001')).toBe(true);
    expect(isSimulatorDevice('NodeMCU-Delta-02')).toBe(true);
    expect(isSimulatorDevice('ESP32-AirWater-01')).toBe(false);
    expect(isSimulatorDevice(null)).toBe(false);
  });

  it('resolveIngestProvenance: explicit > simulator list > transport default', () => {
    // Explicit valid declaration always wins.
    expect(resolveIngestProvenance({ declared: 'measured', deviceId: 'ESP32-Cairo-001', transport: 'mqtt' }))
      .toBe('measured');
    // Invalid declarations are ignored, not trusted.
    expect(resolveIngestProvenance({ declared: 'fabricated', deviceId: 'ESP32-Cairo-001', transport: 'mqtt' }))
      .toBe('simulated');
    // Simulator IDs are stamped even when undeclared.
    expect(resolveIngestProvenance({ deviceId: 'NodeMCU-Delta-02', transport: 'mqtt' }))
      .toBe('simulated');
    // MQTT device traffic defaults to measured.
    expect(resolveIngestProvenance({ deviceId: 'field-unit-9', transport: 'mqtt' }))
      .toBe('measured');
    // Anything else defaults to unknown (never measured by assumption).
    expect(resolveIngestProvenance({ deviceId: 'field-unit-9', transport: 'http' }))
      .toBe('unknown');
    expect(resolveIngestProvenance({})).toBe('unknown');
  });
});

describe('sensor persistence carries provenance', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('saveSensorReading persists provenance + source columns', async () => {
    const spy = vi.spyOn(pool, 'query').mockResolvedValue({ rows: [] });
    await db.saveSensorReading({
      device: 'd1', timestamp: 123, sensors: { tmp: 21 },
      provenance: 'measured', source: 'mqtt',
    });
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('provenance'),
      expect.arrayContaining(['d1', 123, { tmp: 21 }, 'measured', 'mqtt'])
    );
  });

  it('saveSensorReading normalizes invalid provenance to unknown', async () => {
    const spy = vi.spyOn(pool, 'query').mockResolvedValue({ rows: [] });
    await db.saveSensorReading({
      device: 'd1', timestamp: 123, sensors: { tmp: 21 }, provenance: 'fabricated',
    });
    expect(spy).toHaveBeenCalledWith(
      expect.any(String),
      expect.arrayContaining(['d1', 123, { tmp: 21 }, 'unknown', ''])
    );
  });

  it('saveEHIHistory defaults to derived provenance', async () => {
    const spy = vi.spyOn(pool, 'query').mockResolvedValue({ rows: [] });
    await db.saveEHIHistory('d1', 72, 'Good');
    expect(spy).toHaveBeenCalledWith(
      expect.any(String),
      expect.arrayContaining(['d1', 72, 'Good', 'derived'])
    );
  });
});

describe('seed isolation (demo data never touches measurement tables)', () => {
  const seedRouter = require('../routes/seed');

  function adminApp() {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { sub: 'admin-1', role: 'admin' };
      req.orgId = 'org-a';
      next();
    });
    app.use('/api/seed', seedRouter);
    return app;
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(db, 'upsertDevice').mockResolvedValue({});
    vi.spyOn(db, 'upsertOrganization').mockResolvedValue({});
    vi.spyOn(db, 'upsertUser').mockResolvedValue({});
    vi.spyOn(db, 'saveAutomationRule').mockResolvedValue({});
    vi.spyOn(db, 'saveSensorReading').mockResolvedValue({});
    vi.spyOn(db, 'saveDemoReading').mockResolvedValue({});
    vi.spyOn(db, 'getDemoReadings').mockResolvedValue([]);
    vi.spyOn(db, 'clearDemoReadings').mockResolvedValue(0);
  });

  it('POST /demo writes readings ONLY to the isolated demo table', async () => {
    const res = await request(adminApp()).post('/api/seed/demo').send({});
    expect(res.status).toBe(200);
    expect(db.saveDemoReading).toHaveBeenCalledTimes(20);
    expect(db.saveSensorReading).not.toHaveBeenCalled();
    // Registry seeding (devices/org/user/rules) is untouched by isolation.
    expect(db.upsertDevice).toHaveBeenCalled();
  });

  it('demo readings are viewable and removable without touching measurements', async () => {
    const list = await request(adminApp()).get('/api/seed/demo-readings');
    expect(list.status).toBe(200);
    expect(db.getDemoReadings).toHaveBeenCalled();

    const cleared = await request(adminApp()).delete('/api/seed/demo-readings');
    expect(cleared.status).toBe(200);
    expect(db.clearDemoReadings).toHaveBeenCalled();
  });

  it('demo endpoints require admin/supervisor', async () => {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { sub: 'v1', role: 'viewer' };
      req.orgId = 'org-a';
      next();
    });
    app.use('/api/seed', seedRouter);
    expect((await request(app).get('/api/seed/demo-readings')).status).toBe(403);
    expect((await request(app).delete('/api/seed/demo-readings')).status).toBe(403);
  });
});

describe('external adapter failure never synthesizes rows', () => {
  const globalIngestion = require('../services/global-ingestion');
  const trustEngine = require('../services/trust-engine');
  const waqi = require('../services/sources/waqi-source');

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(db, 'saveExternalReading').mockResolvedValue({});
    vi.spyOn(db, 'setSourceLastFetch').mockResolvedValue({});
    vi.spyOn(db, 'upsertGlobalDataSource').mockResolvedValue({});
    vi.spyOn(db, 'createVirtualSensor').mockResolvedValue({});
    vi.spyOn(trustEngine, 'computeConfidenceWithAI').mockResolvedValue({});
  });

  function registeredWaqi() {
    return globalIngestion.registerSource({ id: 'waqi', name: 'WAQI', priority: 1, frequency: 60 });
  }

  it('rejected adapter → null, no persist, status unavailable', async () => {
    vi.spyOn(waqi, 'fetchByGeo').mockRejectedValue(new Error('network down'));
    const out = await globalIngestion.fetchFromSource(registeredWaqi(), 30, 31);
    expect(out).toBeNull();
    expect(db.saveExternalReading).not.toHaveBeenCalled();
    const stats = globalIngestion.getStats();
    expect(stats.sources.waqi.status).toBe('unavailable');
    expect(stats.sources.waqi.last_error).toMatch(/network down/);
  });

  it('synthetic adapter output is refused even when truthy', async () => {
    vi.spyOn(waqi, 'fetchByGeo').mockResolvedValue({ pm25: 42, simulated: true });
    const out = await globalIngestion.fetchFromSource(registeredWaqi(), 30, 31);
    expect(out).toBeNull();
    expect(db.saveExternalReading).not.toHaveBeenCalled();
  });

  it('genuine adapter output persists as external_observation', async () => {
    vi.spyOn(waqi, 'fetchByGeo').mockResolvedValue({ pm25: 42, aqi: 55 });
    const out = await globalIngestion.fetchFromSource(registeredWaqi(), 30, 31);
    expect(out).not.toBeNull();
    expect(out.provenance).toBe('external_observation');
    expect(db.saveExternalReading).toHaveBeenCalledWith(
      expect.objectContaining({ provenance: 'external_observation' })
    );
    expect(globalIngestion.getStats().sources.waqi.status).toBe('ok');
  });
});

describe('read APIs expose provenance', () => {
  const sensorsRouter = require('../routes/sensors');
  const exportRouter = require('../routes/export');

  function openApp(router, mount, setStore) {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { sub: 'u1', role: 'viewer' };
      req.orgId = 'org-a';
      next();
    });
    if (setStore) app.set('sensorReadings', setStore);
    app.use(mount, router);
    return app;
  }

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GET /api/sensors includes provenance + source per row', async () => {
    vi.spyOn(db, 'getRecentReadings').mockResolvedValue([
      { device_id: 'd1', timestamp: 1, sensors: { tmp: 20 }, provenance: 'measured', source: 'mqtt', created_at: new Date().toISOString() },
      { device_id: 'd2', timestamp: 2, sensors: { tmp: 21 }, provenance: 'simulated', source: 'device-simulator', created_at: new Date().toISOString() },
    ]);
    const res = await request(openApp(sensorsRouter, '/api/sensors', [])).get('/api/sensors');
    expect(res.status).toBe(200);
    expect(res.body[0]).toMatchObject({ provenance: 'measured', source: 'mqtt' });
    expect(res.body[1]).toMatchObject({ provenance: 'simulated', source: 'device-simulator' });
  });

  it('readings CSV carries provenance + source columns', async () => {
    vi.spyOn(db, 'getReadingsByDateRange').mockResolvedValue([
      { device_id: 'd1', timestamp: Date.now(), created_at: new Date().toISOString(), sensors: { tmp: 20 }, provenance: 'measured', source: 'mqtt' },
    ]);
    const res = await request(openApp(exportRouter, '/api/export', [])).get('/api/export/readings/csv');
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/"provenance","source"/);
    expect(res.text).toMatch(/"measured","mqtt"/);
  });
});
