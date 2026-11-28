/**
 * Sensor Model
 * Sensor readings, thresholds, EHI history, and automation rules/logs.
 */

const { pool, withFallback, memory, dbAvailable } = require('./connection');
const logger = require('../utils/logger');
const { normalizeProvenance, normalizeSource } = require('../lib/provenance');

// ============================================================
// SENSOR READINGS
// ============================================================

async function saveSensorReading(reading) {
  const { device, timestamp, sensors } = reading;
  const provenance = normalizeProvenance(reading.provenance);
  const source = normalizeSource(reading.source);
  const timestampCorrected = reading.timestamp_corrected === true;
  try {
    // Idempotency (B3): devices retry identical payloads after HTTP timeouts
    // or MQTT redelivery. Skip a row that already exists for the same
    // device + timestamp + sensors so retries do not duplicate history.
    // Different payload at the same timestamp is still stored (payload is
    // part of the key). rowCount 0 signals a deduplicated retry.
    // Explicit casts are required: with INSERT ... SELECT, PostgreSQL cannot
    // deduce parameter types consistently between the SELECT list and the
    // subquery (42P08) unless every parameter is cast.
    const sourceType = reading.source_type || provenance || 'unknown';
    const sourceId = reading.source_id || device || '';
    const observedAt = reading.timestamp ? new Date(Number(reading.timestamp)) : new Date();
    const seqNum = reading.seq != null ? Number(reading.seq) : (reading.sequence != null ? Number(reading.sequence) : null);
    const rawValue = reading.raw_value ? JSON.stringify(reading.raw_value) : JSON.stringify(sensors);
    const metadata = reading.metadata ? JSON.stringify(reading.metadata) : '{}';
    return await withFallback(() => pool.query(
      `INSERT INTO sensor_readings (device_id, timestamp, sensors, provenance, source, timestamp_corrected, quality_status, quality_flags, validation_version, source_type, source_id, observed_at, measurement_method, sequence_number, raw_value, metadata)
       SELECT $1::text, $2::bigint, $3::jsonb, $4::text, $5::text, $6::boolean, $7::text, $8::jsonb, $9::text, $10::text, $11::text, $12::timestamp, $13::text, $14::bigint, $15::jsonb, $16::jsonb
       WHERE NOT EXISTS (
         SELECT 1 FROM sensor_readings
         WHERE device_id = $1::text AND timestamp = $2::bigint AND sensors = $3::jsonb
       )`,
      [device, timestamp, sensors, provenance, source, timestampCorrected,
       reading.quality_status || 'unknown', JSON.stringify(reading.quality_flags || []), reading.validation_version || 'pern-dq-1.0',
       sourceType, sourceId, observedAt, reading.measurement_method || 'direct', seqNum, rawValue, metadata]
    ));
  } catch (err) {
    logger.warn('[DB] saveSensorReading failed', { error: err.message });
    memory.sensorReadings.push({ device_id: device, timestamp, sensors, provenance, source, timestamp_corrected: timestampCorrected, source_type: reading.source_type || provenance || 'unknown', sequence_number: reading.seq || null });
    if (memory.sensorReadings.length > 2000) memory.sensorReadings.splice(0, memory.sensorReadings.length - 2000);
  }
}

function withProvenanceDefaults(row) {
  if (!row || typeof row !== 'object') return row;
  if (!row.provenance) row.provenance = 'unknown';
  if (row.source === undefined || row.source === null) row.source = '';
  return row;
}

async function getRecentReadings(limit = 50) {
  try {
    const result = await withFallback(() => pool.query(
      `SELECT * FROM sensor_readings ORDER BY created_at DESC LIMIT $1`,
      [limit]
    ));
    return result.rows.map(withProvenanceDefaults);
  } catch (err) {
    logger.warn('[DB] getRecentReadings failed', { error: err.message });
    return memory.sensorReadings.slice(-limit).map(withProvenanceDefaults);
  }
}

