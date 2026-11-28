/**
 * PERN Edge Computing Agent
 *
 * Lightweight Node.js agent that:
 * - Connects to a local MQTT broker and subscribes to sensor/#
 * - Buffers readings in a local SQLite database (better-sqlite3)
 * - Flushes buffered data to the PERN backend via HTTP POST /api/v3/ingest
 * - Exposes a health check endpoint on port 9090
 * - Handles graceful shutdown on SIGTERM
 */

const mqtt = require('mqtt');
const Database = require('better-sqlite3');
const fetch = require('node-fetch');
const http = require('http');
const path = require('path');

// ── Configuration via env vars ──
const MQTT_BROKER = process.env.MQTT_BROKER || 'mqtt://localhost:1883';
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:3000';
const FLUSH_INTERVAL_MS = parseInt(process.env.FLUSH_INTERVAL_MS, 10) || 30000;
const DEVICE_ID = process.env.DEVICE_ID || 'edge-agent-01';
// Optional device credential for backends with ENFORCE_DEVICE_AUTH=true.
// Unset by default (backend device-auth is a no-op unless enforcement is on).
const DEVICE_API_KEY = process.env.DEVICE_API_KEY || '';
const HEALTH_PORT = parseInt(process.env.HEALTH_PORT, 10) || 9090;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'edge-buffer.db');

// ── SQLite buffer ──
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS sensor_buffer (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    received_at INTEGER NOT NULL DEFAULT (unixepoch()),
    flushed INTEGER NOT NULL DEFAULT 0
  );
`);

const insertStmt = db.prepare(
  `INSERT INTO sensor_buffer (device_id, payload, received_at) VALUES (?, ?, ?)`
);
const markFlushedStmt = db.prepare(
  `UPDATE sensor_buffer SET flushed = 1 WHERE id = ?`
);
const unflushedStmt = db.prepare(
  `SELECT id, device_id, payload FROM sensor_buffer WHERE flushed = 0 ORDER BY id ASC LIMIT 500`
);
const countStmt = db.prepare(
  `SELECT COUNT(*) as count FROM sensor_buffer WHERE flushed = 0`
);

// ── State ──
let mqttClient = null;
let flushTimer = null;
let connected = false;
let startTime = Date.now();
let messagesReceived = 0;
let messagesFlushed = 0;
let lastFlushAt = 0;
let flushing = false;

// ── MQTT ──
function connectMQTT() {
  mqttClient = mqtt.connect(MQTT_BROKER, {
    clientId: `${DEVICE_ID}-${Date.now()}`,
    reconnectPeriod: 5000,
    clean: true,
  });

  mqttClient.on('connect', () => {
    connected = true;
    console.log(`[EDGE] Connected to MQTT broker at ${MQTT_BROKER}`);
    mqttClient.subscribe('sensor/#', { qos: 1 });
  });

  mqttClient.on('message', (topic, message) => {
    messagesReceived++;
    try {
      const deviceId = topic.split('/')[1] || DEVICE_ID;
      const payload = message.toString();
      insertStmt.run(deviceId, payload, Math.floor(Date.now() / 1000));
    } catch (err) {
      console.error('[EDGE] Failed to buffer message:', err.message);
    }
  });

  mqttClient.on('error', (err) => {
    connected = false;
    console.error('[EDGE] MQTT error:', err.message);
  });

  mqttClient.on('close', () => {
    connected = false;
    console.warn('[EDGE] MQTT connection closed');
  });
}

// ── Flush buffered data to backend ──
async function flushBuffer() {
  if (flushing) return;
  flushing = true;

  try {
    const rows = unflushedStmt.all();
    if (rows.length === 0) {
      flushing = false;
      return;
    }

    const BATCH_SIZE = 50;
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE);
      const payload = batch.map(r => {
        try {
          const parsed = JSON.parse(r.payload);
          // The agent only buffers MQTT `sensor/#` device traffic, so these
          // readings are genuine device data — declare 'measured' (HTTP
          // transport otherwise defaults to 'unknown' per provenance policy;
          // an explicit valid declared provenance in the device payload wins).
          return { deviceId: r.device_id, ...parsed, provenance: parsed.provenance || 'measured' };
        } catch {
          return { deviceId: r.device_id, sensors: { raw: r.payload }, provenance: 'measured' };
        }
      });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);

      try {
        const response = await fetch(`${BACKEND_URL}/api/v3/ingest`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(DEVICE_API_KEY ? { 'X-Api-Key': DEVICE_API_KEY } : {}),
          },
          body: JSON.stringify({ readings: payload, source: 'edge-agent', deviceId: DEVICE_ID }),
          signal: controller.signal,
        });

        clearTimeout(timer);

        if (response.ok) {
          batch.forEach(r => markFlushedStmt.run(r.id));
          messagesFlushed += batch.length;
          lastFlushAt = Date.now();
        } else {
          console.error(`[EDGE] Flush failed: HTTP ${response.status}`);
        }
      } catch (err) {
        clearTimeout(timer);
        if (err.name === 'AbortError') {
          console.error('[EDGE] Flush request timed out');
        } else {
          console.error('[EDGE] Flush error:', err.message);
        }
        break;
      }
    }
  } catch (err) {
    console.error('[EDGE] Flush error:', err.message);
  } finally {
    flushing = false;
  }
}

// ── Health check endpoint ──
function startHealthServer() {
  const server = http.createServer((req, res) => {
    if (req.url === '/health' || req.url === '/') {
      const buffered = countStmt.get().count;
      const uptime = Math.floor((Date.now() - startTime) / 1000);
      const status = {
        status: 'ok',
        deviceId: DEVICE_ID,
        mqttConnected: connected,
        uptime,
        messagesReceived,
        messagesFlushed,
        bufferedMessages: buffered,
        lastFlushAt: lastFlushAt || null,
        flushIntervalMs: FLUSH_INTERVAL_MS,
        backendUrl: BACKEND_URL,
        mqttBroker: MQTT_BROKER,
        timestamp: Date.now(),
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(status));
    } else {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    }
  });

  server.listen(HEALTH_PORT, () => {
    console.log(`[EDGE] Health check available at http://localhost:${HEALTH_PORT}/health`);
  });

  return server;
}

// ── Graceful shutdown ──
function shutdown(signal) {
  console.log(`[EDGE] ${signal} received — shutting down gracefully`);

  if (flushTimer) clearInterval(flushTimer);
  if (mqttClient) {
    try { mqttClient.end(true); } catch { /* noop */ }
  }

  // Final flush attempt
  flushBuffer().then(() => {
    db.close();
    process.exit(0);
  }).catch(() => {
    db.close();
    process.exit(0);
  });

  setTimeout(() => {
    db.close();
    process.exit(0);
  }, 5000);
}

// ── Main ──
console.log(`[EDGE] Starting PERN Edge Agent — Device: ${DEVICE_ID}`);
console.log(`[EDGE] MQTT: ${MQTT_BROKER} | Backend: ${BACKEND_URL} | Flush: ${FLUSH_INTERVAL_MS}ms`);

connectMQTT();
const healthServer = startHealthServer();

flushTimer = setInterval(flushBuffer, FLUSH_INTERVAL_MS);

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
