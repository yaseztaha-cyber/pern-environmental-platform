process.env.DB_CONNECTION_TIMEOUT = '100';

/**
 * Honest-fallback regression tests (F-05/F-08/A6 remediation).
 *
 * Every failure mode must be classified, labeled, and distinguishable from
 * live data. Synthetic output is flagged at the adapter; the ingestion
 * engine refuses flagged rows; public responses mark unavailability.
 */

const request = require('supertest');
const express = require('express');

const globalIngestion = require('../services/global-ingestion');
const publicApi = require('../services/public-api');
const { buildFeatureVector } = require('../services/feature-etl');

describe('failure classification', () => {
  const OLD_CAMS_KEY = process.env.CAMS_API_KEY;

  beforeEach(() => {
    process.env.CAMS_API_KEY = 'test-key';
  });

  afterEach(() => {
    if (OLD_CAMS_KEY === undefined) delete process.env.CAMS_API_KEY;
    else process.env.CAMS_API_KEY = OLD_CAMS_KEY;
  });

  it('distinguishes missing config from outages', () => {
    delete process.env.WAQI_API_KEY;
    expect(globalIngestion._classifyFailure('waqi', new Error('anything')))
      .toBe('missing_config');
  });

  it('labels refused synthetic fallbacks distinctly from internal errors', () => {
    expect(globalIngestion._classifyFailure('sensor_community', new Error('adapter returned synthetic data')))
      .toBe('synthetic_fallback');
  });

  it('classifies timeouts', () => {
    expect(globalIngestion._classifyFailure('cams', new Error('fetch failed: TimeoutError')))
      .toBe('timeout');
    expect(globalIngestion._classifyFailure('cams', new Error('The operation was aborted')))
      .toBe('timeout');
  });

  it('classifies auth failures', () => {
    expect(globalIngestion._classifyFailure('cams', new Error('CAMS ADS results HTTP 401')))
      .toBe('auth_failure');
    expect(globalIngestion._classifyFailure('cams', new Error('CAMS ADS results HTTP 403')))
      .toBe('auth_failure');
  });

  it('classifies rate limits', () => {
    expect(globalIngestion._classifyFailure('cams', new Error('WAQI HTTP 429')))
      .toBe('rate_limited');
  });

  it('classifies service outages and empty results', () => {
    expect(globalIngestion._classifyFailure('cams', new Error('POWER HTTP 500')))
      .toBe('service_unavailable');
    expect(globalIngestion._classifyFailure('cams', new Error('ENOTFOUND power.larc.nasa.gov')))
      .toBe('service_unavailable');
    expect(globalIngestion._classifyFailure('cams', new Error('adapter returned no data')))
      .toBe('service_unavailable');
  });

  it('falls back to internal for unknown errors', () => {
    expect(globalIngestion._classifyFailure('cams', new Error('weird')))
      .toBe('internal');
    expect(globalIngestion._classifyFailure('cams', null)).toBe('internal');
  });
});

describe('synthetic adapter output is self-labeled', () => {
  it.each([
    ['waqi', () => require('../services/sources/waqi-source').fetchByGeo(30, 31)],
    ['openaq', () => require('../services/sources/openaq-source').fetchLatest()],
    ['cams', () => require('../services/sources/cams-source').fetchByLocation(30, 31)],
    ['nasa_firms', async () => (await require('../services/sources/nasa-firms-source').fetchFires(30, 31))[0]],
    ['sentinel_5p', async () => {
      process.env.ENABLE_REAL_DATA = 'false';
      try {
        return await require('../services/sources/sentinel5p-source').fetchSatelliteData(30, 31);
      } finally {
        delete process.env.ENABLE_REAL_DATA;
      }
    }],
  ])('%s synthetic output carries simulated:true', async (_id, fetch) => {
    const data = await fetch();
    expect(data.simulated).toBe(true);
  });
});

describe('public API never claims confidence on empty readings', () => {
  it('null reading → status unavailable + null confidence', () => {
    const wrapped = publicApi.withProvenance(
      { coordinates: { latitude: 30, longitude: 31 }, reading: null },
      ['waqi'],
      0.87
    );
    expect(wrapped.provenance.status).toBe('unavailable');
    expect(wrapped.provenance.confidence_score).toBeNull();
  });

  it('real reading → status available + given confidence', () => {
    const wrapped = publicApi.withProvenance(
      { coordinates: { latitude: 30, longitude: 31 }, reading: { pm25: 42 } },
      ['waqi'],
      0.87
    );
    expect(wrapped.provenance.status).toBe('available');
    expect(wrapped.provenance.confidence_score).toBe(0.87);
  });
});

describe('feature vectors mark synthetic inputs', () => {
  it('flags provenance when the sample is synthetic', () => {
    const row = buildFeatureVector({
      sample: { latitude: 30, longitude: 31, temperature: 25, simulated: true },
      featureGroup: 'agriculture',
      sourceId: 'power',
      snapshot: 'test',
    });
    expect(row.provenance).toContain('simulated');
    expect(row.provenance).toContain('power');
  });

  it('keeps clean contributor list for genuine samples', () => {
    const row = buildFeatureVector({
      sample: { latitude: 30, longitude: 31, temperature: 25 },
      featureGroup: 'agriculture',
      sourceId: 'power',
      snapshot: 'test',
    });
    expect(row.provenance).toEqual(['power']);
  });
});

