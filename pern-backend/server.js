/**
 * PERN Backend Server
 * - Express REST API
 * - Single MQTT subscription (shared with automation engine)
 * - ntfy push notifications
 */

if (process.env.OTEL_ENABLED === 'true') {
  require('./lib/tracing');
}

require('dotenv').config();
const express = require('express');
const compression = require('compression');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const mqtt = require('mqtt');
const fetch = require('node-fetch');
const pinoHttp = require('pino-http');
const { authenticateToken } = require('./auth');
const { authRateLimiter } = require('./middleware/auth-rate-limiter');
const authRoutes = require('./routes/auth');
const db = require('./db');
const logger = require('./utils/logger');
const sciVal = require('./services/scientific-validation');
const pinoLogger = require('./utils/pino-logger');
const { generateRequestId } = require('./utils/pino-logger');
const { validateEnv } = require('./utils/env-validator');
const rateLimiter = require('./middleware/rate-limiter');
const { requireRole, requireOrg } = require('./middleware/rbac');
const { sanitizeInput } = require('./middleware/sanitize');
const requestLogger = require('./middleware/request-logger');
const { enhancedSecurityHeaders } = require('./middleware/security-headers');
const { validateQueryParams } = require('./middleware/query-validator');
const { auditLogger, withAuditLabel } = require('./middleware/audit-logger');
const { bruteForceProtection } = require('./middleware/brute-force');
const { csrfProtection, csrfTokenEndpoint } = require('./middleware/csrf');
const { apiCache } = require('./middleware/api-cache');
const { invalidateCache } = require('./middleware/api-cache');
const { resolveTenant } = require('./middleware/tenant');

validateEnv();

// Fail closed: demo mode must never be enabled in production.
const { assertDemoConfigValid } = require('./auth');
try {
  assertDemoConfigValid();
} catch (err) {
  logger.error(err.message);
  process.exit(1);
}

const persistenceRoutes = require('./routes/persistence');
const chatbotRoutes = require('./routes/chatbot');
const aiToolsRoutes = require('./routes/ai-tools');
const automationEngine = require('./services/automation-engine');
const protocolRoutes = require('./routes/protocols');
const automationControlRoutes = require('./routes/automation-control');
const organizationRoutes = require('./routes/organizations');
const alertRoutes = require('./routes/alerts');
const notificationRoutes = require('./routes/notifications');
const deviceRoutes = require('./routes/devices');
const reportRoutes = require('./routes/reports');
const alertEngine = require('./services/alert-engine');
const notificationDispatcher = require('./services/notification-dispatcher');
const anomalyDetector = require('./services/anomaly-detector');
const { startActuatorWebSocket, stopActuatorWebSocket, broadcastNotification, broadcastSensorReading, broadcastAlert, broadcastActuatorStatus, broadcastDeviceHeartbeat, broadcastOtaStatus, broadcastConfigAck, getClientCount } = require('./websocket/actuator-ws');
const protocolManager = require('./protocols/protocol-manager');
const deviceSimulator = require('./device-simulator');
const { authenticateDevice, verifyDeviceApiKey } = require('./middleware/device-auth');
const { resolveIngestProvenance } = require('./lib/provenance');
const { normalizeSource } = require('./lib/provenance');
const { sanitizeTimestamp } = require('./lib/timestamps');
const { sanitizeSensors } = require('./lib/sensor-validation');
const { SENSOR_THRESHOLDS } = require('./services/analysis-engine');
const { referencesForSensor, toCitation } = require('./services/ai-references');

const app = express();
const PORT = process.env.PORT || 3000;

// Trust first proxy (for req.ip behind reverse proxies like nginx)
app.set('trust proxy', 1);

// Security headers via helmet
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", 'ws:', 'wss:', 'https://ntfy.sh', 'https://api.open-meteo.com', 'https://air-quality-api.open-meteo.com'],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false,
  hsts: {
    maxAge: 63072000,
    includeSubDomains: true,
    preload: true,
  },
}));

// Additional security headers layered on top of Helmet.
// Header ownership (single writer per header — do not re-set these elsewhere):
//   - Helmet: Content-Security-Policy, HSTS, and its other defaults
//   - enhancedSecurityHeaders: X-Frame-Options: DENY, Permissions-Policy
//     (richer policy), nosniff, referrer policy, CORP/COOP, API no-store
//     caching, export Content-Disposition
app.use(enhancedSecurityHeaders);

