/**
 * Alert Rules — Advanced rule builder with multi-condition JSONB support
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const rateLimiter = require('../middleware/rate-limiter');
const { requireRole } = require('../middleware/rbac');
const { sendError } = require('../middleware/error-handler');
const limiter = rateLimiter(60000, 30);

// In-memory fallback store for advanced alert rules
let advancedRules = [];
let nextRuleId = 1;

// The database is the source of truth when available; the in-memory array is
// only a fallback for environments without PostgreSQL (it is per-process and
// lost on restart, so DB-backed rules must be found here to stay mutable).
async function findRule(id) {
  if (db.isAvailable()) {
    try {
      const found = await db.pool.query(`SELECT * FROM advanced_alert_rules WHERE id = $1`, [id]);
      if (found.rows.length > 0) {
        const r = found.rows[0];
        return {
          ...r,
          conditions: typeof r.conditions === 'string' ? JSON.parse(r.conditions) : r.conditions,
          action: typeof r.action === 'string' ? JSON.parse(r.action) : r.action,
        };
      }
    } catch { /* fall through to memory */ }
  }
  return advancedRules.find(r => r.id === id) || null;
}

/**
 * @swagger
 * /api/alert-rules:
 *   get:
 *     tags: [Alert Rules]
 *     summary: List all advanced alert rules
 */
router.get('/', async (req, res) => {
  try {
    if (!req.orgId) {
      return sendError(res, Object.assign(new Error('Organization context required'), { code: 'ORG_REQUIRED' }), 403);
    }
    if (db.isAvailable()) {
      const orgId = req.orgId;
      const result = await db.pool.query(
        `SELECT * FROM advanced_alert_rules WHERE organization_id = $1 ORDER BY created_at DESC`,
        [orgId]
      );
      return res.json(result.rows.map(r => ({
        id: r.id,
        name: r.name,
        conditions: typeof r.conditions === 'string' ? JSON.parse(r.conditions) : r.conditions,
        logic: r.logic,
        action: typeof r.action === 'string' ? JSON.parse(r.action) : r.action,
        cooldown_minutes: r.cooldown_minutes,
        enabled: r.enabled,
        created_at: r.created_at,
      })));
    }
  } catch {
    // Fall through to in-memory
  }
  res.json(advancedRules);
});

/**
 * @swagger
 * /api/alert-rules:
 *   post:
 *     tags: [Alert Rules]
 *     summary: Create a new advanced alert rule
 */
