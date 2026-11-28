/**
 * ehi-backfill.cjs — one-shot CLI: derive EHI history from stored device readings.
 *
 * Honesty contract:
 * - Only processes readings WITH the provenance you explicitly pass
 *   (default 'measured' — real measurement-device traffic). Readings whose
 *   origin is unknown/simulated are never silently promoted.
 * - Derived rows are stamped provenance='derived' and recorded_at is the
 *   reading's server-receipt time (created_at) — no timestamp rewriting.
 * - Idempotent: a (device_id, recorded_at) row already in ehi_history is skipped.
 *
 * Usage:
 *   node scripts/ehi-backfill.cjs [--device <id>] [--provenance measured]
 *        [--from <ISO>] [--to <ISO>] [--dry-run]
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const db = require('../models/connection');
const sensorModel = require('../models/sensor');
const { calculateScientificEHI, EXPECTED_SENSORS } = require('../lib/scientific-ehi');
const { PROVENANCE_VALUES } = require('../lib/provenance');

const args = process.argv.slice(2);
function argValue(flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 ? args[idx + 1] : undefined;
}
const dryRun = args.includes('--dry-run');
const deviceId = argValue('--device');
const provenance = argValue('--provenance') || 'measured';
const from = argValue('--from');
const to = argValue('--to');

if (!PROVENANCE_VALUES.includes(provenance)) {
  console.error(`Invalid provenance '${provenance}'. Allowed: ${PROVENANCE_VALUES.join(', ')}`);
  process.exit(1);
}

function sanitizeSensors(raw) {
  const out = {};
  for (const key of EXPECTED_SENSORS) {
    const v = raw?.[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
  }
  return out;
}

(async () => {
  const conditions = ['provenance = $1'];
  const params = [provenance];
  let idx = 2;
  if (deviceId) { conditions.push(`device_id = $${idx++}`); params.push(deviceId); }
  if (from) { conditions.push(`created_at >= $${idx++}`); params.push(from); }
  if (to) { conditions.push(`created_at <= $${idx++}`); params.push(to); }

  const dbAvailable = db.isAvailable();
  if (!dbAvailable && !dryRun) {
    console.error('Database unavailable — refusing to run in memory-fallback mode (rows would not be persisted).');
    process.exit(1);
  }
  if (!dbAvailable) {
    console.error('Database unavailable — cannot even read source readings. Aborting.');
    process.exit(1);
  }

  const result = await db.pool.query(
    `SELECT device_id, sensors, created_at FROM sensor_readings WHERE ${conditions.join(' AND ')} ORDER BY device_id, timestamp ASC`,
    params
  );

  const existing = await db.pool.query(
    `SELECT device_id, recorded_at FROM ehi_history`
  );
  const existingKeys = new Set(
    existing.rows.map((r) => `${r.device_id}|${new Date(r.recorded_at).toISOString()}`)
  );

  let derived = 0;
  let skippedNoInputs = 0;
  let skippedDuplicate = 0;
  const pending = [];

  for (const row of result.rows) {
    const sensors = sanitizeSensors(row.sensors);
    if (Object.keys(sensors).length === 0) { skippedNoInputs++; continue; }
    const ehi = calculateScientificEHI(sensors);
    if (!ehi) { skippedNoInputs++; continue; }
    const key = `${row.device_id}|${new Date(row.created_at).toISOString()}`;
    if (existingKeys.has(key)) { skippedDuplicate++; continue; }
    existingKeys.add(key);
    pending.push({ device_id: row.device_id, ehi: ehi.score, category: ehi.category, recorded_at: row.created_at });
    derived++;
  }

  if (dryRun) {
    console.log(`DRY RUN — would insert ${derived} derived EHI rows (skipped: ${skippedDuplicate} duplicates, ${skippedNoInputs} without real inputs)`);
    pending.slice(0, 10).forEach((p) => console.log('  sample:', p.device_id, p.ehi, p.category, p.recorded_at));
    process.exit(0);
  }

  for (const p of pending) {
    await sensorModel.saveEHIHistory(p.device_id, p.ehi, p.category, 'derived', p.recorded_at);
  }

  let persisted = 0;
  for (const p of pending) {
    const check = await db.pool.query(
      `SELECT 1 FROM ehi_history WHERE device_id = $1 AND recorded_at = $2`,
      [p.device_id, p.recorded_at]
    );
    if (check.rowCount > 0) persisted++;
  }

  console.log(`Derived ${derived} EHI rows (provenance '${provenance}', recorded_at = reading created_at) — persisted: ${persisted}, skipped: ${skippedDuplicate} duplicates, ${skippedNoInputs} without real inputs`);
  if (persisted < derived) {
    console.error(`PERSISTENCE MISMATCH: ${derived - persisted} rows did not reach PostgreSQL (DB fallback?).`);
    process.exit(1);
  }
  await db.pool.end();
  process.exit(0);
})().catch((e) => {
  console.error('ehi-backfill failed:', e.message);
  process.exit(1);
});
