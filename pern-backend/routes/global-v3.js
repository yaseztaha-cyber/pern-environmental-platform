/** PERN v3 — Global Intelligence Routes */
const express = require('express');
const router = express.Router();
const rateLimiter = require('../middleware/rate-limiter');
const satelliteEngine = require('../services/satellite-engine');
const globalIngestion = require('../services/global-ingestion');
const trustEngine = require('../services/trust-engine');
const complianceEngine = require('../services/compliance-engine');
const windEngine = require('../services/wind-engine');
const db = require('../db');
const { validate, z } = require('../middleware/validate');
const { requireRole } = require('../middleware/rbac');
const { authenticateDevice } = require('../middleware/device-auth');
const { sendError } = require('../middleware/error-handler');

const ingestLimiter = rateLimiter(60000, 120);
// Compute-heavy triggers (fan out to engines/upstream fetches).
const computeLimiter = rateLimiter(60000, 30);

// Virtual-sensor tenant scope: admins see every organization's pins; other
// roles only see pins created under their own organization (JWT org claim,
// falling back to the tenant-resolved org, then the default org). A null
// return means "no scoping applied".
function _viewerOrg(req) {
  if (req.user?.role === 'admin') return null;
  return req.user?.organization_id || req.orgId || 'default';
}

const scheduleScanSchema = z.object({
  bounds: z.object({
    north: z.number(),
    south: z.number(),
    east: z.number(),
    west: z.number(),
  }),
  interval: z.number().positive().optional(),
});

// ── Edge Ingest (pern-edge/agent.js flush target) ──
// Accepts the edge batch shape { readings: [...], source, deviceId } as well
// as the canonical single-reading shape { device, sensors }. Every reading
// flows through the canonical ingestion pipeline (same as /api/readings and
// /api/persistence/readings) so no ingest path bypasses shared logic.
router.post('/ingest', ingestLimiter, authenticateDevice, async (req, res) => {
  try {
    const ingestReading = req.app ? req.app.get('ingestReading') : null;
    const body = req.body || {};
    const batch = Array.isArray(body.readings) ? body.readings : (body.device || body.sensors ? [body] : []);
    if (batch.length === 0) {
      return sendError(res, Object.assign(new Error('readings array or { device, sensors } required'), { code: 'VALIDATION_ERROR' }), 400);
    }
    const source = body.source || 'edge-agent';
    let accepted = 0;
    for (const item of batch.slice(0, 500)) {
      const device = item.device || item.deviceId || body.deviceId || body.device || 'edge-device';
      const sensors = item.sensors || item.readings || item.parameters || null;
      if (!sensors || typeof sensors !== 'object') continue;
      const numeric = {};
      for (const [k, v] of Object.entries(sensors)) {
        const n = typeof v === 'number' ? v : Number.parseFloat(v);
        if (Number.isFinite(n)) numeric[k] = n;
      }
      if (Object.keys(numeric).length === 0) continue;
      const reading = {
        device: String(device),
        timestamp: item.timestamp || item.received_at || body.timestamp || Date.now(),
        sensors: numeric,
        provenance: item.provenance || body.provenance,
        source: item.source || body.source || source,
        _source: source === 'edge-agent' ? 'adapter' : 'http',
      };
      if (ingestReading) {
        await ingestReading(reading);
      } else {
        const db = require('../db');
        await db.saveSensorReading(reading);
      }
      accepted++;
    }
    res.json({ success: true, accepted, source });
  } catch (err) {
    sendError(res, err, 500);
  }
});

