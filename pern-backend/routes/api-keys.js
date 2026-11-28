/**
 * PERN v3 — API Key Management Routes (internal)
 * Register, list, and revoke public API keys via the authenticated console.
 */
const express = require('express');
const router = express.Router();
const publicApi = require('../services/public-api');
const { requireRole } = require('../middleware/rbac');
const { validate, z } = require('../middleware/validate');
const { sendError } = require('../middleware/error-handler');

const issueKeySchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  tier: z.enum(['free', 'starter', 'enterprise']),
});

router.get('/', requireRole('admin', 'supervisor'), async (req, res) => {
  const keys = await publicApi.listKeys();
  res.json({ keys });
});

router.post('/', requireRole('admin', 'supervisor'), validate(issueKeySchema), async (req, res) => {
  const { name, email, tier } = req.body || {};
  if (!name) return sendError(res, Object.assign(new Error('name is required'), { code: 'VALIDATION_ERROR' }), 400);
  const result = await publicApi.register({ name, email, tier });
  res.status(201).json(result);
});

router.post('/revoke', requireRole('admin', 'supervisor'), async (req, res) => {
  const { api_key } = req.body || {};
  if (!api_key) return sendError(res, Object.assign(new Error('api_key is required'), { code: 'VALIDATION_ERROR' }), 400);
  const ok = await publicApi.revoke(api_key);
  res.json({ revoked: ok });
});

module.exports = router;
