/**
 * Devices Routes — device CRUD and metadata
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const logger = require('../utils/logger');
const rateLimiter = require('../middleware/rate-limiter');
const { generateApiKey, sha256 } = require('../middleware/device-auth');
const { normalizeDeviceConfig, DEFAULT_CONFIG } = require('../services/device-config');
const { buildOtaMessages, publishOta } = require('../services/mqtt-ota');
const { sendError } = require('../middleware/error-handler');
const { invalidateCache } = require('../middleware/api-cache');
const { validate, z } = require('../middleware/validate');
const { requireRole } = require('../middleware/rbac');
const limiter = rateLimiter(60000, 60);
// Fleet operations: admin full control, supervisor oversight, operator field ops.
// Reads stay open to any authenticated identity (global authenticateToken).

const fleetWrite = requireRole('admin', 'supervisor', 'operator');

const createDeviceSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  type: z.string().min(1),
}).passthrough();

// Permissive update schemas (.passthrough() preserves unknown fields since
// validate() replaces req.body with the parsed result).
const updateDeviceSchema = z.object({
  name: z.string().min(1).optional(),
  type: z.string().optional(),
  status: z.string().optional(),
  region: z.string().optional(),
}).passthrough();

const deviceMetadataSchema = z.object({
  firmware_version: z.string().optional(),
  location_lat: z.union([z.number(), z.string()]).optional(),
  location_lng: z.union([z.number(), z.string()]).optional(),
  description: z.string().optional(),
  tags: z.array(z.string()).optional(),
  config: z.object({}).passthrough().optional(),
}).passthrough();

const deviceLocationSchema = z.object({
  lat: z.coerce.number(),
  lng: z.coerce.number(),
}).passthrough();

const deviceActuatorSchema = z.object({
  actuator: z.string().min(1),
  action: z.string().optional(),
  command: z.string().optional(),
  params: z.object({}).passthrough().optional(),
}).passthrough();

const deviceConfigSchema = z.object({}).passthrough();

const deviceOtaSchema = z.object({
  firmware: z.string().min(1),
  version: z.string().optional(),
}).passthrough();

// Static routes MUST come before /:id to avoid shadowing

/**
 * @swagger
 * /devices/locations/all:
 *   get:
 *     tags: [Devices]
 *     summary: Get all device locations with metadata
 *     responses:
 *       200:
 *         description: Array of device locations
 */
router.get('/locations/all', async (req, res) => {
  try {
    const { rows: devices } = await db.pool.query(`
      SELECT d.id, d.name, d.type, d.status, d.source_type,
             dm.location_lat, dm.location_lng, dm.description, dm.firmware_version, dm.tags,
             dr.provenance as latest_provenance,
             json_build_object('sensors', dr.sensors) as latest_reading
      FROM devices d
      LEFT JOIN device_metadata dm ON dm.device_id = d.id
      LEFT JOIN LATERAL (
        SELECT dr.sensors, dr.provenance FROM device_readings dr
        WHERE dr.device_id = d.id ORDER BY dr.recorded_at DESC LIMIT 1
      ) dr ON true
      ORDER BY d.name
    `);
    const locations = devices.map(d => {
      const lat = d.location_lat || null;
      const lng = d.location_lng || null;
      return {
        id: d.id,
        name: d.name || d.id,
        type: d.type || 'unknown',
        status: d.status || 'unknown',
        sourceType: d.source_type || 'pern_owned',
        lat: lat ? Number(lat) : null,
        lng: lng ? Number(lng) : null,
        description: d.description || '',
        firmware: d.firmware_version || '',
        tags: d.tags || [],
        hasCoordinates: lat != null && lng != null,
        latestReading: d.latest_reading?.sensors || null,
        latestProvenance: d.latest_provenance || null,
      };
    });
    res.json(locations);
  } catch (err) {
    logger.warn('[Devices] locations/all failed', { error: err.message });
    sendError(res, err, 503);
  }
});

