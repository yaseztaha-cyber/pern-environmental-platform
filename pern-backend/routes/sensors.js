/**
 * Sensors Routes — sensor readings retrieval and ingestion
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const logger = require('../utils/logger');
const rateLimiter = require('../middleware/rate-limiter');
const { withAuditLabel } = require('../middleware/audit-logger');
const { bruteForceProtection } = require('../middleware/brute-force');
const { validate, z } = require('../middleware/validate');
const { PROVENANCE_VALUES } = require('../lib/provenance');
const { authenticateDevice } = require('../middleware/device-auth');
const { sendError } = require('../middleware/error-handler');
const { invalidateCache } = require('../middleware/api-cache');

const sensorWriteLimiter = rateLimiter(60000, 120);
const isFailure = (req, body) => Boolean(body && body.error);

// Zod replacement for the hand-rolled middleware/validator.js (deleted):
// same shape ({ device?, sensors }), non-mutating, unknown fields preserved
// via .passthrough() since validate() replaces req.body with parsed data.
// Sensor values are number|string only — no z.coerce.number(), which turned
// { pm25: null } (firmware sensor-error marker) into pm25 = 0. Semantic
// validation (NaN, impossible ranges, key hygiene) happens centrally in
// ingestReading via lib/sensor-validation so every transport is covered.
const sensorReadingSchema = z.object({
  device: z.string().min(3).optional(),
  timestamp: z.union([z.number(), z.string()]).optional(),
  sensors: z.record(z.string(), z.union([z.number(), z.string()])),
  provenance: z.enum(PROVENANCE_VALUES).optional(),
  source: z.string().max(100).optional(),
}).passthrough();

router.get('/', async (req, res) => {
  try {
    const dbReadings = await db.getRecentReadings(40);
    const normalized = dbReadings.map(r => ({ ...r, device: r.device_id || r.device }));
    const fallback = req.app.get('sensorReadings') || [];
    res.json(normalized.length > 0 ? normalized : fallback.slice(0, 30));
  } catch {
    const fallback = req.app.get('sensorReadings') || [];
    res.json(fallback.slice(0, 30));
  }
});

router.post('/', sensorWriteLimiter, bruteForceProtection(isFailure), validate(sensorReadingSchema), authenticateDevice, withAuditLabel('sensors.ingest', 'sensor_reading'), async (req, res) => {
  const reading = req.body;
  if (!reading || typeof reading !== 'object' || !reading.sensors || typeof reading.sensors !== 'object') {
    return sendError(res, Object.assign(new Error('Invalid reading: expected { device?, sensors: {} }'), { code: "VALIDATION_ERROR" }), 400);
  }
  const ingestReading = req.app.get('ingestReading');
  try {
    const result = await ingestReading({
      device: reading.device || 'http-device',
      timestamp: reading.timestamp || Date.now(),
      sensors: reading.sensors,
      provenance: reading.provenance,
      source: reading.source,
      _source: 'http',
    });
    try { invalidateCache('GET:/api/sensors'); } catch { /* best-effort */ }
    try { invalidateCache('GET:/api/readings'); } catch { /* best-effort */ }
    if (result && result.stored === false) {
      return sendError(res, Object.assign(new Error('No valid sensor values'), { code: 'VALIDATION_ERROR', details: result.rejected }), 400);
    }
    res.json({ success: true, accepted: result ? result.accepted : Object.keys(reading.sensors).length, rejected: (result && result.rejected) || {} });
  } catch (e) {
    logger.error('[API] POST /api/sensors ingest failed', { error: e.message });
    sendError(res, Object.assign(new Error('Failed to ingest reading'), { code: "INTERNAL_ERROR" }), 500);
  }
});

module.exports = router;
