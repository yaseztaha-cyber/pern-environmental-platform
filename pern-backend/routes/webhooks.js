/**
 * Webhooks Routes — CRUD + test delivery for webhook integrations
 */

const express = require('express');
const router = express.Router();
const rateLimiter = require('../middleware/rate-limiter');
const { requireRole } = require('../middleware/rbac');
const { sendError } = require('../middleware/error-handler');
const { validate, z } = require('../middleware/validate');
const webhookDispatcher = require('../services/webhook-dispatcher');
const limiter = rateLimiter(60000, 20);

const webhookSchema = z.object({
  url: z.string().url(),
  events: z.array(z.string()).optional(),
  secret: z.string().optional(),
}).passthrough();

/**
 * @swagger
 * /webhooks:
 *   get:
 *     tags: [Webhooks]
 *     summary: List all configured webhooks
 *     responses:
 *       200:
 *         description: Array of webhook configurations
 */
router.get('/', requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    res.json(webhookDispatcher.listWebhooks());
  } catch (err) { sendError(res, err); }
});

/**
 * @swagger
 * /webhooks:
 *   post:
 *     tags: [Webhooks]
 *     summary: Create a new webhook
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [url]
 *             properties:
 *               url:
 *                 type: string
 *               events:
 *                 type: array
 *                 items:
 *                   type: string
 *               secret:
 *                 type: string
 *     responses:
 *       200:
 *         description: Created webhook
 */
router.post('/', limiter, requireRole('admin', 'supervisor'), validate(webhookSchema), async (req, res) => {
  try {
    const { url, events, secret } = req.body;
    if (!url) return sendError(res, Object.assign(new Error('url is required'), { code: 'VALIDATION_ERROR' }), 400);
    try { new URL(url); } catch { return sendError(res, Object.assign(new Error('Invalid URL'), { code: 'VALIDATION_ERROR' }), 400); }
    const webhook = webhookDispatcher.registerWebhook({ url, events, secret });
    res.json(webhook);
  } catch (err) { sendError(res, err); }
});

/**
 * @swagger
 * /webhooks/{id}:
 *   delete:
 *     tags: [Webhooks]
 *     summary: Delete a webhook
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Success
 *       404:
 *         description: Webhook not found
 */
router.delete('/:id', requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const removed = webhookDispatcher.removeWebhook(req.params.id);
    if (!removed) return sendError(res, Object.assign(new Error('Webhook not found'), { code: 'NOT_FOUND' }), 404);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

/**
 * @swagger
 * /webhooks/{id}/test:
 *   post:
 *     tags: [Webhooks]
 *     summary: Send a test payload to a webhook
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Delivery result
 */
router.post('/:id/test', limiter, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const result = await webhookDispatcher.sendTestPayload(req.params.id);
    if (result.error && !result.status) return sendError(res, Object.assign(new Error(result.error), { code: 'NOT_FOUND' }), 404);
    res.json(result);
  } catch (err) { sendError(res, err); }
});

module.exports = router;