// Pino HTTP request/response logging
app.use(pinoHttp({
  logger: pinoLogger,
  genReqId: (req) => req.headers['x-request-id'] || generateRequestId(),
  customLogLevel: (req, res, err) => {
    if (res.statusCode >= 500 || err) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  customSuccessMessage: (req, res) => {
    return `${req.method} ${req.url} ${res.statusCode}`;
  },
  customErrorMessage: (req, res, err) => {
    return `${req.method} ${req.url} ${res.statusCode} - ${err.message}`;
  },
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie'],
    censor: '[REDACTED]',
  },
}));

// CORS — restrict origins in all environments
if (process.env.NODE_ENV === 'production' && !process.env.ALLOWED_ORIGINS) {
  logger.error('[CORS] FATAL: ALLOWED_ORIGINS environment variable must be set in production');
  process.exit(1);
}

const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim())
  : ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175', 'http://localhost:80', 'http://localhost:8080'];

app.use(cors({
  origin: ALLOWED_ORIGINS,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Organization-Id', 'X-User-Id', 'X-Api-Key', 'X-CSRF-Token', 'X-Request-Id'],
  maxAge: 86400,
}));

app.use(express.json({ limit: '1mb' }));
app.use(sanitizeInput);
app.use(requestLogger);
app.use(compression());

const SERVER_START = Date.now();

logger.info('PERN Backend starting...');

// In-memory fallback arrays — used when PostgreSQL is unavailable.
// Capped to prevent unbounded memory growth.
let sensorReadings = [];
let automationRules = [];

// Transport telemetry — per-channel ingestion counters surfaced in /api/live/status.
const transportStats = {
  http: { messages: 0, lastIngestAt: 0 },
  mqtt: { messages: 0, lastMessageAt: 0 },
  ws: { clients: 0, messages: 0, lastMessageAt: 0 },
  adapter: { messages: 0, lastIngestAt: 0 },
};
let automationLogs = [];

// Expose mutable state to route modules via req.app
app.set('sensorReadings', sensorReadings);
app.set('automationRules', automationRules);
app.set('automationLogs', automationLogs);
app.set('transportStats', transportStats);

// Process-level guards — never let an unhandled error crash the service
process.on('uncaughtException', (err) => {
  logger.error('[FATAL] uncaughtException', { error: err.message, stack: err.stack });
});
process.on('unhandledRejection', (reason) => {
  logger.error('[FATAL] unhandledRejection', { reason: String(reason) });
});

// Single MQTT Broker connection (shared with automation engine)
const mqttClient = mqtt.connect(process.env.MQTT_BROKER || 'mqtt://localhost:1883', {
  clientId: `pern-backend-${Date.now()}`,
  reconnectPeriod: 3000,
});

// Jittered reconnect so a broker outage does not bring every backend instance
// back in lockstep (thundering herd on the broker). mqtt reads reconnectPeriod
// per reconnect attempt, so we re-randomize on every close/offline.
function jitteredReconnectPeriod() {
  return 3000 + Math.floor(Math.random() * 5000); // 3–8 s
}
mqttClient.options.reconnectPeriod = jitteredReconnectPeriod();
mqttClient.on('close', () => {
  mqttClient.options.reconnectPeriod = jitteredReconnectPeriod();
});
mqttClient.on('offline', () => {
  mqttClient.options.reconnectPeriod = jitteredReconnectPeriod();
});

mqttClient.on('connect', () => {
  logger.info('[MQTT] Connected to Mosquitto');
  mqttClient.subscribe('pern/sensors/+/data');
  mqttClient.subscribe('pern/devices/+/status');
  mqttClient.subscribe('pern/devices/+/heartbeat');
  mqttClient.subscribe('pern/devices/+/actuators/+/status');
  mqttClient.subscribe('pern/actuator-status');
  mqttClient.subscribe('pern/devices/+/ota/status');
  mqttClient.subscribe('pern/devices/+/config/ack');
});

// Make MQTT client available to routes
app.set('mqttClient', mqttClient);

mqttClient.on('error', (err) => {
  logger.error('[MQTT] Connection error', { error: err.message });
});

