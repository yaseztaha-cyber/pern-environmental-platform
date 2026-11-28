/**
 * Data Retention Policy Routes (Task 7.4)
 * GET /    — list policies
 * POST /   — create/update policy
 * DELETE /:id — delete policy
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireRole } = require('../middleware/rbac');
const { sendError } = require('../middleware/error-handler');
const { validate, z } = require('../middleware/validate');

const retentionSchema = z.object({
  table_name: z.string().min(1),
  retention_days: z.coerce.number().int().positive(),
  enabled: z.boolean().optional(),
  organization_id: z.string().optional(),
}).passthrough();

router.get('/', async (req, res) => {
  try {
    const policies = await db.getDataRetentionPolicies(req.orgId);
    res.json(policies);
  } catch (err) { sendError(res, err, 503); }
});

router.post('/', requireRole('admin', 'supervisor'), validate(retentionSchema), async (req, res) => {
  const { table_name, retention_days, enabled } = req.body;
  if (!table_name) return sendError(res, Object.assign(new Error('table_name is required'), { code: 'VALIDATION_ERROR' }), 400);
  if (retention_days === undefined || retention_days === null) {
    return sendError(res, Object.assign(new Error('retention_days is required'), { code: 'VALIDATION_ERROR' }), 400);
  }
  try {
    await db.saveDataRetentionPolicy({
      organization_id: req.orgId || 'default',
      sensor: table_name,
      retention_days: Number(retention_days),
      enabled: enabled !== false,
    });
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    await db.deleteDataRetentionPolicy(req.params.id);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

module.exports = router;
