/**
 * Thresholds Routes — alert threshold configuration
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const rateLimiter = require('../middleware/rate-limiter');
const { requireRole } = require('../middleware/rbac');
const { withAuditLabel } = require('../middleware/audit-logger');
const { sendError } = require('../middleware/error-handler');
const { invalidateCache } = require('../middleware/api-cache');
const { validate, z } = require('../middleware/validate');

const coreWriteLimiter = rateLimiter(60000, 60);

const thresholdSchema = z.object({
  sensor: z.string().min(1),
  min: z.any().optional(),
  max: z.any().optional(),
  enabled: z.any().optional(),
}).passthrough();

router.get('/', async (req, res) => {
  try {
    const rows = await db.getThresholds();
    res.json(rows);
  } catch (err) {
    sendError(res, err, 503);
  }
});

router.post('/', coreWriteLimiter, requireRole('admin', 'supervisor'), withAuditLabel('threshold.save', 'threshold'), validate(thresholdSchema), async (req, res) => {
  const { sensor, min, max, enabled } = req.body;
  if (!sensor) return sendError(res, Object.assign(new Error('sensor required'), { code: 'VALIDATION_ERROR' }), 400);
  try {
    await db.saveThreshold(sensor, min, max, enabled !== false);
    try { invalidateCache('GET:/api/sensors'); } catch { /* best-effort */ }
    res.json({ success: true });
  } catch (e) {
    sendError(res, e);
  }
});

module.exports = router;