// ── Satellite / Virtual Sensors ──
router.post('/virtual-sensors', requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const { lat, lng, name } = req.body;
    if (lat === undefined || lng === undefined) return sendError(res, Object.assign(new Error('lat and lng required'), { code: 'VALIDATION_ERROR' }), 400);
    const organizationId = req.user?.organization_id || req.orgId || 'default';
    const sensor = await satelliteEngine.createVirtualSensor(lat, lng, name, organizationId);
    // Best-effort durable registry row carrying the tenant. A DB outage
    // never fails the request — the in-memory pin is already live.
    await db.createVirtualSensor({
      sourceType: 'sentinel_5p',
      latitude: lat,
      longitude: lng,
      gridCell: `pin_${Math.round(lat * 100)}_${Math.round(lng * 100)}`,
      parameters: sensor.parameters,
      sourceId: sensor.id,
      organizationId,
    });
    res.status(201).json(sensor);
  } catch (err) {
    sendError(res, err, 500);
  }
});
router.get('/virtual-sensors', (req, res) => {
  res.json(satelliteEngine.listVirtualSensors(req.query.region, req.query.type, _viewerOrg(req)));
});
router.post('/virtual-sensors/schedule', validate(scheduleScanSchema), (req, res) => {
  // Request timeout guard: satellite scans fan out to 25 sensor creations
  // (each may hit the network), so fail fast instead of hanging the request.
  const REQUEST_TIMEOUT_MS = 25000;
  let settled = false;
  const timer = setTimeout(() => {
    if (!settled) {
      settled = true;
      const err = new Error('Regional scan timed out');
      err.code = 'SCAN_TIMEOUT';
      sendError(res, err, 503);
    }
  }, REQUEST_TIMEOUT_MS);
  if (req.on) {
    req.on('close', () => { clearTimeout(timer); });
  }
  satelliteEngine.scheduleRegionalScan(req.body.bounds, req.body.interval).then(r => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    res.json(r);
  }).catch((err) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    sendError(res, err, 500);
  });
});
router.get('/virtual-sensors/coverage', (req, res) => {
  res.json(satelliteEngine.getCoverage());
});
router.get('/virtual-sensors/:id', async (req, res) => {
  const viewerOrg = _viewerOrg(req);
  const s = satelliteEngine.getVirtualSensor(req.params.id);
  if (s) {
    if (viewerOrg && (s.organization_id || 'default') !== viewerOrg) {
      // Cross-tenant pins are hidden behind the same NOT_FOUND envelope.
      return sendError(res, Object.assign(new Error('Not found'), { code: 'NOT_FOUND' }), 404);
    }
    return res.json(s);
  }
  // Fall back to the durable registry (serial ids assigned by ingestion).
  try {
    const rows = await db.getVirtualSensors({ id: req.params.id, organizationId: viewerOrg });
    if (rows.length > 0) return res.json(rows[0]);
  } catch { /* handled below */ }
  return sendError(res, Object.assign(new Error('Not found'), { code: 'NOT_FOUND' }), 404);
});
router.delete('/virtual-sensors/:id', requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const id = req.params.id;
    const viewerOrg = _viewerOrg(req);
    const registered = satelliteEngine.getVirtualSensor(id);
    if (registered && viewerOrg && (registered.organization_id || 'default') !== viewerOrg) {
      return sendError(res, Object.assign(new Error('Not found'), { code: 'NOT_FOUND' }), 404);
    }
    let removed = registered ? satelliteEngine.dropVirtualSensor(id) : false;
    // Best-effort durable removal: the serial row matching this id's registry
    // entry (source_id) or a raw serial id. external_readings keep their
    // observations (FK is ON DELETE SET NULL — history is preserved).
    const dbRow = await db.deleteVirtualSensor(id, { organizationId: viewerOrg });
    removed = removed || Boolean(dbRow);
    if (!removed) {
      return sendError(res, Object.assign(new Error('Not found'), { code: 'NOT_FOUND' }), 404);
    }
    return res.json({ deleted: true, id });
  } catch (err) {
    sendError(res, err, 500);
  }
});

