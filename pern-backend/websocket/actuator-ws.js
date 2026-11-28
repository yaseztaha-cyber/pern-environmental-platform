/**
 * PERN WebSocket Server for Real Actuator Feedback
 *
 * Authenticates connections via JWT token in the upgrade request,
 * then broadcasts sensor readings, actuator status, alerts, and
 * notifications to all authorized clients.
 */

const WebSocket = require('ws');
const url = require('url');
const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');
const { ENFORCE_AUTH, _JWT_SECRET, grantDemoIdentity } = require('../auth');

let wss = null;
const clients = new Set();
let heartbeatInterval = null;
const metrics = { wsBroadcasts: 0, wsMessagesSent: 0 };
// Backpressure guard: cap concurrent clients so fan-out stays bounded (F-22)
const MAX_CLIENTS = Number(process.env.WS_MAX_CLIENTS) || 500;

async function authenticateConnection(req) {
  // Extract token from query string or Authorization header
  const parsed = url.parse(req.url, true);
  const token = parsed.query.token
    || (req.headers.authorization && req.headers.authorization.split(' ')[1]);

  if (!token) {
    if (!ENFORCE_AUTH()) return grantDemoIdentity(req);
    return null;
  }

  // Try local JWT first
  try {
    const decoded = jwt.verify(token, _JWT_SECRET);
    return decoded;
  } catch { /* try Logto */ }

  // Try Logto JWKS fallback
  const logtoEndpoint = process.env.LOGTO_ENDPOINT;
  const logtoAppId = process.env.LOGTO_APP_ID;
  if (logtoEndpoint && logtoAppId && logtoEndpoint !== 'http://localhost:3001') {
    try {
      const { createRemoteJWKSet, jwtVerify } = require('jose');
      const jwks = createRemoteJWKSet(new URL(`${logtoEndpoint}/oidc/jwks`));
      const { payload } = await jwtVerify(token, jwks, {
        issuer: `${logtoEndpoint}/oidc`,
        audience: logtoAppId,
      });
      return payload;
    } catch { /* failed */ }
  }

  if (!ENFORCE_AUTH()) return grantDemoIdentity(req);
  return null;
}

function startActuatorWebSocket(port = 8081) {
  wss = new WebSocket.Server({ port, maxPayload: 64 * 1024 });

  wss.on('error', (err) => {
    logger.error('[ActuatorWS] Server error', { error: err.message });
  });

  wss.on('connection', (ws, req) => {
    // Authenticate asynchronously, then decide whether to keep the connection
    authenticateConnection(req).then(user => {
      if (!user) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      if (clients.size >= MAX_CLIENTS) {
        logger.warn('[ActuatorWS] Connection rejected — at capacity', { total: clients.size });
        ws.close(1013, 'Server at capacity');
        return;
      }

      ws.user = user;
      ws.isAlive = true;
      clients.add(ws);
      logger.info('[ActuatorWS] Client connected', { user: user.sub, total: clients.size });

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('error', (err) => {
        if (err.message !== 'read ECONNRESET' && err.message !== 'write after end') {
          logger.warn('[ActuatorWS] Client error', { error: err.message });
        }
        clients.delete(ws);
      });

      ws.on('close', () => {
        clients.delete(ws);
        logger.debug('[ActuatorWS] Client disconnected', { user: user.sub, total: clients.size });
      });
    }).catch(err => {
      logger.error('[ActuatorWS] Auth error', { error: err.message });
      ws.close(4001, 'Unauthorized');
    });
  });

  // Setup 30-second ping/pong heartbeat check
  heartbeatInterval = setInterval(() => {
    clients.forEach((ws) => {
      if (ws.isAlive === false) {
        clients.delete(ws);
        return ws.terminate();
      }
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  logger.info('[ActuatorWS] WebSocket server running', { port });
}

function stopActuatorWebSocket() {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
  if (!wss) return;
  clients.forEach((client) => {
    try { client.close(); } catch (e) { /* noop */ }
  });
  clients.clear();
  wss.close();
  wss = null;
}

function broadcastActuatorStatus(status) {
  const message = JSON.stringify({
    type: 'actuator-status',
    ...status,
    timestamp: Date.now()
  });

  clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

function broadcastNotification(title, message, severity) {
  const payload = JSON.stringify({
    type: 'notification',
    title,
    message,
    severity,
    timestamp: Date.now(),
  });

  clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

let pendingBatch = null;
let batchTimer = null;
const BATCH_INTERVAL_MS = 50;

function broadcastSensorReading(reading) {
  if (!pendingBatch) pendingBatch = [];
  pendingBatch.push(reading);
  
  if (!batchTimer) {
    batchTimer = setTimeout(() => {
      const batch = pendingBatch;
      pendingBatch = null;
      batchTimer = null;
      
      const payload = JSON.stringify({ type: 'batch', readings: batch, timestamp: new Date().toISOString() });
      
      for (const client of clients) {
        try {
          if (client.readyState === 1) { // WebSocket.OPEN
            client.send(payload);
          }
        } catch (err) {
          // Client send failed, will be cleaned up on next pong timeout
        }
      }
      
      metrics.wsBroadcasts = (metrics.wsBroadcasts || 0) + 1;
      metrics.wsMessagesSent = (metrics.wsMessagesSent || 0) + batch.length;
    }, BATCH_INTERVAL_MS);
  }
}

function broadcastAlert(alert) {
  const payload = JSON.stringify({
    type: 'alert',
    ...alert,
    timestamp: Date.now(),
  });

  clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

function broadcastDeviceHeartbeat(payload) {
  const message = JSON.stringify({
    type: 'device-heartbeat',
    ...payload,
    timestamp: Date.now(),
  });

  clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

function broadcastOtaStatus(payload) {
  const message = JSON.stringify({
    type: 'device-ota-status',
    ...payload,
    timestamp: Date.now(),
  });

  clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

function broadcastConfigAck(payload) {
  const message = JSON.stringify({
    type: 'device-config-ack',
    ...payload,
    timestamp: Date.now(),
  });

  clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

function getClientCount() {
  return clients.size;
}

module.exports = {
  startActuatorWebSocket,
  stopActuatorWebSocket,
  broadcastActuatorStatus,
  broadcastNotification,
  broadcastSensorReading,
  broadcastAlert,
  broadcastDeviceHeartbeat,
  broadcastOtaStatus,
  broadcastConfigAck,
  getClientCount,
};
