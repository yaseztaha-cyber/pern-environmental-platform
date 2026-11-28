/**
 * Firmware Routes — firmware version management
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireRole } = require('../middleware/rbac');
const rateLimiter = require('../middleware/rate-limiter');
const { sendError } = require('../middleware/error-handler');

// Device-initiated update checks stay open (machine path, like ingest) but
// rate-limited; human management (POST/DELETE) is role-gated above.
const updateCheckLimiter = rateLimiter(60000, 60);

/**
 * @swagger
 * /firmware:
 *   get:
 *     tags: [Firmware]
 *     summary: List all firmware versions
 *     parameters:
 *       - in: query
 *         name: deviceType
 *         schema:
 *           type: string
 *         description: Filter by device type
 *     responses:
 *       200:
 *         description: Array of firmware versions
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id:
 *                     type: string
 *                   version:
 *                     type: string
 *                   deviceType:
 *                     type: string
 *                   releasedAt:
 *                     type: string
 */
router.get('/', async (req, res) => {
  try {
    const versions = await db.getFirmwareVersions(req.query.deviceType);
    res.json(versions);
  } catch (err) { sendError(res, err); }
});

router.get('/latest/:deviceType', async (req, res) => {
  try {
    const fw = await db.getLatestFirmware(req.params.deviceType);
    res.json(fw || null);
  } catch (err) { sendError(res, err); }
});

/**
 * @swagger
 * /firmware:
 *   post:
 *     tags: [Firmware]
 *     summary: Upload a new firmware version
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [version, deviceType]
 *             properties:
 *               version:
 *                 type: string
 *                 description: Semantic version string
 *               deviceType:
 *                 type: string
 *                 description: Target device type
 *               changelog:
 *                 type: string
 *               fileUrl:
 *                 type: string
 *     responses:
 *       200:
 *         description: Firmware version saved
 *       403:
 *         description: Admin or supervisor role required
 */
router.post('/', requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    await db.saveFirmwareVersion(req.body);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    await db.deleteFirmwareVersion(req.params.id);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.post('/:deviceId/update', updateCheckLimiter, async (req, res) => {
  try {
    const fw = await db.getLatestFirmware(req.body.deviceType || 'ESP32');
    if (!fw) return sendError(res, Object.assign(new Error('No firmware available'), { code: 'NOT_FOUND' }), 404);
    await db.upsertDeviceMetadata({ device_id: req.params.deviceId, firmware_version: fw.version });
    await db.updateDeviceConfigPush(req.params.deviceId);
    res.json({ success: true, version: fw.version });
  } catch (err) { sendError(res, err); }
});

module.exports = router;