// ── Global Ingestion ──
router.get('/ingestion/sources', (req, res) => {
  res.json(globalIngestion.listSources(req.query.active === 'true'));
});
router.post('/ingestion/scan', computeLimiter, (req, res) => {
  const { lat, lng } = req.body;
  if (lat === undefined || lng === undefined) return sendError(res, Object.assign(new Error('lat and lng required'), { code: 'VALIDATION_ERROR' }), 400);
  globalIngestion.runGlobalScan(lat, lng).then(r => res.json(r));
});
router.get('/ingestion/readings', (req, res) => {
  res.json(globalIngestion.getStoredReadings(req.query.source, parseInt(req.query.limit) || 100));
});
router.get('/ingestion/stats', (req, res) => {
  res.json(globalIngestion.getStats());
});

// ── Trust & Calibration ──
router.get('/trust/scores', (req, res) => res.json(trustEngine.getAllScores()));
router.get('/trust/scores/:sourceType', (req, res) => {
  const s = trustEngine.getScore(req.params.sourceType);
  s ? res.json(s) : sendError(res, Object.assign(new Error('No score for source type'), { code: 'NOT_FOUND' }), 404);
});
router.get('/trust/anomalies', (req, res) => res.json(trustEngine.getAnomalies(parseInt(req.query.limit) || 50)));
router.post('/trust/recalibrate', computeLimiter, (req, res) => res.json(trustEngine.recalibrate(req.body.readings || [])));

// ── Geo-Compliance ──
router.get('/compliance/frameworks', (req, res) => res.json(complianceEngine.listFrameworks()));
router.get('/compliance/frameworks/:country', (req, res) => {
  const fw = complianceEngine.getFramework(req.params.country);
  fw ? res.json(fw) : sendError(res, Object.assign(new Error('Framework not found'), { code: 'NOT_FOUND' }), 404);
});
router.post('/compliance/detect', (req, res) => {
  const { lat, lng } = req.body;
  if (lat === undefined || lng === undefined) return sendError(res, Object.assign(new Error('lat and lng required'), { code: 'VALIDATION_ERROR' }), 400);
  const country = complianceEngine.detectCountry(lat, lng);
  res.json({ country_code: country, framework: complianceEngine.getFramework(country) });
});
router.post('/compliance/report', (req, res) => {
  const { orgId, lat, lng, readings } = req.body;
  res.json(complianceEngine.generateReport(orgId || req.orgId || 'default', lat || 30, lng || 31, readings || {}));
});
router.get('/compliance/check/:country', (req, res) => {
  const readings = req.query;
  res.json(complianceEngine.checkCompliance(req.params.country, readings));
});
router.get('/compliance/history', (req, res) => {
  res.json(complianceEngine.getHistory(parseInt(req.query.limit) || 50, req.query.country));
});
router.get('/compliance/trends', (req, res) => {
  res.json(complianceEngine.getTrends(req.query.country, parseInt(req.query.days) || 7));
});
router.get('/compliance/stats', (req, res) => {
  res.json(complianceEngine.getStats());
});

// ── Wind & Plume ──
router.get('/wind/forecast', (req, res) => {
  const { lat, lng } = req.query;
  windEngine.fetchForecast(parseFloat(lat || 30), parseFloat(lng || 31)).then(d => res.json(d)).catch((err) => sendError(res, err, 500));
});
router.get('/wind/trajectory', (req, res) => {
  const { lat, lng, pollutant, hours } = req.query;
  res.json(windEngine.calculatePlumePath(parseFloat(lat || 30), parseFloat(lng || 31), pollutant, parseInt(hours) || 24));
});
router.get('/wind/upstream', (req, res) => {
  const { lat, lng, radius } = req.query;
  res.json(windEngine.findUpstreamSources(parseFloat(lat || 30), parseFloat(lng || 31), parseFloat(radius) || 50));
});
router.get('/wind/downwind', (req, res) => {
  const { lat, lng, pollutant } = req.query;
  res.json(windEngine.predictDownwindImpact(parseFloat(lat || 30), parseFloat(lng || 31), pollutant));
});
router.get('/wind/plume-events', (req, res) => res.json(windEngine.getPlumeEvents()));

module.exports = router;