// Geographic bounding-box station query for the Global Explorer
router.get('/locations/bounds', async (req, res) => {
  try {
    const minLat = parseFloat(req.query.minLat);
    const maxLat = parseFloat(req.query.maxLat);
    const minLng = parseFloat(req.query.minLng);
    const maxLng = parseFloat(req.query.maxLng);

    if (!Number.isFinite(minLat) || !Number.isFinite(maxLat) ||
        !Number.isFinite(minLng) || !Number.isFinite(maxLng)) {
      return sendError(res, Object.assign(new Error('minLat, maxLat, minLng, maxLng are required'), { code: 'VALIDATION_ERROR' }), 400);
    }
    if (minLat < -90 || maxLat > 90 || minLng < -180 || maxLng > 180) {
      return sendError(res, Object.assign(new Error('Coordinates out of valid range'), { code: 'VALIDATION_ERROR' }), 400);
    }

    const { rows: devices } = await db.pool.query(`
      SELECT d.id, d.name, d.type, d.status, d.source_type,
             dm.location_lat, dm.location_lng, dm.description, dm.firmware_version, dm.tags,
             dr.provenance as latest_provenance,
             json_build_object('sensors', dr.sensors) as latest_reading
      FROM devices d
      LEFT JOIN device_metadata dm ON dm.device_id = d.id
      LEFT JOIN LATERAL (
        SELECT dr.sensors, dr.provenance FROM device_readings dr
        WHERE dr.device_id = d.id ORDER BY dr.recorded_at DESC LIMIT 1
      ) dr ON true
      WHERE dm.location_lat IS NOT NULL AND dm.location_lng IS NOT NULL
        AND dm.location_lat BETWEEN $1 AND $2
        AND dm.location_lng BETWEEN $3 AND $4
      ORDER BY d.name
    `, [minLat, maxLat, minLng, maxLng]);

    const locations = devices.map(d => ({
      id: d.id,
      name: d.name || d.id,
      type: d.type || 'unknown',
      status: d.status || 'unknown',
      sourceType: d.source_type || 'pern_owned',
      lat: Number(d.location_lat),
      lng: Number(d.location_lng),
      description: d.description || '',
      firmware: d.firmware_version || '',
      tags: d.tags || [],
      hasCoordinates: true,
      latestReading: d.latest_reading?.sensors || null,
      latestProvenance: d.latest_provenance || null,
    }));

    res.json(locations);
  } catch (err) {
    logger.warn('[Devices] locations/bounds failed', { error: err.message });
    sendError(res, err, 503);
  }
});

/**
 * @swagger
 * /devices/health-summary:
 *   get:
 *     tags: [Devices]
 *     summary: Batch per-device health (single query — avoids N+1 fan-out)
 *     responses:
 *       200:
 *         description: Array of per-device health summaries
 */
router.get('/health-summary', async (req, res) => {
  try {
    const { rows } = await db.pool.query(`
      SELECT d.id, d.name, d.type, d.status, d.last_seen,
             dh.rssi, dh.free_heap, dh.uptime_seconds, dh.firmware_version,
             dh.ip_address, dh.wifi_channel, dh.cpu_freq, dh.recorded_at
      FROM devices d
      LEFT JOIN LATERAL (
        SELECT * FROM device_health
        WHERE device_id = d.id ORDER BY recorded_at DESC LIMIT 1
      ) dh ON true
      ORDER BY d.name
    `);
    res.json(rows.map(r => ({
      id: r.id,
      name: r.name || r.id,
      type: r.type || 'unknown',
      status: r.status || 'unknown',
      lastSeen: r.last_seen,
      rssi: r.rssi ?? null,
      freeHeap: r.free_heap ?? null,
      uptimeSeconds: r.uptime_seconds != null ? Number(r.uptime_seconds) : null,
      firmwareVersion: r.firmware_version || null,
      ipAddress: r.ip_address || null,
      wifiChannel: r.wifi_channel ?? null,
      cpuFreq: r.cpu_freq ?? null,
      recordedAt: r.recorded_at || null,
      hasHealth: r.recorded_at != null,
    })));
  } catch (err) { sendError(res, err, 503); }
});

