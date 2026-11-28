#!/usr/bin/env node
/**
 * Registers the ESP32 field prototype and issues a dedicated device API key.
 *
 *   node scripts/register-esp32.js [deviceId]
 *
 * The key is printed ONCE to stdout. It is stored in PostgreSQL only as a
 * SHA-256 hash. Never commit the printed key.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const db = require('../db');
const { generateApiKey, sha256 } = require('../middleware/device-auth');

const DEVICE_ID = process.argv[2] || 'pern-esp32-01';

(async () => {
  await db.upsertDevice({
    id: DEVICE_ID,
    name: 'ESP32 HW-828 Field Prototype',
    type: 'ESP32',
    status: 'offline',
    lastSeen: null,
  });

  const key = generateApiKey();
  await db.storeDeviceApiKey(DEVICE_ID, sha256(key));

  console.log(JSON.stringify({
    device_id: DEVICE_ID,
    api_key: key,
    note: 'Shown once. Store in the firmware build config, never in git.',
  }, null, 2));
  process.exit(0);
})().catch((err) => {
  console.error('Registration failed:', err.message);
  process.exit(1);
});