async function getReadingsByDateRange(from, to, device, limit = 500) {
  const conditions = [];
  const params = [];
  let idx = 1;
  if (from) { conditions.push(`created_at >= $${idx++}`); params.push(new Date(from)); }
  if (to) { conditions.push(`created_at <= $${idx++}`); params.push(new Date(to)); }
  if (device) { conditions.push(`device_id = $${idx++}`); params.push(device); }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT * FROM sensor_readings ${where} ORDER BY created_at DESC LIMIT $${idx}`,
      [...params, limit]
    );
    return result.rows;
  } catch (err) { logger.warn("[DB] getReadingsByDateRange failed", { error: err.message });
    return [];
  }
}

// ============================================================
// ALERT THRESHOLDS
// ============================================================

async function getThresholds() {
  try {
    const result = await withFallback(() => pool.query(`SELECT * FROM alert_thresholds`));
    return result.rows;
  } catch (err) { logger.warn("[DB] getThresholds failed", { error: err.message });
    return Object.values(memory.thresholds);
  }
}

async function saveThreshold(sensor, min, max, enabled) {
  try {
    return await withFallback(() => pool.query(
      `INSERT INTO alert_thresholds (sensor, min, max, enabled) VALUES ($1, $2, $3, $4)
       ON CONFLICT (sensor) DO UPDATE SET min = EXCLUDED.min, max = EXCLUDED.max, enabled = EXCLUDED.enabled`,
      [sensor, min, max, enabled]
    ));
  } catch (err) { logger.warn("[DB] saveThreshold failed", { error: err.message });
    memory.thresholds[sensor] = { sensor, min, max, enabled };
  }
}

// ============================================================
// EHI HISTORY
// ============================================================

async function saveEHIHistory(deviceId, ehi, category, provenance = 'derived', recordedAt = null) {
  const key = deviceId || 'global';
  const prov = normalizeProvenance(provenance, 'derived');
  const recorded = recordedAt ? new Date(recordedAt) : new Date();
  const useRecorded = recordedAt != null && !isNaN(recorded.getTime());
  try {
    return await withFallback(() => pool.query(
      useRecorded
        ? `INSERT INTO ehi_history (device_id, ehi, category, provenance, recorded_at) VALUES ($1, $2, $3, $4, $5)`
        : `INSERT INTO ehi_history (device_id, ehi, category, provenance, recorded_at) VALUES ($1, $2, $3, $4, NOW())`,
      useRecorded ? [key, ehi, category, prov, recorded] : [key, ehi, category, prov]
    ));
  } catch (err) { logger.warn("[DB] saveEHIHistory failed", { error: err.message });
    memory.ehiHistory.push({ device_id: key, ehi, category, provenance: prov, recorded_at: useRecorded ? recorded : new Date() });
    if (memory.ehiHistory.length > 2000) memory.ehiHistory.splice(0, memory.ehiHistory.length - 2000);
  }
}

async function getEHIHistory(deviceId, limit = 100, options = {}) {
  const key = deviceId || 'global';
  const { from, to } = options;
  try {
    let query = `SELECT ehi, category, recorded_at, COALESCE(provenance, 'derived') AS provenance FROM ehi_history WHERE device_id = $1`;
    const params = [key];
    let idx = 2;
    if (from) { query += ` AND recorded_at >= $${idx++}`; params.push(new Date(from)); }
    if (to) { query += ` AND recorded_at <= $${idx++}`; params.push(new Date(to)); }
    query += ` ORDER BY recorded_at DESC LIMIT $${idx}`;
    params.push(limit);
    const result = await withFallback(() => pool.query(query, params));
    return result.rows.reverse();
  } catch (err) { logger.warn("[DB] getEHIHistory failed", { error: err.message });
    let rows = memory.ehiHistory.filter(r => r.device_id === key);
    if (from) rows = rows.filter(r => new Date(r.recorded_at) >= new Date(from));
    if (to) rows = rows.filter(r => new Date(r.recorded_at) <= new Date(to));
    return rows.slice(-limit).reverse();
  }
}

/**
 * Batch EHI history — single query for many devices (avoids N+1
 * sequential getEHIHistory calls + in-JS sort/slice).
 */
async function getEHIHistoryBatch(deviceIds, limit = 500, options = {}) {
  const { from, to } = options || {};
  if (!Array.isArray(deviceIds) || deviceIds.length === 0) return [];
  try {
    let query = `SELECT device_id, ehi, category, recorded_at, COALESCE(provenance, 'derived') AS provenance FROM ehi_history WHERE device_id = ANY($1)`;
    const params = [deviceIds];
    let idx = 2;
    if (from) { query += ` AND recorded_at >= $${idx++}`; params.push(new Date(from)); }
    if (to) { query += ` AND recorded_at <= $${idx++}`; params.push(new Date(to)); }
    query += ` ORDER BY recorded_at DESC LIMIT $${idx}`;
    params.push(limit);
    const result = await withFallback(() => pool.query(query, params));
    return result.rows.reverse();
  } catch (err) {
    logger.warn("[DB] getEHIHistoryBatch failed", { error: err.message });
    let rows = memory.ehiHistory.filter(r => deviceIds.includes(r.device_id));
    if (from) rows = rows.filter(r => new Date(r.recorded_at) >= new Date(from));
    if (to) rows = rows.filter(r => new Date(r.recorded_at) <= new Date(to));
    return rows.sort((a, b) => new Date(a.recorded_at) - new Date(b.recorded_at)).slice(-limit);
  }
}

// ============================================================
// AUTOMATION
// ============================================================

async function saveAutomationLog(log) {
  if (!dbAvailable()) return;
  try {
    await pool.query(
      `INSERT INTO automation_logs (rule_id, rule_name, sensor, value) VALUES ($1, $2, $3, $4)`,
      [log.ruleId, log.ruleName, log.sensor, log.value]
    );
  } catch (err) { logger.warn("[DB] saveAutomationLog failed", { error: err.message }); }
}

async function getAutomationLogs(limit = 30) {
  if (!dbAvailable()) return [];
  try {
    const result = await pool.query(
      `SELECT * FROM automation_logs ORDER BY timestamp DESC LIMIT $1`,
      [limit]
    );
    return result.rows;
  } catch (err) { logger.warn("[DB] getAutomationLogs failed", { error: err.message });
    return [];
  }
}

async function getAutomationRules() {
  if (!dbAvailable()) return [];
  try {
    const result = await pool.query(`SELECT * FROM automation_rules`);
    return result.rows;
  } catch (err) { logger.warn("[DB] getAutomationRules failed", { error: err.message });
    return [];
  }
}

async function saveAutomationRule(rule) {
  const actionJson = typeof rule.action === 'object' ? JSON.stringify(rule.action) : rule.action;
  const orgId = rule.organization_id || 'default';

  try {
    await pool.query(
      `INSERT INTO automation_rules (id, name, sensor, operator, threshold, action, enabled, organization_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         sensor = EXCLUDED.sensor,
         operator = EXCLUDED.operator,
         threshold = EXCLUDED.threshold,
         action = EXCLUDED.action,
         enabled = EXCLUDED.enabled,
         organization_id = EXCLUDED.organization_id`,
      [rule.id, rule.name, rule.sensor, rule.operator, rule.threshold, actionJson, rule.enabled, orgId]
    );
  } catch (err) { logger.warn("[DB] saveAutomationRule failed", { error: err.message }); }
}

async function deleteAutomationRule(id) {
  if (!dbAvailable()) return;
  try {
    await pool.query(`DELETE FROM automation_rules WHERE id = $1`, [id]);
  } catch (err) { logger.warn("[DB] deleteAutomationRule failed", { error: err.message }); }
}

// ============================================================
// DEMO READINGS — isolated synthetic dataset (F-05 remediation)
// ============================================================
// Seed/demo utilities write HERE, never into sensor_readings. Rows are
// always provenance='simulated'. Viewable + removable via the demo routes;
// never mixed into production reads.

async function saveDemoReading(reading) {
  const { device, timestamp, sensors } = reading;
  const source = normalizeSource(reading.source, 'seed-demo');
  try {
    return await withFallback(() => pool.query(
      `INSERT INTO demo_readings (device_id, timestamp, sensors, provenance, source) VALUES ($1, $2, $3, 'simulated', $4)`,
      [device, timestamp, sensors, source]
    ));
  } catch (err) {
    logger.warn('[DB] saveDemoReading failed', { error: err.message });
  }
}

async function getDemoReadings(limit = 100) {
  try {
    const result = await withFallback(() => pool.query(
      `SELECT * FROM demo_readings ORDER BY created_at DESC LIMIT $1`, [limit]
    ));
    return result.rows;
  } catch (err) { logger.warn("[DB] getDemoReadings failed", { error: err.message }); return []; }
}

async function clearDemoReadings() {
  try {
    const result = await withFallback(() => pool.query(`DELETE FROM demo_readings`));
    return result.rowCount ?? 0;
  } catch (err) { logger.warn("[DB] clearDemoReadings failed", { error: err.message }); return 0; }
}

module.exports = {
  saveSensorReading, getRecentReadings, getReadingsByDateRange,
  getThresholds, saveThreshold,
  saveEHIHistory, getEHIHistory, getEHIHistoryBatch,
  saveAutomationLog, getAutomationLogs, getAutomationRules, saveAutomationRule, deleteAutomationRule,
  saveDemoReading, getDemoReadings, clearDemoReadings,
};