/**
 * @swagger
 * /devices:
 *   get:
 *     tags: [Devices]
 *     summary: List all devices
 *     responses:
 *       200:
 *         description: Array of devices
 */
router.get('/', async (req, res) => {
  try {
    const devices = await db.getDevices();
    res.json(devices);
  } catch (err) { sendError(res, err, 503); }
});

/**
 * @swagger
 * /devices/{id}:
 *   get:
 *     tags: [Devices]
 *     summary: Get a device by ID with metadata
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Device details
 *       404:
 *         description: Device not found
 */
router.get('/:id', async (req, res) => {
  try {
    const device = await db.getDevice(req.params.id);
    if (!device) return sendError(res, Object.assign(new Error('Device not found'), { code: "NOT_FOUND" }), 404);
    const meta = await db.getDeviceMetadata(req.params.id);
    res.json({ ...device, metadata: meta });
  } catch { sendError(res, Object.assign(new Error('Device not found'), { code: "NOT_FOUND" }), 404); }
});

/**
 * @swagger
 * /devices:
 *   post:
 *     tags: [Devices]
 *     summary: Create or update a device
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id]
 *             properties:
 *               id:
 *                 type: string
 *               name:
 *                 type: string
 *               type:
 *                 type: string
 *               status:
 *                 type: string
 *     responses:
 *       200:
 *         description: Device created or updated
 */