router.post('/', limiter, requireRole('admin', 'supervisor'), async (req, res) => {
  const { name, conditions, logic, action, cooldown_minutes, enabled } = req.body;

  if (!name || !Array.isArray(conditions) || conditions.length === 0) {
    return sendError(res, Object.assign(new Error('name and at least one condition are required'), { code: 'VALIDATION_ERROR' }), 400);
  }

  if (!req.orgId) {
    return sendError(res, Object.assign(new Error('Organization context required'), { code: 'ORG_REQUIRED' }), 403);
  }

  const rule = {
    id: 'aar-' + Date.now(),
    name,
    conditions,
    logic: logic || 'AND',
    action: action || { type: 'notification', target: '' },
    cooldown_minutes: cooldown_minutes || 15,
    enabled: enabled !== false,
    organization_id: req.orgId,
    created_at: new Date().toISOString(),
  };

  let persisted = false;
  try {
    if (db.isAvailable()) {
      await db.pool.query(
        `INSERT INTO advanced_alert_rules (id, name, conditions, logic, action, cooldown_minutes, enabled, organization_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [rule.id, rule.name, JSON.stringify(rule.conditions), rule.logic,
         JSON.stringify(rule.action), rule.cooldown_minutes, rule.enabled, rule.organization_id]
      );
      persisted = true;
    }
  } catch {
    // In-memory fallback
  }

  // Keep the in-memory copy only when the DB was not written (GET prefers the
  // DB, so pushing both would grow memory without ever being read).
  if (!persisted) advancedRules.push(rule);
  res.json({ success: true, rule });
});

/**
 * @swagger
 * /api/alert-rules/{id}:
 *   put:
 *     tags: [Alert Rules]
 *     summary: Update an advanced alert rule
 */
router.put('/:id', limiter, requireRole('admin', 'supervisor'), async (req, res) => {
  const { id } = req.params;
  const updates = req.body;

  const rule = await findRule(id);

  if (!rule) {
    return sendError(res, Object.assign(new Error('Rule not found'), { code: 'NOT_FOUND' }), 404);
  }

  // Non-admins may only mutate rules from their own organization.
  if (req.user?.role !== 'admin' && req.orgId && rule.organization_id && rule.organization_id !== req.orgId) {
    return sendError(res, Object.assign(new Error('Rule not found'), { code: 'NOT_FOUND' }), 404);
  }

  if (updates.name !== undefined) rule.name = updates.name;
  if (updates.conditions !== undefined) rule.conditions = updates.conditions;
  if (updates.logic !== undefined) rule.logic = updates.logic;
  if (updates.action !== undefined) rule.action = updates.action;
  if (updates.cooldown_minutes !== undefined) rule.cooldown_minutes = updates.cooldown_minutes;
  if (updates.enabled !== undefined) rule.enabled = updates.enabled;

  try {
    if (db.isAvailable()) {
      await db.pool.query(
        `UPDATE advanced_alert_rules SET name = $2, conditions = $3, logic = $4, action = $5,
         cooldown_minutes = $6, enabled = $7 WHERE id = $1`,
        [id, rule.name, JSON.stringify(rule.conditions), rule.logic,
         JSON.stringify(rule.action), rule.cooldown_minutes, rule.enabled]
      );
    }
  } catch {
    // In-memory
  }

  res.json({ success: true, rule });
});

/**
 * @swagger
 * /api/alert-rules/{id}:
 *   delete:
 *     tags: [Alert Rules]
 *     summary: Delete an advanced alert rule
 */
router.delete('/:id', limiter, requireRole('admin', 'supervisor'), async (req, res) => {
  const { id } = req.params;
  const existing = await findRule(id);
  // Non-admins may only delete rules from their own organization.
  if (existing && req.user?.role !== 'admin' && req.orgId && existing.organization_id && existing.organization_id !== req.orgId) {
    return sendError(res, Object.assign(new Error('Rule not found'), { code: 'NOT_FOUND' }), 404);
  }
  advancedRules = advancedRules.filter(r => r.id !== id);

  try {
    if (db.isAvailable()) {
      await db.pool.query(`DELETE FROM advanced_alert_rules WHERE id = $1`, [id]);
    }
  } catch {
    // no-op
  }

  res.json({ success: true });
});

/**
 * @swagger
 * /api/alert-rules/{id}/test:
 *   post:
 *     tags: [Alert Rules]
 *     summary: Test a rule against current readings
 */
router.post('/:id/test', limiter, async (req, res) => {
  const { id } = req.params;
  const rule = await findRule(id);

  if (!rule) {
    return sendError(res, Object.assign(new Error('Rule not found'), { code: 'NOT_FOUND' }), 404);
  }

  // Get latest sensor readings for testing
  let readings = {};
  try {
    const latest = await db.getRecentReadings(5);
    if (latest.length > 0) {
      const sensors = latest[0].sensors || latest[0];
      readings = typeof sensors === 'object' ? sensors : {};
    }
  } catch {
    // Use empty readings
  }

  const results = rule.conditions.map(cond => {
    const sensorValue = readings[cond.sensor];
    const val = typeof sensorValue === 'number' ? sensorValue : parseFloat(sensorValue);
    let passed = false;

    if (isNaN(val)) {
      passed = false;
    } else {
      switch (cond.operator) {
        case '>': passed = val > cond.value; break;
        case '>=': passed = val >= cond.value; break;
        case '<': passed = val < cond.value; break;
        case '<=': passed = val <= cond.value; break;
        case '==': passed = val === cond.value; break;
        case '!=': passed = val !== cond.value; break;
        default: passed = false;
      }
    }

    return {
      sensor: cond.sensor,
      operator: cond.operator,
      threshold: cond.value,
      currentValue: isNaN(val) ? null : val,
      passed,
    };
  });

  const logicMet = rule.logic === 'AND'
    ? results.every(r => r.passed)
    : results.some(r => r.passed);

  res.json({
    ruleId: id,
    ruleName: rule.name,
    logic: rule.logic,
    triggered: logicMet,
    conditions: results,
    currentReadings: readings,
    testedAt: new Date().toISOString(),
  });
});

module.exports = router;
