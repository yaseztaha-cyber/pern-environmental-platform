/**
 * Compliance Model
 * Compliance frameworks and assessments.
 */

const { pool } = require('./connection');
const logger = require('../utils/logger');

// ============================================================
// COMPLIANCE FRAMEWORKS
// ============================================================

async function upsertComplianceFramework(fw) {
  let client;
  try {
    client = await pool.connect();
    const { rows } = await client.query(`
      INSERT INTO compliance_frameworks (country, region, authority, framework_name, pollutant, standard_value, averaging_period, effective_date)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (country, pollutant, averaging_period) DO UPDATE SET
        region = EXCLUDED.region,
        authority = EXCLUDED.authority,
        framework_name = EXCLUDED.framework_name,
        standard_value = EXCLUDED.standard_value,
        effective_date = EXCLUDED.effective_date
      RETURNING *
    `, [
      fw.country,
      fw.region ?? null,
      fw.authority ?? null,
      fw.frameworkName ?? null,
      fw.pollutant,
      fw.standardValue ?? null,
      fw.averagingPeriod ?? null,
      fw.effectiveDate ?? null,
    ]);
    return rows[0] || null;
  } catch (err) {
    logger.warn('[DB] upsertComplianceFramework failed', { error: err.message });
    return null;
  } finally {
    if (client) client.release();
  }
}

async function getComplianceFrameworks(options = {}) {
  try {
    const params = [];
    let where = 'WHERE 1=1';
    if (options.country) {
      params.push(options.country);
      where += ` AND country = $${params.length}`;
    }
    if (options.pollutant) {
      params.push(options.pollutant);
      where += ` AND pollutant = $${params.length}`;
    }
    const { rows } = await pool.query(`
      SELECT * FROM compliance_frameworks ${where}
      ORDER BY country ASC, pollutant ASC
    `, params);
    return rows;
  } catch (err) { logger.warn("[DB] getComplianceFrameworks failed", { error: err.message });
    return [];
  }
}

module.exports = { upsertComplianceFramework, getComplianceFrameworks };
