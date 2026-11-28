/**
 * Actuators Routes — actuator command routing through backend
 */

const express = require('express');
const router = express.Router();
const db = require('../db');
const logger = require('../utils/logger');
const rateLimiter = require('../middleware/rate-limiter');
const { withAuditLabel } = require('../middleware/audit-logger');
const { requireRole } = require('../middleware/rbac');
const { bruteForceProtection } = require('../middleware/brute-force');
const { sendError } = require('../middleware/error-handler');

const coreWriteLimiter = rateLimiter(60000, 60);
const isFailure = (req, body) => Boolean(body && body.error);

router.post('/command', coreWriteLimiter, requireRole('admin', 'supervisor', 'operator'), bruteForceProtection(isFailure), withAuditLabel('actuator.command', 'actuator'), async (req, res) => {
  const { deviceId, actuator, command, params } = req.body || {};
  if (!deviceId || !actuator || !command) {
    return sendError(res, Object.assign(new Error('deviceId, actuator, and command are required'), { code: 'VALIDATION_ERROR' }), 400);
  }

  const validCommands = ['on', 'off', 'set'];
  if (!validCommands.includes(command)) {
    return sendError(res, Object.assign(new Error(`command must be one of: ${validCommands.join(', ')}`), { code: 'VALIDATION_ERROR' }), 400);
  }

  if (!req.orgId) {
    return sendError(res, Object.assign(new Error('Organization context required'), { code: 'ORG_REQUIRED' }), 403);
  }

  const logEntry = {
    deviceId,
    actuator,
    command,
    params: params || {},
    userId: req.userId || req.user?.sub || 'anonymous',
    orgId: req.orgId,
    timestamp: Date.now(),
  };

  try {
    await db.logActuatorCommand(logEntry);
  } catch (err) {
    logger.warn('[Actuator] Failed to persist audit log', { error: err.message });
  }

  const mqttClient = req.app.get('mqttClient');
  const mqttTopic = `pern/devices/${deviceId}/actuators/${actuator}/command`;
  const mqttPayload = JSON.stringify({ command, params, ...logEntry });

  if (mqttClient && mqttClient.connected) {
    mqttClient.publish(mqttTopic, mqttPayload, { qos: 1 }, (err) => {
      if (err) {
        logger.error('[Actuator] MQTT publish failed', { error: err.message, topic: mqttTopic });
        return sendError(res, Object.assign(new Error('Failed to publish command to device'), { code: 'DEVICE_UNREACHABLE' }), 502);
      }
      logger.info('[Actuator] Command published', { deviceId, actuator, command, userId: logEntry.userId });
      res.json({ success: true, topic: mqttTopic, auditId: logEntry.timestamp });
    });
  } else {
    logger.warn('[Actuator] MQTT offline — command queued but not delivered', { deviceId, actuator, command });
    res.json({ success: true, warning: 'MQTT broker offline — command logged but not delivered', auditId: logEntry.timestamp });
  }
});

module.exports = router;
