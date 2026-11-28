/**
 * PERN v3 — Unified Normalization Layer
 * Converts any external source payload into the standard schema consumed
 * by the Data Lake pipeline (external_readings table / ingestion engine).
 *
 * Standard schema:
 * {
 *   source_type: 'waqi' | 'openaq' | 'sensor_community' | 'nasa_firms' | 'sentinel_5p',
 *   source_id: string,
 *   latitude: number, longitude: number,
 *   timestamp: ISO string,
 *   parameters: { pm25: { value, unit, quality? }, ... },
 *   raw_response: object,
 *   source_quality: number (0-1),
 * }
 */
const { toCanonical, ASSUMED_SOURCE_UNITS } = require('../lib/units');

/**
 * Historical label-only unit map. Superseded by lib/units.js; kept exported
 * as ASSUMED_SOURCE_UNITS under its old name for backward compatibility.
 */
const UNITS = ASSUMED_SOURCE_UNITS;

const SKIP_KEYS = new Set([
  'latitude', 'longitude', 'timestamp', 'source_id', 'source_type',
  'simulated', 'name', 'provenance', 'raw_response',
]);

function numeric(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = parseFloat(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/**
 * Normalize a parameters object against the canonical unit contract.
 * Accepts bare numbers or `{ value, unit?, quality? }` objects (adapters use
 * the object form to declare provider units). Values are converted to
 * canonical units when a validated conversion exists; otherwise the declared
 * unit travels with the value untouched.
 */
function normalize(params) {
  const out = {};
  for (const [key, raw] of Object.entries(params || {})) {
    if (SKIP_KEYS.has(key)) continue;
    let value = raw;
    let declaredUnit = null;
    let quality;
    if (raw !== null && typeof raw === 'object') {
      value = raw.value;
      declaredUnit = raw.unit ?? null;
      quality = raw.quality;
    }
    const n = numeric(value);
    if (n === null) continue;
    const c = toCanonical(key, n, declaredUnit);
    const entry = { value: Math.round(c.value * 100) / 100, unit: c.unit };
    if (c.unit_source === 'assumed') entry.unit_source = 'assumed';
    if (c.source_unit && c.source_unit !== c.unit) entry.source_unit = c.source_unit;
    if (quality !== undefined && quality !== null) entry.quality = quality;
    out[key] = entry;
  }
  return out;
}

function normalizeReading(input) {
  const {
    source_type, source_id, latitude, longitude, timestamp,
    parameters = {}, raw_response = {}, source_quality = 0.5,
  } = input;
  return {
    source_type: source_type || 'unknown',
    source_id: source_id || `${source_type || 'unknown'}_${Date.now()}`,
    latitude: latitude ?? null,
    longitude: longitude ?? null,
    timestamp: timestamp ? new Date(timestamp).toISOString() : new Date().toISOString(),
    parameters: normalize(parameters),
    raw_response: raw_response || {},
    source_quality: Math.max(0, Math.min(1, source_quality || 0.5)),
    provenance: 'external_observation',
  };
}

/**
 * Persist-ready payload for the external_readings table.
 */
function toDBRow(reading, virtualSensorId) {
  return {
    sourceType: reading.source_type,
    sourceId: reading.source_id,
    virtualSensorId: virtualSensorId ?? null,
    timestamp: reading.timestamp,
    parameters: reading.parameters,
    rawResponse: reading.raw_response,
    dataQuality: reading.source_quality,
    provenance: reading.provenance || 'external_observation',
  };
}

module.exports = { normalize, normalizeReading, toDBRow, UNITS };
