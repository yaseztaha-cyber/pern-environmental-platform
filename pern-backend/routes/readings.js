/**
 * Readings Routes — unified device ingestion endpoint
 */

const express = require('express');
const router = express.Router();
const logger = require('../utils/logger');
const rateLimiter = require('../middleware/rate-limiter');
const { withAuditLabel } = require('../middleware/audit-logger');
const { bruteForceProtection } = require('../middleware/brute-force');
const { authenticateDevice } = require('../middleware/device-auth');
const { sendError } = require('../middleware/error-handler');
const { invalidateCache } = require('../middleware/api-cache');

const sensorWriteLimiter = rateLimiter(60000, 120);
const isFailure = (req, body) => Boolean(body && body.error);

// Sequence-based de-duplication (per device, per process). Firmware retries and
// HTTP/MQTT overlap must not create duplicate rows. Single-instance scope is
// documented in the firmware integration notes.
const lastSeqByDevice = new Map();

router.post('/', sensorWriteLimiter, bruteForceProtection(isFailure), authenticateDevice, withAuditLabel('readings.ingest', 'reading'), async (req, res) => {
  const body = req.body || {};
  const device = body.device || body.deviceId || body.device_id || req.deviceId || null;
  const rawSensors = body.sensors || body.readings || null;

  if (!device || typeof device !== 'string' || device.trim().length < 3) {
    return sendError(res, Object.assign(new Error('Invalid device id (min 3 chars)'), { code: "VALIDATION_ERROR" }), 400);
  }

  // Monotonic sequence guard: a repeated or older seq is acknowledged but not stored.
  const seq = body.seq != null ? Number(body.seq) : (body.sequence != null ? Number(body.sequence) : null);
  if (Number.isFinite(seq)) {
    const prev = lastSeqByDevice.get(device.trim());
    if (prev != null && seq <= prev) {
      return res.json({ success: true, duplicate: true, device: device.trim(), seq, accepted: true });
    }
    lastSeqByDevice.set(device.trim(), seq);
  }

  if (!rawSensors || typeof rawSensors !== 'object' || Object.keys(rawSensors).length === 0) {
    return sendError(res, Object.assign(new Error('Invalid payload: expected { device, sensors: {} }'), { code: "VALIDATION_ERROR" }), 400);
  }

  const sensors = {};
  for (const [key, value] of Object.entries(rawSensors)) {
    // Number() (not parseFloat) so partial numerics like "12abc" are rejected
    // instead of silently truncated to 12.
    const num = typeof value === 'number' ? value : Number(value);
    if (typeof value === 'string' && value.trim() === '') {
      return sendError(res, Object.assign(new Error(`Sensor "${key}" must be numeric, got empty string`), { code: 'VALIDATION_ERROR' }), 400);
    }
    if (!Number.isFinite(num)) {
      return sendError(res, Object.assign(new Error(`Sensor "${key}" must be numeric, got ${JSON.stringify(value)}`), { code: 'VALIDATION_ERROR' }), 400);
    }
    sensors[key] = num;
  }

  const ingestReading = req.app.get('ingestReading');
  try {
    const result = await ingestReading({
      device: device.trim(),
      timestamp: body.timestamp ? Number(body.timestamp) : Date.now(),
      sensors,
      provenance: body.provenance,
      source: body.source,
      _source: 'http',
      seq: seq,
      fw_version: body.fw_version || null,
      device_health: body.device_health || null,
    });
    try { invalidateCache('GET:/api/sensors'); } catch { /* best-effort */ }
    try { invalidateCache('GET:/api/readings'); } catch { /* best-effort */ }
    if (result && result.stored === false) {
      return sendError(res, Object.assign(new Error('No valid sensor values'), { code: 'VALIDATION_ERROR', details: result.rejected }), 400);
    }
    res.json({
      success: true,
      device: device.trim(),
      timestamp: body.timestamp || Date.now(),
      count: result ? result.accepted : Object.keys(sensors).length,
      rejected: (result && result.rejected) || {},
      accepted: true,
    });
  } catch (e) {
    logger.error('[API] POST /api/readings ingest failed', { error: e.message });
    sendError(res, Object.assign(new Error('Failed to ingest reading'), { code: "INTERNAL_ERROR" }), 500);
  }
});

module.exports = router;
// Exposed so tests can reset the per-device sequence state between cases.
module.exports.lastSeqByDevice = lastSeqByDevice;
