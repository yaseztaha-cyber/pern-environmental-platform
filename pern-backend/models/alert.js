/**
 * Alert Model
 * Alerts (legacy), alert rules (user-configurable), and alert history.
 */

const { pool, withFallback, memory, dbAvailable } = require('./connection');
const logger = require('../utils/logger');

// ============================================================
// ALERTS (legacy — kept for backward compat)
// ============================================================

async function saveAlert(alert) {
  try {
    const result = await withFallback(() => pool.query(
      `INSERT INTO alerts (device_id, sensor, level, title, detail)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`,
      [alert.deviceId, alert.sensor, alert.level, alert.title, alert.detail]
    ));
    return result.rows[0];
  } catch (err) { logger.warn("[DB] saveAlert failed", { error: err.message });
    const row = {
      id: memory.alerts.length + 1,
      device_id: alert.deviceId,
      sensor: alert.sensor,
      level: alert.level,
      title: alert.title,
      detail: alert.detail,
      acknowledged: false,
      created_at: new Date(),
    };
    memory.alerts.push(row);
    if (memory.alerts.length > 1000) memory.alerts.splice(0, memory.alerts.length - 1000);
    return row;
  }
}

async function getAlerts(deviceId, limit = 50) {
  try {
    const conditions = [];
    const params = [];
    let idx = 1;
    if (deviceId) { conditions.push(`device_id = $${idx++}`); params.push(deviceId); }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit);
    const result = await withFallback(() => pool.query(
      `SELECT * FROM alerts ${where} ORDER BY created_at DESC LIMIT $${idx}`,
      params
    ));
    return result.rows;
  } catch (err) { logger.warn("[DB] getAlerts failed", { error: err.message });
    const rows = deviceId
      ? memory.alerts.filter(a => a.device_id === deviceId)
      : memory.alerts;
    return rows.slice(-limit);
  }
}

async function acknowledgeAlert(id) {
  try {
    return await withFallback(() => pool.query(`UPDATE alerts SET acknowledged = true WHERE id = $1`, [id]));
  } catch (err) { logger.warn("[DB] acknowledgeAlert failed", { error: err.message });
    const row = memory.alerts.find(a => a.id === Number(id));
    if (row) row.acknowledged = true;
  }
}

// ============================================================
// ALERT RULES (new — user-configurable)
// ============================================================

async function getAlertRules(orgId) {
  if (!dbAvailable()) return [];
  try {
    const query = orgId
      ? `SELECT * FROM alert_rules WHERE organization_id = $1 ORDER BY created_at DESC`
      : `SELECT * FROM alert_rules ORDER BY created_at DESC`;
    const params = orgId ? [orgId] : [];
    const result = await pool.query(query, params);
    return result.rows;
  } catch (err) { logger.warn("[DB] getAlertRules failed", { error: err.message });
    return [];
  }
}

async function getAlertRule(id) {
  try {
    const result = await pool.query(`SELECT * FROM alert_rules WHERE id = $1`, [id]);
    return result.rows[0] || null;
  } catch (err) { logger.warn("[DB] getAlertRule failed", { error: err.message });
    return null;
  }
}

async function saveAlertRule(rule) {
  const channelsJson = typeof rule.notification_channels === 'object'
    ? JSON.stringify(rule.notification_channels)
    : JSON.stringify(rule.notification_channels || ['ntfy']);
  const orgId = rule.organization_id || 'default';

  try {
    await pool.query(
      `INSERT INTO alert_rules (id, name, sensor, operator, threshold, severity, notification_channels, enabled, organization_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name, sensor = EXCLUDED.sensor, operator = EXCLUDED.operator,
         threshold = EXCLUDED.threshold, severity = EXCLUDED.severity,
         notification_channels = EXCLUDED.notification_channels, enabled = EXCLUDED.enabled,
         organization_id = EXCLUDED.organization_id`,
      [rule.id, rule.name, rule.sensor, rule.operator, rule.threshold,
       rule.severity || 'warning', channelsJson, rule.enabled !== false, orgId]
    );
  } catch (err) {
    logger.error('[DB] saveAlertRule failed', { error: err.message });
    throw err;
  }
}

async function deleteAlertRule(id) {
  try {
    return await pool.query(`DELETE FROM alert_rules WHERE id = $1`, [id]);
  } catch (err) { logger.warn("[DB] deleteAlertRule failed", { error: err.message });
  }
}

// ============================================================
// ALERT HISTORY
// ============================================================

async function triggerAlert(entry) {
  try {
    const result = await withFallback(() => pool.query(
      `INSERT INTO alert_history (alert_rule_id, device_id, sensor, value, severity, message)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, triggered_at`,
      [entry.alertRuleId, entry.deviceId, entry.sensor, entry.value, entry.severity, entry.message]
    ));
    return result.rows[0];
  } catch (err) { logger.warn("[DB] triggerAlert failed", { error: err.message });
    return { id: Date.now(), triggered_at: new Date() };
  }
}

async function getAlertHistory(options = {}) {
  if (!dbAvailable()) return [];
  const { limit = 50, severity, acknowledged, deviceId } = options;
  const conditions = [];
  const params = [];
  let idx = 1;
  if (severity) { conditions.push(`severity = $${idx++}`); params.push(severity); }
  if (acknowledged !== undefined) { conditions.push(`acknowledged = $${idx++}`); params.push(acknowledged); }
  if (deviceId) { conditions.push(`device_id = $${idx++}`); params.push(deviceId); }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT * FROM alert_history ${where} ORDER BY triggered_at DESC LIMIT $${idx}`,
      [...params, limit]
    );
    return result.rows;
  } catch (err) { logger.warn("[DB] getAlertHistory failed", { error: err.message });
    return [];
  }
}

async function acknowledgeAlertHistory(id, userId) {
  try {
    return await pool.query(
      `UPDATE alert_history SET acknowledged = true, acknowledged_by = $2, acknowledged_at = NOW() WHERE id = $1`,
      [id, userId || 'unknown']
    );
  } catch (err) { logger.warn("[DB] acknowledgeAlertHistory failed", { error: err.message });
  }
}

async function updateAlertSeverity(id, newSeverity) {
  try {
    return await pool.query(
      `UPDATE alert_history SET severity = $2 WHERE id = $1`,
      [id, newSeverity]
    );
  } catch (err) { logger.warn("[DB] updateAlertSeverity failed", { error: err.message });
  }
}

async function getUnacknowledgedAlertCount(severity) {
  try {
    const query = severity
      ? `SELECT COUNT(*)::int as count FROM alert_history WHERE acknowledged = false AND severity = $1`
      : `SELECT COUNT(*)::int as count FROM alert_history WHERE acknowledged = false`;
    const params = severity ? [severity] : [];
    const result = await pool.query(query, params);
    return result.rows[0]?.count || 0;
  } catch (err) { logger.warn("[DB] getUnacknowledgedAlertCount failed", { error: err.message });
    return 0;
  }
}

module.exports = {
  saveAlert, getAlerts, acknowledgeAlert, updateAlertSeverity,
  getAlertRules, getAlertRule, saveAlertRule, deleteAlertRule,
  triggerAlert, getAlertHistory, acknowledgeAlertHistory, getUnacknowledgedAlertCount,
};
