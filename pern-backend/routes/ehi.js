/**
 * EHI History Routes — Environmental Health Index time-series
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const logger = require('../utils/logger');
const rateLimiter = require('../middleware/rate-limiter');
const { sendError } = require('../middleware/error-handler');
const { requireRole } = require('../middleware/rbac');
const { invalidateCache } = require('../middleware/api-cache');

const coreWriteLimiter = rateLimiter(60000, 60);

router.post('/', coreWriteLimiter, requireRole('admin', 'supervisor', 'researcher'), async (req, res) => {
  const { deviceId, ehi, category } = req.body;
  if (typeof ehi !== 'number') return sendError(res, Object.assign(new Error('ehi required'), { code: 'VALIDATION_ERROR' }), 400);
  try {
    await db.saveEHIHistory(deviceId, ehi, category);
    try { invalidateCache('GET:/api/ehi'); } catch { /* best-effort */ }
    res.json({ success: true });
  } catch (e) {
    sendError(res, e);
  }
});

router.get('/', async (req, res) => {
  const deviceId = req.query.device;
  const { from, to } = req.query;
  try {
    let rows;
    if (deviceId) {
      rows = await db.getEHIHistory(deviceId, 500, { from, to });
    } else {
      // Single batched query (avoids N+1 sequential getEHIHistory calls).
      const { rows: filteredDevices } = await db.pool.query('SELECT id FROM devices ORDER BY name LIMIT 20');
      const deviceIds = filteredDevices.map(r => r.id);
      rows = deviceIds.length > 0
        ? await db.getEHIHistoryBatch(deviceIds, 500, { from, to })
        : [];
    }
    res.json(rows.map(r => ({ ehi: Number(r.ehi), category: r.category, recordedAt: r.recorded_at })));
  } catch (err) {
    sendError(res, err, 503);
  }
});

module.exports = router;
