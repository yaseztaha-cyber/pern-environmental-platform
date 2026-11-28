/**
 * Data Model
 * Audit logs, global data fabric (sources, virtual sensors, external readings,
 * feature vectors, confidence scores, wind trajectories, plume events),
 * and global API keys.
 */

const { pool, dbAvailable } = require('./connection');
const logger = require('../utils/logger');

// ============================================================
// AUDIT LOGS
// ============================================================

async function logAuditEvent(entry) {
  if (!dbAvailable()) return;
  try {
    return await pool.query(
      `INSERT INTO audit_logs (user_id, action, resource_type, resource_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [entry.user_id || 'system', entry.action, entry.resource_type || '',
       entry.resource_id || '', JSON.stringify(entry.details || {}), entry.ip_address || '']
    );
  } catch (err) { logger.warn("[DB] logAuditEvent failed", { error: err.message });
  }
}

async function getAuditLogs(options = {}) {
  const { limit = 100, user_id, resource_type } = options;
  const conditions = [];
  const params = [];
  let idx = 1;
  if (user_id) { conditions.push(`user_id = $${idx++}`); params.push(user_id); }
  if (resource_type) { conditions.push(`resource_type = $${idx++}`); params.push(resource_type); }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  try {
    const result = await pool.query(
      `SELECT * FROM audit_logs ${where} ORDER BY created_at DESC LIMIT $${idx}`,
      [...params, limit]
    );
    return result.rows;
  } catch (err) { logger.warn("[DB] getAuditLogs failed", { error: err.message });
    return [];
  }
}

// ============================================================
// GLOBAL DATA SOURCES
// ============================================================

async function upsertGlobalDataSource(source) {
  let client;
  try {
    client = await pool.connect();
    const { rows } = await client.query(`
      INSERT INTO global_data_sources (name, type, api_endpoint, country, active, confidence_weight, priority)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (name) DO UPDATE SET
        api_endpoint = EXCLUDED.api_endpoint,
        country = EXCLUDED.country,
        active = EXCLUDED.active,
        confidence_weight = EXCLUDED.confidence_weight,
        priority = EXCLUDED.priority
      RETURNING *
    `, [
      source.name,
      source.type,
      source.apiEndpoint ?? null,
      source.country ?? null,
      source.active ?? true,
      source.confidenceWeight ?? 0.5,
      source.priority ?? 5,
    ]);
    return rows[0] || null;
  } catch (err) {
    logger.warn('[DB] upsertGlobalDataSource failed', { error: err.message });
    return null;
  } finally {
    if (client) client.release();
  }
}

async function getGlobalDataSources(options = {}) {
  try {
    const params = [];
    let where = 'WHERE 1=1';
    if (options.active !== undefined) {
      params.push(options.active);
      where += ` AND active = $${params.length}`;
    }
    if (options.type) {
      params.push(options.type);
      where += ` AND type = $${params.length}`;
    }
    const { rows } = await pool.query(`
      SELECT * FROM global_data_sources ${where}
      ORDER BY priority ASC, name ASC
    `, params);
    return rows;
  } catch (err) { logger.warn("[DB] getGlobalDataSources failed", { error: err.message });
    return [];
  }
}

async function setSourceLastFetch(name) {
  let client;
  try {
    client = await pool.connect();
    await client.query(`
      UPDATE global_data_sources SET last_fetch = NOW() WHERE name = $1
    `, [name]);
  } catch (err) {
    logger.warn('[DB] setSourceLastFetch failed', { error: err.message });
  } finally {
    if (client) client.release();
  }
}

// ============================================================
// VIRTUAL SENSORS
// ============================================================

async function createVirtualSensor(sensor) {
  let client;
  try {
    client = await pool.connect();
    const { rows } = await client.query(`
      INSERT INTO virtual_sensors (source_type, latitude, longitude, grid_cell, parameters, source_id, organization_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (source_type, grid_cell) DO UPDATE SET
        latitude = EXCLUDED.latitude,
        longitude = EXCLUDED.longitude,
        parameters = EXCLUDED.parameters,
        source_id = EXCLUDED.source_id,
        last_reading_at = NOW()
      RETURNING *
    `, [
      sensor.sourceType,
      sensor.latitude ?? null,
      sensor.longitude ?? null,
      sensor.gridCell ?? null,
      Array.isArray(sensor.parameters) ? sensor.parameters : [],
      sensor.sourceId ?? null,
      sensor.organizationId || 'default',
    ]);
    return rows[0] || null;
  } catch (err) {
    logger.warn('[DB] createVirtualSensor failed', { error: err.message });
    return null;
  } finally {
    if (client) client.release();
  }
}

async function getVirtualSensors(options = {}) {
  try {
    const params = [];
    let where = 'WHERE 1=1';
    if (options.id) {
      params.push(options.id);
      where += ` AND id::text = $${params.length}`;
    }
    if (options.sourceType) {
      params.push(options.sourceType);
      where += ` AND source_type = $${params.length}`;
    }
    if (options.gridCell) {
      params.push(options.gridCell);
      where += ` AND grid_cell = $${params.length}`;
    }
    // Tenant scoping: non-admin viewers only see their own org's rows;
    // legacy rows predating the column count as the default org. Admins
    // (organizationId unset) see everything.
    if (options.organizationId) {
      params.push(options.organizationId);
      where += ` AND COALESCE(organization_id, 'default') = $${params.length}`;
    }
    const { rows } = await pool.query(`
      SELECT * FROM virtual_sensors ${where}
      ORDER BY last_reading_at DESC
    `, params);
    return rows;
  } catch (err) { logger.warn("[DB] getVirtualSensors failed", { error: err.message });
    return [];
  }
}

async function deleteVirtualSensor(id, options = {}) {
  if (id === undefined || id === null || id === '') return null;
  try {
    const params = [String(id)];
    // id::text matches both registry id planes: the numeric serial PK and
    // the in-memory pin's string id persisted as source_id.
    let where = 'WHERE id::text = $1 OR source_id = $1';
    if (options.organizationId) {
      params.push(options.organizationId);
      where += ` AND COALESCE(organization_id, 'default') = $${params.length}`;
    }
    const { rows } = await pool.query(
      `DELETE FROM virtual_sensors ${where} RETURNING id, organization_id`,
      params
    );
    return rows[0] || null;
  } catch (err) { logger.warn("[DB] deleteVirtualSensor failed", { error: err.message });
    return null;
  }
}

// ============================================================
// EXTERNAL READINGS
// ============================================================

async function saveExternalReading(reading) {
  let client;
  try {
    client = await pool.connect();
    const { rows } = await client.query(`
      INSERT INTO external_readings (source_type, source_id, virtual_sensor_id, timestamp, parameters, raw_response, data_quality, provenance)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `, [
      reading.sourceType,
      reading.sourceId ?? null,
      reading.virtualSensorId ?? null,
      reading.timestamp ? new Date(reading.timestamp) : new Date(),
      JSON.stringify(reading.parameters || {}),
      JSON.stringify(reading.rawResponse || {}),
      reading.dataQuality ?? 0.5,
      reading.provenance || 'external_observation',
    ]);
    return rows[0] || null;
  } catch (err) {
    logger.warn('[DB] saveExternalReading failed', { error: err.message });
    return null;
  } finally {
    if (client) client.release();
  }
}

async function getExternalReadings(options = {}) {
  try {
    const params = [];
    let where = 'WHERE 1=1';
    if (options.sourceType) {
      params.push(options.sourceType);
      where += ` AND source_type = $${params.length}`;
    }
    if (options.virtualSensorId) {
      params.push(options.virtualSensorId);
      where += ` AND virtual_sensor_id = $${params.length}`;
    }
    const limit = options.limit || 100;
    params.push(limit);
    const { rows } = await pool.query(`
      SELECT * FROM external_readings ${where}
      ORDER BY timestamp DESC LIMIT $${params.length}
    `, params);
    return rows;
  } catch (err) { logger.warn("[DB] getExternalReadings failed", { error: err.message });
    return [];
  }
}

// ============================================================
// FEATURE VECTORS (v4.0 AI engine)
// ============================================================

async function saveFeatureVector(row) {
  let client;
  try {
    client = await pool.connect();
    const { rows } = await client.query(`
      INSERT INTO feature_vectors (feature_group, latitude, longitude, ts, source_id, snapshot, features, target, quality, provenance)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING id
    `, [
      row.feature_group,
      row.latitude,
      row.longitude,
      new Date(row.ts),
      row.source_id,
      row.snapshot || 'local',
      JSON.stringify(row.features || {}),
      row.target ? JSON.stringify(row.target) : null,
      row.quality ?? 0.5,
      row.provenance || [],
    ]);
    return rows[0] || null;
  } catch (err) {
    logger.warn('[DB] saveFeatureVector failed', { error: err.message });
    return null;
  } finally {
    if (client) client.release();
  }
}

async function getFeatureVectors(options = {}) {
  const conditions = ['1=1'];
  const params = [];
  const { featureGroup, from, to, limit = 5000 } = options;
  if (featureGroup) { params.push(featureGroup); conditions.push(`feature_group = $${params.length}`); }
  if (from) { params.push(new Date(from)); conditions.push(`ts >= $${params.length}`); }
  if (to) { params.push(new Date(to)); conditions.push(`ts <= $${params.length}`); }
  params.push(limit);
  try {
    const { rows } = await pool.query(`
      SELECT * FROM feature_vectors WHERE ${conditions.join(' AND ')}
      ORDER BY ts ASC LIMIT $${params.length}
    `, params);
    return rows;
  } catch (err) { logger.warn("[DB] getFeatureVectors failed", { error: err.message });
    return [];
  }
}

// ============================================================
// SENSOR CONFIDENCE SCORES
// ============================================================

async function upsertSensorConfidence(score) {
  let client;
  try {
    client = await pool.connect();
    const { rows } = await client.query(`
      INSERT INTO sensor_confidence_scores (sensor_id, source_type, overall_score, freshness_score, spatial_consistency, calibration_status)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (sensor_id) DO UPDATE SET
        source_type = EXCLUDED.source_type,
        overall_score = EXCLUDED.overall_score,
        freshness_score = EXCLUDED.freshness_score,
        spatial_consistency = EXCLUDED.spatial_consistency,
        calibration_status = EXCLUDED.calibration_status,
        last_evaluated_at = NOW()
      RETURNING *
    `, [
      score.sensorId,
      score.sourceType,
      score.overallScore ?? 0.5,
      // Unknown sub-scores must be stored as NULL (the column allows it) —
      // never fabricated as a fictitious 0.5 confidence.
      score.freshnessScore ?? null,
      score.spatialConsistency ?? null,
      score.calibrationStatus ?? 'unknown',
    ]);
    return rows[0] || null;
  } catch (err) {
    logger.warn('[DB] upsertSensorConfidence failed', { error: err.message });
    return null;
  } finally {
    if (client) client.release();
  }
}

async function getSensorConfidence(sensorId) {
  try {
    const { rows } = await pool.query(`
      SELECT * FROM sensor_confidence_scores WHERE sensor_id = $1
    `, [sensorId]);
    return rows[0] || null;
  } catch (err) { logger.warn("[DB] getSensorConfidence failed", { error: err.message });
    return null;
  }
}

async function listConfidenceScores(limit = 50) {
  try {
    const { rows } = await pool.query(`
      SELECT * FROM sensor_confidence_scores ORDER BY overall_score DESC LIMIT $1
    `, [limit]);
    return rows;
  } catch (err) { logger.warn("[DB] listConfidenceScores failed", { error: err.message });
    return [];
  }
}

// ============================================================
// WIND TRAJECTORIES
// ============================================================

async function saveWindTrajectory(traj) {
  let client;
  try {
    client = await pool.connect();
    const { rows } = await client.query(`
      INSERT INTO wind_trajectories (latitude, longitude, altitude, wind_speed, wind_direction, forecast_horizon, forecasted_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *
    `, [
      traj.latitude ?? null,
      traj.longitude ?? null,
      traj.altitude ?? null,
      traj.windSpeed ?? null,
      traj.windDirection ?? null,
      traj.forecastHorizon ?? null,
      traj.forecastedAt ? new Date(traj.forecastedAt) : new Date(),
    ]);
    return rows[0] || null;
  } catch (err) {
    logger.warn('[DB] saveWindTrajectory failed', { error: err.message });
    return null;
  } finally {
    if (client) client.release();
  }
}

async function getWindTrajectories(limit = 50) {
  try {
    const { rows } = await pool.query(`
      SELECT * FROM wind_trajectories ORDER BY forecasted_at DESC LIMIT $1
    `, [limit]);
    return rows;
  } catch (err) { logger.warn("[DB] getWindTrajectories failed", { error: err.message });
    return [];
  }
}

// ============================================================
// PLUME EVENTS
// ============================================================

async function savePlumeEvent(event) {
  let client;
  try {
    client = await pool.connect();
    const { rows } = await client.query(`
      INSERT INTO plume_events (source_lat, source_lon, pollutant, concentration, trajectory_path, affected_regions)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `, [
      event.sourceLat ?? null,
      event.sourceLon ?? null,
      event.pollutant ?? null,
      event.concentration ?? null,
      JSON.stringify(event.trajectoryPath || []),
      JSON.stringify(event.affectedRegions || []),
    ]);
    return rows[0] || null;
  } catch (err) {
    logger.warn('[DB] savePlumeEvent failed', { error: err.message });
    return null;
  } finally {
    if (client) client.release();
  }
}

async function getPlumeEvents(limit = 50) {
  try {
    const { rows } = await pool.query(`
      SELECT * FROM plume_events ORDER BY detected_at DESC LIMIT $1
    `, [limit]);
    return rows;
  } catch (err) { logger.warn("[DB] getPlumeEvents failed", { error: err.message });
    return [];
  }
}

// ============================================================
// GLOBAL API KEYS
// ============================================================

async function saveGlobalApiKey(keyRecord) {
  let client;
  try {
    client = await pool.connect();
    const { rows } = await client.query(`
      INSERT INTO global_api_keys (name, email, key_hash, tier, quota_per_day)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `, [keyRecord.name, keyRecord.email ?? null, keyRecord.keyHash, keyRecord.tier || 'free', keyRecord.quotaPerDay ?? 1000]);
    return rows[0] || null;
  } catch (err) {
    logger.warn('[DB] saveGlobalApiKey failed', { error: err.message });
    return null;
  } finally {
    if (client) client.release();
  }
}

async function getGlobalApiKeyByHash(keyHash) {
  try {
    const { rows } = await pool.query(`
      SELECT * FROM global_api_keys WHERE key_hash = $1
    `, [keyHash]);
    return rows[0] || null;
  } catch (err) { logger.warn("[DB] getGlobalApiKeyByHash failed", { error: err.message });
    return null;
  }
}

async function listGlobalApiKeys() {
  try {
    const { rows } = await pool.query(`
      SELECT id, name, email, tier, enabled, daily_requests, quota_per_day, created_at, last_used_at
      FROM global_api_keys ORDER BY created_at DESC
    `);
    return rows;
  } catch (err) { logger.warn("[DB] listGlobalApiKeys failed", { error: err.message });
    return [];
  }
}

async function revokeGlobalApiKey(keyHash) {
  let client;
  try {
    client = await pool.connect();
    await client.query(`
      UPDATE global_api_keys SET enabled = FALSE WHERE key_hash = $1
    `, [keyHash]);
    return true;
  } catch (err) {
    logger.warn('[DB] revokeGlobalApiKey failed', { error: err.message });
    return false;
  } finally {
    if (client) client.release();
  }
}

async function incrementApiKeyUsage(keyHash) {
  let client;
  try {
    client = await pool.connect();
    await client.query(`
      UPDATE global_api_keys SET daily_requests = daily_requests + 1, last_used_at = NOW() WHERE key_hash = $1
    `, [keyHash]);
  } catch (err) {
    logger.warn('[DB] incrementApiKeyUsage failed', { error: err.message });
  } finally {
    if (client) client.release();
  }
}

module.exports = {
  logAuditEvent, getAuditLogs,
  upsertGlobalDataSource, getGlobalDataSources, setSourceLastFetch,
  createVirtualSensor, getVirtualSensors, deleteVirtualSensor,
  saveExternalReading, getExternalReadings,
  saveFeatureVector, getFeatureVectors,
  upsertSensorConfidence, getSensorConfidence, listConfidenceScores,
  saveWindTrajectory, getWindTrajectories,
  savePlumeEvent, getPlumeEvents,
  saveGlobalApiKey, getGlobalApiKeyByHash, listGlobalApiKeys, revokeGlobalApiKey, incrementApiKeyUsage,
};
