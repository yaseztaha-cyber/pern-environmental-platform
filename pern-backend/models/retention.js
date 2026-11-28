/**
 * Retention Model
 * Data retention policies and cleanup operations.
 */

const { pool } = require('./connection');
const logger = require('../utils/logger');

const RETENTION_WHITELIST = new Set([
  'external_readings', 'wind_trajectories', 'plume_events',
  'sensor_confidence_scores', 'sensor_readings', 'device_readings',
  'ehi_history', 'alert_history', 'audit_logs', 'automation_logs',
]);

async function runRetention(rules) {
  const summary = {};
  for (const rule of rules || []) {
    const table = rule.table;
    const column = rule.column;
    const days = Math.max(1, Math.min(3650, Number(rule.days) || 90));
    if (!RETENTION_WHITELIST.has(table) || !/^[a-z_]+$/.test(column)) {
      summary[table] = 0;
      continue;
    }
    try {
      const result = await pool.query(
        `DELETE FROM ${table} WHERE ${column} < NOW() - INTERVAL '${days} days'`
      );
      summary[table] = result.rowCount || 0;
    } catch (err) { logger.warn("[DB] runRetention failed", { error: err.message });
      summary[table] = 0;
    }
  }
  return summary;
}

// ============================================================
// DATA RETENTION POLICIES
// ============================================================

async function getDataRetentionPolicies(orgId) {
  try {
    const query = orgId
      ? `SELECT * FROM data_retention_policies WHERE organization_id = $1`
      : `SELECT * FROM data_retention_policies`;
    const params = orgId ? [orgId] : [];
    const result = await pool.query(query, params);
    return result.rows;
  } catch (err) { logger.warn("[DB] getDataRetentionPolicies failed", { error: err.message });
    return [];
  }
}

async function saveDataRetentionPolicy(policy) {
  try {
    return await pool.query(
      `INSERT INTO data_retention_policies (organization_id, sensor, retention_days, enabled)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (organization_id, sensor) DO UPDATE SET
         retention_days = EXCLUDED.retention_days, enabled = EXCLUDED.enabled`,
      [policy.organization_id || 'default', policy.sensor, policy.retention_days || 90, policy.enabled !== false]
    );
  } catch (err) { logger.warn("[DB] saveDataRetentionPolicy failed", { error: err.message });
  }
}

async function deleteDataRetentionPolicy(id) {
  try {
    return await pool.query(`DELETE FROM data_retention_policies WHERE id = $1`, [id]);
  } catch (err) { logger.warn("[DB] deleteDataRetentionPolicy failed", { error: err.message });
  }
}

async function cleanupOldData() {
  try {
    const policies = await pool.query(
      `SELECT * FROM data_retention_policies WHERE enabled = true`
    );
    let totalDeleted = 0;
    for (const p of policies.rows) {
      const result = await pool.query(
        `DELETE FROM sensor_readings
         WHERE created_at < NOW() - INTERVAL '1 day' * $1`,
        [p.retention_days]
      );
      totalDeleted += result.rowCount || 0;
    }
    if (totalDeleted > 0) {
      logger.info('[DB] Data retention cleanup', { deleted: totalDeleted });
    }
    return totalDeleted;
  } catch (err) { logger.warn("[DB] cleanupOldData failed", { error: err.message });
    return 0;
  }
}

module.exports = {
  runRetention, getDataRetentionPolicies, saveDataRetentionPolicy,
  deleteDataRetentionPolicy, cleanupOldData,
};