// Shared ingestion path for ANY device, regardless of transport
// (MQTT, HTTP, WebSocket). Stores, evaluates automation, and re-publishes
// to the MQTT broker so the frontend (which subscribes to MQTT) sees every
// connected device uniformly.
async function ingestReading(reading) {
  sensorReadings.unshift(reading);
  if (sensorReadings.length > 200) sensorReadings.pop();

  // Track per-transport telemetry (source set by the calling entry point).
  const source = reading._source || 'http';
  if (transportStats[source]) {
    transportStats[source].messages++;
    transportStats[source].lastIngestAt = Date.now();
    transportStats[source].lastMessageAt = Date.now();
  }

  // Payload validation (B3): reject fabricated values instead of storing
  // them — nulls (firmware sensor-error markers), booleans, NaN/Infinity,
  // empty strings, and physically impossible readings. Rejected keys are
  // reported to the caller and logged, never silently coerced to 0.
  const vResult = sanitizeSensors(reading.sensors);
  if (vResult.reason) {
    logger.warn('[Ingest] Reading rejected', {
      device: reading.device,
      reason: vResult.reason,
      rejected: vResult.rejected,
    });
    return { stored: false, accepted: 0, rejected: vResult.rejected, reason: vResult.reason };
  }
  if (Object.keys(vResult.rejected).length > 0) {
    logger.warn('[Ingest] Sensor values rejected', { device: reading.device, rejected: vResult.rejected });
  }
  reading.sensors = vResult.accepted;

  // Auto-register device on HTTP ingest (mirrors the MQTT path) so a genuine
  // ESP32 reading makes the device visible in the registry as online. Only
  // status + last_seen are updated; name/type registered by register-esp32.js
  // are preserved.
  try {
    await db.touchDevice(reading.device);
  } catch (e) {
    logger.warn('[Ingest] device touch failed', { error: e.message });
  }

  // Save device health if the payload includes it (firmware sends RSSI,
  // free heap, uptime, IP alongside readings). Previously only the MQTT
  // heartbeat path recorded this; HTTP-only devices had no health history.
  if (reading.device_health && typeof reading.device_health === 'object') {
    const h = reading.device_health;
    db.saveDeviceHealth({
      deviceId: reading.device,
      rssi: h.rssi,
      freeHeap: h.free_heap,
      uptime: h.uptime_s,
      firmwareVersion: reading.fw_version || null,
      ip: h.ip || null,
    }).catch(e => logger.error('[DB] Save device health failed', { error: e.message }));
  }

  // Persist firmware version in device metadata when reported.
  if (reading.fw_version) {
    db.upsertDeviceMetadata({ device_id: reading.device, firmware_version: reading.fw_version })
      .catch(e => logger.warn('[DB] upsertDeviceMetadata failed', { error: e.message }));
  }

  // Provenance contract (F-05/F-08): resolve once, centrally, for every
  // transport. Explicit valid declarations win; simulator device IDs are
  // stamped simulated; MQTT device traffic defaults to measured, everything
  // else to unknown. Downstream stores whatever is resolved here.
  reading.provenance = resolveIngestProvenance({
    declared: reading.provenance,
    deviceId: reading.device,
    transport: source,
  });
  reading.source = normalizeSource(reading.source, source);

  // Phase 3: Canonical observation model fields
  reading.source_type = reading.provenance || 'unknown';
  reading.source_id = reading.device || '';
  reading.measurement_method = 'direct';
  reading.raw_value = reading.sensors || {};
  reading.metadata = {
    fw_version: reading.fw_version || null,
    device_health: reading.device_health || null,
  };
  // observed_at is set from timestamp in saveSensorReading/saveDeviceReading

  // Timestamp plausibility (B2): firmware without NTP sends uptime millis();
  // storing that as epoch ms would silently date readings to 1970. The gate
  // accepts only [2020-01-01, now+5min] and flags corrections so audits can
  // tell stamped times apart from real acquisition times.
  const tsResult = sanitizeTimestamp(reading.timestamp);
  if (tsResult.corrected) {
    logger.warn('[Ingest] Implausible timestamp replaced with server time', {
      device: reading.device,
      raw: reading.timestamp,
    });
  }
  reading.timestamp = tsResult.timestamp;
  reading.timestamp_corrected = tsResult.corrected;

  // Scientific validation (Phase 2.2): call Python validation engine. Never
  // fabricate success; on failure reading stays pending_validation.
  try {
    const q = await sciVal.validateObservation({
      sensor_id: Object.keys(reading.sensors)[0] || 'unknown',
      raw: Object.values(reading.sensors)[0],
      converted: Object.values(reading.sensors)[0],
      ts_valid: !reading.timestamp_corrected,
      stale: false,
      calib_status: 'uncalibrated',
      provenance: reading.provenance,
    });
    reading.quality_status = q.status || 'unknown';
    reading.quality_flags = q.flags || [];
    reading.validation_version = q.version || 'pern-dq-1.0';
  } catch (e) {
    reading.quality_status = 'pending_validation';
    reading.quality_flags = ['validation_exception'];
  }
  db.saveSensorReading(reading).catch(e => logger.error('[DB] Save sensor reading failed', { error: e.message }));
  db.saveDeviceReading(reading.device, reading.sensors, reading).catch(e => logger.error('[DB] Save device reading failed', { error: e.message }));

  // Invalidate read-model caches so fresh ingests are visible immediately.
  try { invalidateCache(`GET:/api/sensors`); } catch { /* best-effort */ }
  try { invalidateCache(`GET:/api/readings`); } catch { /* best-effort */ }
  try { invalidateCache(`GET:/api/ehi`); } catch { /* best-effort */ }

  // Re-publish to MQTT so HTTP/WS devices reach the frontend too.
  // Skip if the reading already came from MQTT to avoid an infinite echo.
  if (mqttClient.connected && !reading._fromMqtt) {
    mqttClient.publish(`pern/sensors/${reading.device}/data`, JSON.stringify(reading));
  }

  // Broadcast to WebSocket clients (Dashboard, etc.)
  broadcastSensorReading(reading);

  // Fire-and-forget: automation, alerts, and anomaly detection must not
  // block the MQTT message handler or the event loop stalls.
  automationEngine.evaluateRules(reading).catch(e =>
    logger.warn('[Ingest] automation eval failed', { error: e.message }));

  alertEngine.evaluateAlertRules(reading).catch(e =>
    logger.warn('[Ingest] alert eval failed', { error: e.message }));

  // Run anomaly detection (synchronous — lightweight Z-score only).
  // Anomalies are broadcast with deterministic statistical evidence and
  // curated citations attached — no LLM call in the hot path.
  if (reading.sensors) {
    for (const [sensor, value] of Object.entries(reading.sensors)) {
      if (typeof value === 'number') {
        const result = anomalyDetector.analyze(reading.device, sensor, value);
        if (result.isAnomaly) {
          const threshold = SENSOR_THRESHOLDS[sensor] || null;
          broadcastAlert({
            device: reading.device,
            sensor,
            level: 'warning',
            title: `Anomaly detected: ${sensor}`,
            detail: result.reason,
            timestamp: Date.now(),
            evidence: {
              zScore: result.zScore,
              mean: result.mean,
              stdDev: result.stdDev,
              value,
              threshold: threshold ? { warn: threshold.warn, crit: threshold.crit } : null,
              label: threshold?.label || sensor,
              unit: threshold?.unit || '',
            },
            references: referencesForSensor(sensor).slice(0, 3).map(toCitation),
          });
        }
      }
    }
  }

  return { stored: true, accepted: Object.keys(reading.sensors).length, rejected: vResult.rejected };
}