describe('AI outage is labeled, not disguised', () => {
  const chatbotRouter = require('../routes/chatbot');
  const aiRouter = require('../services/ai-router');

  function openApp() {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
      req.user = { sub: 'u1', role: 'viewer' };
      req.orgId = 'org-a';
      next();
    });
    app.use('/api/chatbot', chatbotRouter);
    return app;
  }

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('AI outage returns a 503 envelope with a labeled fallback, never fake model output', async () => {
    vi.spyOn(aiRouter, 'chat').mockRejectedValue(new Error('provider down'));
    const res = await request(openApp())
      .post('/api/chatbot/chat')
      .send({ message: 'what is the pm25 trend?' });
    // F-16: outage is a 503 (not a silent 200); the fallback stays labeled
    // and lives inside the canonical error envelope.
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('AI_UNAVAILABLE');
    expect(res.body.fallback.model).toBe('fallback');
    expect(res.body.fallback.response).toMatch(/temporarily offline/i);
  });
});

describe('public API provenance does not fabricate calibration or confidence', () => {
  it('omitted confidence → null (never a silent 0.5), last_calibrated null', () => {
    const prov = publicApi.buildProvenance(['waqi']);
    expect(prov.confidence_score).toBeNull();
    expect(prov.last_calibrated).toBeNull();
  });

  it('last_calibrated is echoed only from the reading\'s own calibration declaration', () => {
    const declared = publicApi.withProvenance(
      { coordinates: { latitude: 30, longitude: 31 }, reading: { pm25: 42, calibrated_at: '2026-06-01T00:00:00Z' } },
      ['waqi'],
      null
    );
    expect(declared.provenance.status).toBe('available');
    expect(declared.provenance.confidence_score).toBeNull();
    expect(declared.provenance.last_calibrated).toBe('2026-06-01T00:00:00Z');

    const undated = publicApi.withProvenance(
      { coordinates: { latitude: 30, longitude: 31 }, reading: { pm25: 42 } },
      ['waqi'],
      null
    );
    expect(undated.provenance.status).toBe('available');
    expect(undated.provenance.last_calibrated).toBeNull();
  });
});

describe('simulator output never actuates or alerts', () => {
  const automationEngine = require('../services/automation-engine');
  const alertEngine = require('../services/alert-engine');
  const db = require('../db');

  const automationRule = {
    id: 'sim-rule-1', name: 'sim pm25 cut-off', sensor: 'pm25', operator: '>',
    threshold: 50, enabled: true, severity: 'critical',
    action: { device: 'ESP32-Cairo-001', actuator: 'fan', command: 'on' },
  };
  const alertRule = {
    id: 'sim-alert-1', name: 'sim pm25 alert', sensor: 'pm25', operator: '>',
    threshold: 50, enabled: true, severity: 'critical',
  };

  afterEach(() => {
    automationEngine.reloadRules([]);
    alertEngine.reloadRules([]);
    alertEngine.clearCooldowns();
    vi.restoreAllMocks();
  });

  it('automation: a simulated reading (value far past threshold) is a full no-op', async () => {
    automationEngine.reloadRules([automationRule]);
    const executeAction = vi.spyOn(automationEngine, 'executeAction').mockResolvedValue();
    const triggerAlert = vi.spyOn(db, 'triggerAlert').mockResolvedValue({ id: 1 });
    const saveLog = vi.spyOn(db, 'saveAutomationLog').mockResolvedValue(null);
    const actuator = vi.spyOn(db, 'logActuatorCommand').mockResolvedValue(null);

    await automationEngine.evaluateRules({
      device: 'ESP32-Cairo-001',
      provenance: 'simulated',
      sensors: { pm25: 999 },
    });

    expect(executeAction).not.toHaveBeenCalled();
    expect(triggerAlert).not.toHaveBeenCalled();
    expect(saveLog).not.toHaveBeenCalled();
    expect(actuator).not.toHaveBeenCalled();
  });

  it('automation: the same reading without simulated provenance still evaluates', async () => {
    automationEngine.reloadRules([automationRule]);
    const executeAction = vi.spyOn(automationEngine, 'executeAction').mockResolvedValue();

    await automationEngine.evaluateRules({
      device: 'esp-real-1',
      provenance: 'measured',
      sensors: { pm25: 999 },
    });

    expect(executeAction).toHaveBeenCalledTimes(1);
  });

  it('alert: a simulated reading raises no alert and no broadcast', async () => {
    alertEngine.reloadRules([alertRule]);
    const triggerAlert = vi.spyOn(db, 'triggerAlert').mockResolvedValue({ id: 1 });
    const broadcast = vi.fn();
    alertEngine.setBroadcastAlert(broadcast);

    await alertEngine.evaluateAlertRules({
      device: 'ESP32-Cairo-001',
      provenance: 'simulated',
      sensors: { pm25: 999 },
    });

    expect(triggerAlert).not.toHaveBeenCalled();
    expect(broadcast).not.toHaveBeenCalled();
  });

  it('alert: undefined provenance keeps today\'s behavior (still evaluates)', async () => {
    alertEngine.reloadRules([{ ...alertRule, id: 'legacy-alert-1' }]);
    alertEngine.clearCooldowns();
    const triggerAlert = vi.spyOn(db, 'triggerAlert').mockResolvedValue({ id: 2 });
    const broadcast = vi.fn();
    alertEngine.setBroadcastAlert(broadcast);

    await alertEngine.evaluateAlertRules({
      device: 'esp-real-1',
      sensors: { pm25: 999 },
    });

    expect(triggerAlert).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledTimes(1);
  });
});
