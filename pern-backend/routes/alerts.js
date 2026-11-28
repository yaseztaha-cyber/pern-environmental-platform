/**
 * Alerts Routes — alert rules, alert history CRUD, and legacy alerts
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const logger = require('../utils/logger');
const rateLimiter = require('../middleware/rate-limiter');
const { requireRole } = require('../middleware/rbac');
const { withAuditLabel } = require('../middleware/audit-logger');
const { sendError } = require('../middleware/error-handler');
const { validate, z } = require('../middleware/validate');
const limiter = rateLimiter(60000, 40);
const coreWriteLimiter = rateLimiter(60000, 60);

const alertRuleSchema = z.object({
  sensorId: z.string().min(1).optional(),
  type: z.string().min(1).optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  name: z.string().min(1).optional(),
  sensor: z.string().min(1).optional(),
  operator: z.string().min(1).optional(),
  threshold: z.number().optional(),
});

const acknowledgeSchema = z.object({
  note: z.string().max(500).optional(),
  acknowledgedBy: z.string().optional(),
}).passthrough();

const alertIdParamSchema = z.object({
  id: z.string().min(1),
});

/**
 * @swagger
 * /alerts/rules:
 *   get:
 *     tags: [Alerts]
 *     summary: List alert rules
 *     responses:
 *       200:
 *         description: Array of alert rules
 */
router.get('/rules', async (req, res) => {
  try {
    if (!req.orgId) {
      return sendError(res, Object.assign(new Error('Organization context required'), { code: 'ORG_REQUIRED' }), 403);
    }
    const rules = await db.getAlertRules(req.orgId);
    res.json(rules);
  } catch (err) { sendError(res, err, 503); }
});

/**
 * @swagger
 * /alerts/rules:
 *   post:
 *     tags: [Alerts]
 *     summary: Create or update an alert rule
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               sensor:
 *                 type: string
 *               operator:
 *                 type: string
 *               threshold:
 *                 type: number
 *               severity:
 *                 type: string
 *     responses:
 *       200:
 *         description: Alert rule saved
 */
router.post('/rules', limiter, requireRole('admin', 'supervisor'), validate(alertRuleSchema), async (req, res) => {
  if (!req.orgId) {
    return sendError(res, Object.assign(new Error('Organization context required'), { code: 'ORG_REQUIRED' }), 403);
  }
  const rule = {
    id: req.body.id || 'ar-' + Date.now(),
    name: req.body.name,
    sensor: req.body.sensor,
    operator: req.body.operator,
    threshold: req.body.threshold,
    severity: req.body.severity || 'warning',
    notification_channels: req.body.notification_channels || ['ntfy'],
    enabled: req.body.enabled !== false,
    organization_id: req.orgId,
  };
  try {
    await db.saveAlertRule(rule);
    res.json({ success: true, rule });
  } catch (err) { sendError(res, err); }
});

router.delete('/rules/:id', limiter, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    // Non-admins may only delete rules from their own organization.
    if (req.user?.role !== 'admin' && req.orgId) {
      const rules = await db.getAlertRules(req.orgId);
      if (!rules.some(r => r.id === req.params.id)) {
        return sendError(res, Object.assign(new Error('Rule not found'), { code: 'NOT_FOUND' }), 404);
      }
    }
    await db.deleteAlertRule(req.params.id);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

/**
 * @swagger
 * /alerts/history:
 *   get:
 *     tags: [Alerts]
 *     summary: Get alert history
 *     parameters:
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *       - in: query
 *         name: severity
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Array of alert history entries
 */
router.get('/history', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 50, 500);
    const history = await db.getAlertHistory({ limit, severity: req.query.severity, deviceId: req.query.device });
    res.json(history);
  } catch (err) { sendError(res, err, 503); }
});

router.post('/history/:id/acknowledge', limiter, validate(alertIdParamSchema, 'params'), validate(acknowledgeSchema), async (req, res) => {
  try {
    await db.acknowledgeAlertHistory(req.params.id, req.userId || 'unknown');
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.get('/stats', async (req, res) => {
  try {
    const days = Math.min(parseInt(req.query.days) || 30, 90);
    const { rows } = await db.pool.query(`
      SELECT severity, acknowledged, COUNT(*)::int as count
      FROM alert_history
      WHERE triggered_at > NOW() - INTERVAL '${days} days'
      GROUP BY severity, acknowledged
    `);
    
    const stats = { total: 0, bySeverity: {}, acknowledged: 0, unacknowledged: 0 };
    for (const row of rows) {
      stats.total += row.count;
      stats.bySeverity[row.severity] = (stats.bySeverity[row.severity] || 0) + row.count;
      if (row.acknowledged) stats.acknowledged += row.count;
      else stats.unacknowledged += row.count;
    }
    res.json(stats);
  } catch (err) {
    logger.warn('[Alerts] stats failed', { error: err.message });
    sendError(res, err, 503);
  }
});

// ============================================================
// Legacy Alerts (backward compat — previously inline in server.js)
// ============================================================

router.get('/', async (req, res) => {
  try {
    const rows = await db.getAlerts(req.query.device, 50);
    res.json(rows.map(r => ({
      id: r.id, deviceId: r.device_id, sensor: r.sensor, level: r.level,
      title: r.title, detail: r.detail, acknowledged: r.acknowledged, createdAt: r.created_at,
    })));
  } catch (err) {
    sendError(res, err, 503);
  }
});

router.post('/', coreWriteLimiter, withAuditLabel('alert.create', 'alert'), async (req, res) => {
  try {
    const row = await db.saveAlert(req.body);
    res.json({ success: true, id: row.id });
  } catch (e) {
    sendError(res, e);
  }
});

router.post('/:id/acknowledge', coreWriteLimiter, validate(alertIdParamSchema, 'params'), validate(acknowledgeSchema), async (req, res) => {
  try {
    await db.acknowledgeAlert(req.params.id);
    res.json({ success: true });
  } catch (e) {
    sendError(res, e);
  }
});

module.exports = router;