router.post('/', limiter, fleetWrite, validate(createDeviceSchema), async (req, res) => {
  const { id, name, type, region, status } = req.body;
  if (!id) return sendError(res, Object.assign(new Error('Device ID required'), { code: "VALIDATION_ERROR" }), 400);
  try {
    await db.upsertDevice({ id, name: name || id, type: type || 'Generic', status: status || 'online', lastSeen: Date.now() });
    try { invalidateCache('GET:/api/devices'); } catch { /* best-effort */ }
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

// Update device operational status (online, offline, degraded, maintenance, unregistered)
// Administrative status update (ACTIVE/MAINTENANCE only).
// Connection and measurement health are computed, not manually set.
router.put('/:id/status', limiter, fleetWrite, async (req, res) => {
  const { status, reason } = req.body || {};
  const valid = ['active', 'maintenance'];
  if (!valid.includes(status)) {
    return sendError(res, Object.assign(new Error('Invalid administrative status. Must be one of: ' + valid.join(', ')), { code: 'VALIDATION_ERROR' }), 400);
  }
  try {
    const device = await db.getDevice(req.params.id);
    if (!device) {
      return sendError(res, Object.assign(new Error('Device not found'), { code: 'NOT_FOUND' }), 404);
    }
    // Store administrative state in device_metadata config (not in devices.status which tracks connection)
    await db.upsertDeviceMetadata({ device_id: req.params.id, config: { ...((await db.getDeviceMetadata(req.params.id))?.config || {}), administrative_state: status, maintenance_reason: reason || null, state_changed_at: new Date().toISOString() } });
    try { invalidateCache('GET:/api/devices'); } catch { /* best-effort */ }
    res.json({ success: true, administrativeState: status, reason: reason || null });
  } catch (err) { sendError(res, err, 503); }
});

router.put('/:id', limiter, fleetWrite, validate(updateDeviceSchema), async (req, res) => {
  try {
    const { id: _id, ...body } = req.body;
    await db.upsertDevice({ id: req.params.id, ...body, lastSeen: Date.now() });
    try { invalidateCache('GET:/api/devices'); } catch { /* best-effort */ }
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

/**
 * @swagger
 * /devices/{id}:
 *   delete:
 *     tags: [Devices]
 *     summary: Delete a device
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Device deleted
 */
router.delete('/:id', limiter, fleetWrite, async (req, res) => {
  try {
    await db.deleteDevice(req.params.id);
    try { invalidateCache('GET:/api/devices'); } catch { /* best-effort */ }
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

router.get('/:id/readings', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 50, 500);
    const readings = await db.getDeviceReadings(req.params.id, limit);
    res.json(readings);
  } catch (err) { sendError(res, err, 503); }
});

router.get('/:id/metadata', async (req, res) => {
  try {
    const meta = await db.getDeviceMetadata(req.params.id);
    res.json(meta || {});
  } catch (err) { sendError(res, err, 503); }
});

router.post('/:id/metadata', limiter, fleetWrite, validate(deviceMetadataSchema), async (req, res) => {
  try {
    const { device_id: _did, ...metaBody } = req.body;
    await db.upsertDeviceMetadata({ device_id: req.params.id, ...metaBody });
    try { invalidateCache('GET:/api/devices'); } catch { /* best-effort */ }
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

// Set device location (lat/lng)
router.put('/:id/location', limiter, fleetWrite, validate(deviceLocationSchema), async (req, res) => {
  const { lat, lng } = req.body;
  if (lat == null || lng == null) {
    return sendError(res, Object.assign(new Error('lat and lng required'), { code: "VALIDATION_ERROR" }), 400);
  }
  try {
    const existing = await db.getDeviceMetadata(req.params.id);
    await db.upsertDeviceMetadata({
      device_id: req.params.id,
      firmware_version: existing?.firmware_version || '',
      location_lat: Number(lat),
      location_lng: Number(lng),
      description: existing?.description || '',
      tags: existing?.tags || [],
      config: existing?.config || {},
    });
    try { invalidateCache('GET:/api/devices'); } catch { /* best-effort */ }
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

// Device API key — issue a key (returned exactly once, stored hashed)
router.post('/:id/api-key', limiter, fleetWrite, async (req, res) => {
  try {
    const key = generateApiKey();
    await db.storeDeviceApiKey(req.params.id, sha256(key));
    res.json({ success: true, deviceId: req.params.id, apiKey: key, note: 'Store this key securely — it is shown only once.' });
  } catch (err) { sendError(res, err); }
});

// Device API key — revoke
router.post('/:id/api-key/revoke', limiter, fleetWrite, async (req, res) => {
  try {
    await db.revokeDeviceApiKey(req.params.id);
    res.json({ success: true });
  } catch (err) { sendError(res, err); }
});

// Device API key — status (whether a key is configured, never the key itself)
router.get('/:id/api-key-status', async (req, res) => {
  try {
    const hasKey = await db.deviceHasApiKey(req.params.id);
    res.json({ deviceId: req.params.id, hasKey, enforcementEnabled: process.env.ENFORCE_DEVICE_AUTH === 'true' });
  } catch { res.json({ deviceId: req.params.id, hasKey: false, enforcementEnabled: process.env.ENFORCE_DEVICE_AUTH === 'true' }); }
});

// Device health
router.get('/:id/health', async (req, res) => {
  try {
    const health = await db.getLatestDeviceHealth(req.params.id);
    res.json(health || {});
  } catch (err) { sendError(res, err, 503); }
});

// Device health status check (state determination based on telemetry behavior)
router.get('/:id/health-status', async (req, res) => {
  try {
    const result = await db.checkDeviceHealth(req.params.id);
    res.json(result);
  } catch (err) { sendError(res, err, 503); }
});

router.get('/:id/health/history', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const history = await db.getDeviceHealthHistory(req.params.id, limit);
    res.json(history);
  } catch (err) { sendError(res, err, 503); }
});

// Actuator command (publishes via MQTT if available)
// Canonical topic: pern/devices/{deviceId}/actuators/{actuator}/command
// Payload: { device, actuator, command: 'on'|'off'|'set', params, source, timestamp }
router.post('/:id/actuator', limiter, fleetWrite, validate(deviceActuatorSchema), async (req, res) => {
  const { actuator, action, command, params } = req.body;
  const cmd = action || command;
  if (!actuator || !cmd) {
    return sendError(res, Object.assign(new Error('actuator and action/command required'), { code: "VALIDATION_ERROR" }), 400);
  }
  if (cmd === 'set' && (params == null || params.value == null)) {
    return sendError(res, Object.assign(new Error('params.value required for set command'), { code: "VALIDATION_ERROR" }), 400);
  }
  try {
    const mqttClient = req.app.get('mqttClient');
    if (!mqttClient) {
      return sendError(res, Object.assign(new Error('MQTT not available'), { code: "INTERNAL_ERROR" }), 503);
    }
    const topic = `pern/devices/${req.params.id}/actuators/${actuator}/command`;
    const payload = {
      device: req.params.id,
      actuator,
      command: cmd,
      params: params || {},
      source: 'api',
      timestamp: Date.now(),
    };
    mqttClient.publish(topic, JSON.stringify(payload));
    res.json({ success: true, topic, payload });
  } catch (err) { sendError(res, err); }
});

// Desired runtime config for a device (stored in device_metadata.config)
router.get('/:id/config', async (req, res) => {
  try {
    const meta = await db.getDeviceMetadata(req.params.id);
    const stored = meta?.config || {};
    const config = {
      ...DEFAULT_CONFIG,
      ...stored,
      sensors: { ...DEFAULT_CONFIG.sensors, ...(stored.sensors || {}) },
    };
    res.json({
      deviceId: req.params.id,
      config,
      lastConfigPush: meta?.last_config_push || null,
    });
  } catch {
    res.json({ deviceId: req.params.id, config: DEFAULT_CONFIG, lastConfigPush: null });
  }
});

// Push a new runtime config to the device via MQTT (pern/devices/{id}/config)
router.post('/:id/config', limiter, fleetWrite, validate(deviceConfigSchema), async (req, res) => {
  const { config, error } = normalizeDeviceConfig(req.body);
  if (error) return sendError(res, Object.assign(new Error(error), { code: 'VALIDATION_ERROR' }), 400);
  const mqttClient = req.app.get('mqttClient');
  if (!mqttClient) return sendError(res, Object.assign(new Error('MQTT not available'), { code: "INTERNAL_ERROR" }), 503);
  const topic = `pern/devices/${req.params.id}/config`;
  const payload = { ...config, source: 'api', timestamp: Date.now() };
  const ok = mqttClient.publish(topic, JSON.stringify(payload));
  if (!ok) return sendError(res, Object.assign(new Error('MQTT publish failed'), { code: "INTERNAL_ERROR" }), 503);

  const existing = await db.getDeviceMetadata(req.params.id).catch(() => null);
  await db.upsertDeviceMetadata({
    device_id: req.params.id,
    firmware_version: existing?.firmware_version || '',
    location_lat: existing?.location_lat || null,
    location_lng: existing?.location_lng || null,
    description: existing?.description || '',
    tags: existing?.tags || [],
    config: { ...(existing?.config || {}), ...config, lastUpdatedAt: Date.now() },
  });
  await db.updateDeviceConfigPush(req.params.id);

  res.json({ success: true, topic, payload, delivered: true });
});

// OTA push — chunks base64 firmware over MQTT (pern/devices/{id}/ota)
router.post('/:id/ota', limiter, fleetWrite, validate(deviceOtaSchema), async (req, res) => {
  const { firmware, version } = req.body || {};
  const built = buildOtaMessages(firmware, { version });
  if (built.error) return sendError(res, Object.assign(new Error(built.error), { code: 'VALIDATION_ERROR' }), 400);
  const mqttClient = req.app.get('mqttClient');
  const result = await publishOta(mqttClient, req.params.id, built.messages);
  if (!result.success) {
    return sendError(res, Object.assign(new Error(result.error), { code: 'DEVICE_UNREACHABLE', details: { sentIndex: result.sentIndex } }), 503);
  }
  res.json({
    success: true,
    deviceId: req.params.id,
    totalChunks: result.totalChunks,
    decodedBytes: built.decodedBytes,
    version: version || null,
    topic: `pern/devices/${req.params.id}/ota`,
  });
});

module.exports = router;