mqttClient.on('message', async (topic, message) => {
  try {
    const payload = JSON.parse(message.toString());

    if (topic.includes('/sensors/') && payload.sensors) {
      const deviceId = payload.device || topic.split('/')[2];

      // Message-level device auth for MQTT (enforced when ENFORCE_DEVICE_AUTH=true)
      if (process.env.ENFORCE_DEVICE_AUTH === 'true') {
        const apiKey = payload.apiKey || '';
        const ok = await verifyDeviceApiKey(deviceId, apiKey);
        if (!ok) {
          logger.warn('[MQTT] Rejected unauthenticated sensor message', { deviceId });
          return;
        }
      }

      const reading = {
        device: deviceId,
        timestamp: payload.timestamp || Date.now(),
        sensors: payload.sensors,
        // Provenance: explicit declaration wins; known simulator device IDs
        // are stamped simulated even if undeclared; other MQTT device traffic
        // defaults to measured (calibration disclaimed separately).
        provenance: resolveIngestProvenance({
          declared: payload.provenance,
          deviceId,
          transport: 'mqtt',
        }),
        source: typeof payload.source === 'string' && payload.source ? payload.source.slice(0, 100) : 'mqtt',
        _fromMqtt: true,
        _source: 'mqtt',
      };

      // Auto-register device if new
      db.touchDevice(deviceId).catch(() => {});

      await ingestReading(reading);
    }

    // Handle device status messages
    if (topic.includes('/devices/') && topic.includes('/status')) {
      const deviceId = topic.split('/')[2];
      if (deviceId) {
        db.touchDevice(deviceId).catch(() => {});
      }
    }

    // Handle device heartbeat (ESP32 health data)
    if (topic.includes('/devices/') && topic.includes('/heartbeat')) {
      const deviceId = topic.split('/')[2];
      if (deviceId) {
        db.saveDeviceHealth({
          deviceId,
          rssi: payload.rssi,
          freeHeap: payload.freeHeap,
          uptime: payload.uptime,
          firmwareVersion: payload.fwVersion,
          ip: payload.ip,
          wifiChannel: payload.wifiChannel,
          cpuFreq: payload.cpuFreq,
          actuators: payload.actuators || {},
        }).catch(e => logger.error('[DB] Save device health failed', { error: e.message }));

        // Broadcast heartbeat to frontend via WebSocket
        broadcastDeviceHeartbeat(payload);
      }
    }

    // Handle actuator status feedback from devices
    if ((topic.includes('/actuators/') && topic.includes('/status')) || topic === 'pern/actuator-status') {
      broadcastActuatorStatus({
        device: payload.device || topic.split('/')[2],
        actuator: payload.actuator,
        state: payload.state,
        source: payload.source || 'device',
        timestamp: payload.timestamp || Date.now(),
      });
    }

    // Handle OTA progress/result from devices (pern/devices/{id}/ota/status)
    if (topic.includes('/ota/status')) {
      const deviceId = topic.split('/')[2];
      broadcastOtaStatus({
        device: deviceId,
        state: payload.state,
        percent: payload.percent,
        message: payload.message,
        version: payload.version,
        detail: payload.detail || null,
        timestamp: payload.timestamp || Date.now(),
      });
    }

    // Handle config apply acknowledgements (pern/devices/{id}/config/ack)
    if (topic.includes('/config/ack')) {
      const deviceId = topic.split('/')[2];
      broadcastConfigAck({
        device: deviceId,
        accepted: payload.accepted,
        message: payload.message || null,
        config: payload.config || null,
        timestamp: payload.timestamp || Date.now(),
      });
    }
  } catch (e) {
    logger.error('[MQTT] Parse error', { error: e.message });
  }
});

