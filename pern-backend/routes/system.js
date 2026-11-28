/**
 * System Routes — health checks, metrics, benchmark, live status,
 * audit logs, and security endpoints.
 *
 * Mounted at root level since /health/* and /metrics are not under /api.
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const logger = require('../utils/logger');
const rateLimiter = require('../middleware/rate-limiter');
const { requireRole } = require('../middleware/rbac');
const { sendError } = require('../middleware/error-handler');
const protocolManager = require('../protocols/protocol-manager');
const { getClientCount } = require('../websocket/actuator-ws');

const SERVER_START = Date.now();

// ============================================================
// Health Checks (root-level, no auth)
// ============================================================

router.get('/api/health', async (req, res) => {
  const mqttClient = req.app.get('mqttClient');
  const dbStatus = db.isAvailable() ? 'ok' : 'unavailable (in-memory fallback)';
  res.json({
    status: 'ok',
    version: '2.7.0',
    uptime: Math.floor((Date.now() - SERVER_START) / 1000),
    mqtt: mqttClient && mqttClient.connected,
    db: dbStatus,
    timestamp: Date.now(),
    persistence: 'enabled'
  });
});

router.get('/health/live', (req, res) => res.status(200).json({ status: 'alive' }));

router.get('/health/ready', async (req, res) => {
  const mqttClient = req.app.get('mqttClient');
  const dbOk = db.isAvailable();
  const mqttOk = mqttClient && mqttClient.connected;
  const ready = dbOk && mqttOk;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not ready',
    checks: { database: dbOk ? 'ok' : 'down', mqtt: mqttOk ? 'ok' : 'down' },
  });
});

router.get('/health/startup', (req, res) => {
  const started = (Date.now() - SERVER_START) > 1000;
  res.status(started ? 200 : 503).json({ status: started ? 'started' : 'starting' });
});

// ============================================================
// Metrics (Prometheus-compatible, root-level)
// ============================================================

router.get('/metrics', (req, res) => {
  const mem = process.memoryUsage();
  const uptime = Math.floor((Date.now() - SERVER_START) / 1000);
  const mqttClient = req.app.get('mqttClient');
  const sensorReadings = req.app.get('sensorReadings') || [];
  const transportStats = req.app.get('transportStats') || {};
  const lines = [
    '# HELP pern_uptime_seconds Server uptime in seconds',
    '# TYPE pern_uptime_seconds gauge',
    `pern_uptime_seconds ${uptime}`,
    '',
    '# HELP pern_memory_heap_used_bytes Heap memory used',
    '# TYPE pern_memory_heap_used_bytes gauge',
    `pern_memory_heap_used_bytes ${mem.heapUsed}`,
    '',
    '# HELP pern_memory_rss_bytes Resident set size',
    '# TYPE pern_memory_rss_bytes gauge',
    `pern_memory_rss_bytes ${mem.rss}`,
    '',
    '# HELP pern_mqtt_connected MQTT broker connection status',
    '# TYPE pern_mqtt_connected gauge',
    `pern_mqtt_connected ${mqttClient && mqttClient.connected ? 1 : 0}`,
    '',
    '# HELP pern_websocket_clients Active WebSocket connections',
    '# TYPE pern_websocket_clients gauge',
    `pern_websocket_clients ${getClientCount()}`,
    '',
    '# HELP pern_transport_http_messages_total HTTP messages ingested',
    '# TYPE pern_transport_http_messages_total counter',
    `pern_transport_http_messages_total ${transportStats.http?.messages || 0}`,
    '',
    '# HELP pern_transport_mqtt_messages_total MQTT messages ingested',
    '# TYPE pern_transport_mqtt_messages_total counter',
    `pern_transport_mqtt_messages_total ${transportStats.mqtt?.messages || 0}`,
    '',
    '# HELP pern_transport_ws_messages_total WebSocket messages ingested',
    '# TYPE pern_transport_ws_messages_total counter',
    `pern_transport_ws_messages_total ${transportStats.ws?.messages || 0}`,
    '',
    '# HELP pern_sensor_readings_in_memory In-memory sensor readings count',
    '# TYPE pern_sensor_readings_in_memory gauge',
    `pern_sensor_readings_in_memory ${sensorReadings.length}`,
    '',
    '# HELP pern_db_available Database availability',
    '# TYPE pern_db_available gauge',
    `pern_db_available ${db.isAvailable() ? 1 : 0}`,
    '',
  ];
  res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.send(lines.join('\n'));
});

// ============================================================
// Benchmark (under /api)
// ============================================================

router.get('/api/benchmark', async (req, res) => {
  const benchmarkClient = require('../services/ai-benchmark-client');
  const tables = await benchmarkClient.getBenchmark();
  if (!tables) {
    return res.status(503).json({ available: false, detail: 'AI benchmark unavailable' });
  }
  res.json(tables);
});

// ============================================================
// Live Status (under /api)
// ============================================================

router.get('/api/live/status', async (req, res) => {
  const mqttClient = req.app.get('mqttClient');
  const sensorReadings = req.app.get('sensorReadings') || [];
  const transportStats = req.app.get('transportStats') || {};
  const dbStatus = db.isAvailable() ? 'ok' : 'in-memory';
  const deviceCount = (await db.getDevices().catch(() => [])).length;
  const adapterStatus = protocolManager.getStatus?.() || [];
  const adaptersActive = Array.isArray(adapterStatus) ? adapterStatus.some(a => a.connected) : Boolean(adapterStatus);
  res.json({
    mqtt: mqttClient && mqttClient.connected,
    websocketClients: getClientCount(),
    db: dbStatus,
    devices: deviceCount,
    recentReadings: sensorReadings.length,
    uptime: process.uptime(),
    memoryUsage: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
    timestamp: Date.now(),
    transports: {
      http: { active: true, messages: transportStats.http?.messages || 0, lastIngestAt: transportStats.http?.lastIngestAt || null },
      mqtt: { active: mqttClient && mqttClient.connected, messages: transportStats.mqtt?.messages || 0, lastMessageAt: transportStats.mqtt?.lastMessageAt || null },
      websocket: { active: getClientCount() > 0, clients: getClientCount(), messages: transportStats.ws?.messages || 0, lastMessageAt: transportStats.ws?.lastMessageAt || null },
      adapters: { active: adaptersActive, messages: transportStats.adapter?.messages || 0, lastIngestAt: transportStats.adapter?.lastIngestAt || null },
    },
    deviceAuth: { enforcementEnabled: process.env.ENFORCE_DEVICE_AUTH === 'true' },
  });
});

// ============================================================
// Audit Logs (under /api, requires admin/supervisor)
// ============================================================

router.get('/api/audit-logs', requireRole('admin', 'supervisor'), async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 100, 500);
    const userId = req.query.userId || undefined;
    const resourceType = req.query.resourceType || undefined;
    const logs = await db.getAuditLogs({ limit, user_id: userId, resource_type: resourceType });
    res.json(logs.map(l => ({
      id: l.id, userId: l.user_id, action: l.action, resourceType: l.resource_type,
      resourceId: l.resource_id, details: l.details, ipAddress: l.ip_address, createdAt: l.created_at,
    })));
  } catch (err) {
    sendError(res, err, 503);
  }
});

// ============================================================
// Security (under /api)
// ============================================================

router.get('/api/security/status', (req, res) => {
  const mqttClient = req.app.get('mqttClient');
  res.json({
    authentication: {
      enforced: process.env.ENFORCE_AUTH === 'true',
      provider: process.env.LOGTO_ENDPOINT || 'local (Logto)',
    },
    deviceAuthentication: {
      enforced: process.env.ENFORCE_DEVICE_AUTH === 'true',
      apiKeys: process.env.DEVICE_API_KEYS !== 'false',
    },
    helmet: { enabled: true },
    securityHeaders: { enabled: true },
    queryValidation: { enabled: true },
    csrf: {
      enabled: process.env.ENFORCE_CSRF === 'true',
      cookie: 'pern_csrf',
    },
    rateLimiting: { enabled: true },
    bruteForceProtection: { enabled: true, maxFailures: 5 },
    auditLogging: { enabled: true },
    requestIds: { enabled: true },
    corsOrigins: (process.env.ALLOWED_ORIGINS || 'localhost:*').split(',').map(s => s.trim()),
    db: db.isAvailable() ? 'postgres' : 'in-memory',
    mqtt: Boolean(mqttClient && (mqttClient.connected || mqttClient.connecting)),
    version: '2.7.0',
    timestamp: Date.now(),
  });
});

router.post('/api/security/log', rateLimiter(60000, 30), (req, res) => {
  const { action, resource, details } = req.body || {};
  if (!action || typeof action !== 'string' || action.length > 100) {
    return sendError(res, Object.assign(new Error('action is required (max 100 chars)'), { code: 'VALIDATION_ERROR' }), 400);
  }
  const resourceType = typeof resource === 'string' && resource.length > 0 ? resource.slice(0, 100) : 'client';
  db.logAuditEvent({
    user_id: req.userId || req.user?.sub || 'anonymous',
    action: action.slice(0, 100),
    resource_type: resourceType,
    resource_id: '',
    details: details && typeof details === 'object' ? { client: true, ...details } : { client: true },
    ip_address: req.ip || '',
  }).catch(() => {});
  res.json({ success: true });
});

module.exports = router;
