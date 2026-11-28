/**
 * Notifications Routes — notification preferences and sending
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const dispatcher = require('../services/notification-dispatcher');
const { requireRole, requireOwnership } = require('../middleware/rbac');
const rateLimiter = require('../middleware/rate-limiter');
const { sendError } = require('../middleware/error-handler');
const limiter = rateLimiter(60000, 30);

/**
 * @swagger
 * /notifications/preferences/{userId}:
 *   get:
 *     tags: [Notifications]
 *     summary: Get notification preferences for a user
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *         description: User ID
 *     responses:
 *       200:
 *         description: User notification preferences
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   channel:
 *                     type: string
 *                   enabled:
 *                     type: boolean
 */
router.get('/preferences/:userId', requireOwnership(req => req.params.userId), async (req, res) => {
  try {
    const prefs = await db.getNotificationPreferences(req.params.userId);
    res.json(prefs);
  } catch (err) { sendError(res, err); }
});

/**
 * @swagger
 * /notifications/preferences:
 *   post:
 *     tags: [Notifications]
 *     summary: Save notification preferences
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [userId, channel]
 *             properties:
 *               userId:
 *                 type: string
 *               channel:
 *                 type: string
 *                 description: Notification channel (e.g. email, push, websocket)
 *               enabled:
 *                 type: boolean
 *               config:
 *                 type: object
 *     responses:
 *       200:
 *         description: Preferences saved
 */
router.post('/preferences', limiter, async (req, res) => {
  try {
    // Non-admin callers may only save their own preferences; admins may
    // manage any user. The owner id always comes from the verified identity.
    const body = { ...req.body };
    if (req.user?.role !== 'admin' && req.user?.role !== 'supervisor') {
      body.user_id = req.user?.sub ?? req.user?.id;
    }
    await db.saveNotificationPreference(body);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.delete('/preferences/:userId/:channel', limiter, requireRole('admin', 'supervisor'), requireOwnership(req => req.params.userId), async (req, res) => {
  try {
    await db.deleteNotificationPreference(req.params.userId, req.params.channel);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.post('/send', limiter, requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const results = await dispatcher.dispatch(req.body);
    res.json({ success: true, results });
  } catch (err) { sendError(res, err); }
});

router.get('/status', (req, res) => {
  res.json({ channels: dispatcher.getChannelStatus(), clients: dispatcher.getWsClientCount() });
});

router.get('/log', (req, res) => {
  res.json({ entries: dispatcher.getDispatchLog(parseInt(req.query.limit) || 50) });
});

module.exports = router;