async function sendNtfyNotification(notification) {
  const topic = process.env.NTFY_TOPIC || 'pern-platform-alerts-2026';
  const url = `https://ntfy.sh/${topic}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(url, {
      method: 'POST',
      headers: {
        'Title': notification.title,
        'Priority': notification.priority?.toString() || '4',
        'Tags': notification.tags?.join(',') || 'automation',
      },
      body: notification.message,
      signal: controller.signal,
    });
  } catch (err) {
    logger.error('[ntfy] Failed to send', { error: err.message });
  } finally {
    clearTimeout(timer);
  }
}

// JWT / Logto verification middleware.
// Enforces authentication when ENFORCE_AUTH=true. By default it degrades
// gracefully (no token required) so local development without a Logto
// instance keeps working.
app.use(cookieParser());

// Auth routes — mounted BEFORE authenticateToken so they are public
// Auth-specific rate limits (applied per-route below)
const loginLimiter = authRateLimiter(5, 60000);      // 5 per minute
const registerLimiter = authRateLimiter(3, 3600000);  // 3 per hour
const forgotLimiter = authRateLimiter(3, 3600000);    // 3 per hour
const twoFALimiter = authRateLimiter(5, 60000);        // 5 per minute

// Apply auth-specific rate limits
app.use('/api/auth/login', loginLimiter);
app.use('/api/auth/register', registerLimiter);
app.use('/api/auth/forgot-password', forgotLimiter);
app.use('/api/auth/2fa/login', twoFALimiter);
app.use('/api/auth/2fa/verify', twoFALimiter);

app.use('/api/auth', authRoutes);

// Auth gate for /api — health probes stay public (they are declared "no
// auth" and must answer when ENFORCE_AUTH=true), everything else verifies.
// The same allowlist also bypasses tenant resolution, which would otherwise
// reject the token-less probe with ORG_REQUIRED.
const { createApiAuthGate, createPublicPathBypass } = require('./middleware/api-auth-gate');
const PUBLIC_API_PATHS = ['/api/health', '/api/research/health', '/api/public/*'];
app.use('/api', createApiAuthGate(PUBLIC_API_PATHS));

// Tenant context — resolves req.orgId from the JWT claim (falling back to
// X-Organization-Id) for every /api route.
app.use('/api', createPublicPathBypass(PUBLIC_API_PATHS, resolveTenant));

// Global baseline rate limit for /api + /public (generous; per-route
// stricter limiters still apply on top).
const baselineLimiter = rateLimiter(60000, 600);
app.use('/api', baselineLimiter);
app.use('/public', baselineLimiter);

// Guard every /api query string against injection / prototype pollution.
app.use('/api', validateQueryParams);

// Unify the audit trail: every state-changing /api request gets a request id
// and (on success) an audit_logs row. Routes may override the default
// "METHOD /path" label via withAuditLabel(...).
// Apply cache to read-heavy endpoints (AFTER auth middleware, BEFORE route
// handlers). Invalidation lives next to the writers: ingest + device/rule
// mutations call invalidateCache('GET:/api/...') (see middleware/api-cache.js).
app.use('/api/sensors', apiCache(30));
app.use('/api/ehi-history', apiCache(60));
app.use('/api/devices/locations/all', apiCache(30));

app.use('/api', auditLogger);

// CSRF (double-submit cookie). Enabled only when ENFORCE_CSRF=true.
app.use('/api', csrfProtection);

// Security posture + CSRF token endpoints (mounted before route modules so
// they are not shadowed by catch-all routers).
app.get('/api/security/csrf-token', csrfTokenEndpoint);

// Swagger / OpenAPI documentation
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./swagger');
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, { explorer: true }));

// Expose the canonical ingestion path to route modules (e.g. persistence)
// so every ingest entry point shares the same pipeline.
app.set('ingestReading', ingestReading);
app.set('transportStats', transportStats);

// API Routes — all inline handlers extracted to route modules
// NOTE: ./routes/system is mounted ONCE at root (it declares absolute
// /api/health, /health/live, /metrics, /api/benchmark, /api/live/*,
// /api/audit-logs and /api/security/* paths itself).
app.use('/api/persistence', persistenceRoutes);
app.use('/api/chatbot', chatbotRoutes);
app.use('/api/ai-tools', aiToolsRoutes);
app.use('/api/sensors', require('./routes/sensors'));
app.use('/api/readings', require('./routes/readings'));
app.use('/api/ehi-history', require('./routes/ehi'));
app.use('/api/alerts', alertRoutes);
app.use('/api/thresholds', require('./routes/thresholds'));
// /api/automation is intentionally split across two routers (no path overlap):
// automation-control = engine status/reload; automation-rules = rule CRUD + logs.
app.use('/api/automation', automationControlRoutes);
app.use('/api/automation', require('./routes/automation-rules'));
app.use('/api/actuators', require('./routes/actuators'));
app.use('/api/support', require('./routes/support'));
app.use('/api/openaq', require('./routes/openaq'));

// Existing route modules
app.use('/api/protocols', protocolRoutes);
app.use('/api/organizations', organizationRoutes);
app.use('/api/alert-rules', require('./routes/alert-rules'));
app.use('/api/notifications', notificationRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/agriculture', require('./routes/agriculture'));
app.use('/api/firmware', require('./routes/firmware'));
app.use('/api/webhooks', require('./routes/webhooks'));
app.use('/api/reports', reportRoutes);
app.use('/api/shared-dashboards', require('./routes/shared-dashboards'));
app.use('/api/export', require('./routes/export'));
app.use('/api/users', require('./routes/users'));
app.use('/api/seed', require('./routes/seed'));
app.use('/api/data-retention', require('./routes/data-retention'));

// PERN Research Engine — scientific experiment management
app.use('/api/research', require('./routes/research'));

// Public, read-only benchmark results (published runs only; no auth).
app.use('/api/public', require('./routes/public-benchmarks'));

// Derived virtual sensor forecasting
app.use('/api/derived-forecast', require('./routes/derived-forecast'));

// PERN v3 — Global Intelligence routes
app.use('/api/v3', require('./routes/global-v3'));

// PERN v3 — Public API gateway + key management
app.use('/public/v1', require('./routes/public'));
app.use('/api/keys', require('./routes/api-keys'));

// Health checks and metrics (root-level, no auth)
app.use(require('./routes/system'));

// 404 handler — uniform JSON response for unmatched routes (MUST be before
// the error handler but after every route module).
app.use(require('./middleware/not-found'));

// Global error handler (MUST be last)
const { errorHandler, sendError } = require('./middleware/error-handler');
app.use(errorHandler);

// Initialize database FIRST, then everything that depends on the schema
// (rules, compliance seed, ingestion scheduler, simulator). On a fresh install
// there are no tables until initDatabase() finishes — running these earlier
// made the compliance seed fail silently (0 rows) and the engine start with
// 0 rules.
const globalIngestion = require('./services/global-ingestion');
globalIngestion.setMqttClient(mqttClient);
const dataRetention = require('./services/data-retention');
const complianceEngine = require('./services/compliance-engine');

automationEngine.setMqttClient(mqttClient);
automationEngine.setBroadcastAlert(broadcastAlert);

(async () => {
  try {
    await db.initDatabase();
    const rules = await db.getAutomationRules();
    if (rules.length > 0) {
      automationRules = rules;
    } else {
      automationRules = [
        { id: 'r1', name: 'High PM2.5', sensor: 'pm25', operator: '>', threshold: 45, action: { type: 'ntfy' }, enabled: true },
        { id: 'r2', name: 'Low pH', sensor: 'ph', operator: '<', threshold: 6.6, action: { type: 'ntfy' }, enabled: true },
      ];
    }
    await automationEngine.start();
    if (automationEngine.rules.length === 0) {
      automationEngine.reloadRules(automationRules);
    }
    logger.info('Database initialized and rules loaded');

    // Seed compliance frameworks now that the table exists.
    await complianceEngine.seedFrameworks();
    if (process.env.ENABLE_INGESTION !== 'false') {
      globalIngestion.startScheduler();
    }

    // Start simulator only AFTER db is ready so writes go to PostgreSQL
    if (process.env.ENABLE_SIMULATOR === 'true') {
      deviceSimulator.start();
    }
  } catch (err) {
    logger.error('[DB] Init error — refusing to start with an unavailable database', {
      error: err.message,
    });
    process.exit(1);
  }
})();

// Start WebSocket server for actuator feedback
startActuatorWebSocket(8081);

// Wire notification dispatcher to broadcast via actuator WS
notificationDispatcher.setWsBroadcaster(broadcastNotification, getClientCount);

// Wire alert engine to broadcast alerts via actuator WS
alertEngine.setBroadcastAlert(broadcastAlert);

logger.info('All routes mounted successfully');

// Remove X-Powered-By
app.disable('x-powered-by');

const httpServer = app.listen(PORT, () => {
  logger.info(`PERN Backend running on http://localhost:${PORT}`);
  if (!process.env.OPENROUTER_API_KEY) {
    logger.warn('[Config] OPENROUTER_API_KEY not set — AI features will fail at runtime');
  }
  protocolManager.startAll();

  // Bridge every protocol (MQTT, HTTP, WebSocket) into the shared ingestion
  // path so all device types surface to the frontend uniformly.
  protocolManager.onData((data) => {
    if (data && data.sensors) {
      ingestReading({
        device: data.device,
        timestamp: data.timestamp || Date.now(),
        sensors: data.sensors,
        _source: 'adapter',
      }).catch(e => logger.error('[Protocol] Ingest error', { error: e.message }));
    }
  });

  // Start alert escalation checker (every 60s)
  escalationInterval = alertEngine.startEscalationChecker(60000);

    // Start data retention cleanup (every hour)
    dataRetention.start(3600000);
});

httpServer.on('error', (err) => {
  logger.error('[HTTP] Server error', { error: err.message });
});

let shuttingDown = false;
let escalationInterval = null;
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`[SHUTDOWN] ${signal} received — closing connections`);
  if (escalationInterval) clearInterval(escalationInterval);
  deviceSimulator.stop();
  if (globalIngestion.stopScheduler) globalIngestion.stopScheduler();
  if (dataRetention.stop) dataRetention.stop();
  automationEngine.stop();
  protocolManager.stopAll?.();
  try { stopActuatorWebSocket(); } catch (e) { /* noop */ }
  try { mqttClient.end(true); } catch (e) { /* noop */ }
  try { await db.pool.end(); } catch (e) { /* noop */ }
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
