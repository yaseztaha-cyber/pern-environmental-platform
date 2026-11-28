/**
 * Automation Rules Routes — CRUD for automation rules and logs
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

const coreWriteLimiter = rateLimiter(60000, 60);

const automationRuleSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  sensor: z.string().optional(),
  operator: z.string().optional(),
  threshold: z.any().optional(),
  action: z.any().optional(),
  enabled: z.any().optional(),
}).passthrough();

router.get('/rules', async (req, res) => {
  try {
    const rules = await db.getAutomationRules();
    const fallback = req.app.get('automationRules') || [];
    res.json(rules.length > 0 ? rules : fallback);
  } catch {
    const fallback = req.app.get('automationRules') || [];
    res.json(fallback);
  }
});

router.post('/rules', coreWriteLimiter, requireRole('admin', 'supervisor'), withAuditLabel('rule.save', 'automation_rule'), validate(automationRuleSchema), async (req, res) => {
  const rule = { ...req.body, id: req.body.id || 'r' + Date.now() };
  const automationRules = req.app.get('automationRules') || [];
  const automationEngine = require('../services/automation-engine');
  try {
    await db.saveAutomationRule(rule);
    automationRules.push(rule);
    automationEngine.reloadRules(automationRules);
    res.json(rule);
  } catch (e) {
    sendError(res, e);
  }
});

router.delete('/rules/:id', coreWriteLimiter, requireRole('admin'), withAuditLabel('rule.delete', 'automation_rule'), async (req, res) => {
  const automationRules = req.app.get('automationRules') || [];
  const automationEngine = require('../services/automation-engine');
  try {
    const filtered = automationRules.filter(r => r.id !== req.params.id);
    req.app.set('automationRules', filtered);
    await db.deleteAutomationRule(req.params.id);
    automationEngine.reloadRules(filtered);
    res.json({ success: true });
  } catch (e) {
    sendError(res, e);
  }
});

router.get('/logs', async (req, res) => {
  try {
    const logs = await db.getAutomationLogs();
    const fallback = req.app.get('automationLogs') || [];
    res.json(logs.length > 0 ? logs : fallback);
  } catch {
    const fallback = req.app.get('automationLogs') || [];
    res.json(fallback);
  }
});

module.exports = router;
