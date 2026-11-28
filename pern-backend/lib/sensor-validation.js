/**
 * Sensor payload validation (B3).
 *
 * Applied at the single ingest choke point (server.js ingestReading) so HTTP,
 * MQTT, and WebSocket transports are all covered. Goals:
 *   1. Never store fabricated values: nulls (firmware sensor-error markers),
 *      booleans, NaN/Infinity, and empty strings are REJECTED with a reason
 *      instead of being coerced to 0 (the previous z.coerce.number() behavior
 *      turned { pm25: null } into pm25 = 0).
 *   2. Key hygiene: bounded key count, length, and charset.
 *   3. Physical-plausibility bounds only where physics is unambiguous
 *      (negative concentrations, pH outside 0-14, humidity above 100%).
 *      Unknown parameters are accepted if finite — we do not invent limits.
 *
 * Returns { accepted, rejected } where rejected maps key -> reason so the
 * caller can surface what was dropped (never silently).
 */

const MAX_SENSOR_KEYS = 32;
const MAX_KEY_LENGTH = 40;
const KEY_RE = /^[A-Za-z][A-Za-z0-9_]*$/;

// Parameters that can never be negative (concentrations, indices, counts).
const NON_NEGATIVE = new Set([
  'pm1', 'pm25', 'pm10', 'pm4', 'no', 'no2', 'nox', 'so2', 'o3', 'nh3',
  'co2', 'ch4', 'hcho', 'voc', 'tds', 'dO', 'do', 'tb', 'smoke', 'mq',
  'mq135', 'dust_raw', 'dust_volt', 'dust', 'frp', 'brightness',
  'aerosol_index', 'aqi', 'hum', 'wind', 'wind_speed', 'precipitation',
  'rain', 'light',
]);

// [min, max] where both edges are physically defensible.
const BOUNDED = {
  ph: [0, 14],
  hum: [0, 100],
  sm: [0, 100],
  tmp: [-90, 60],
  temperature: [-90, 60],
  wT: [-90, 60],
  pressure: [300, 1100],
  co2: [0, 100000],
  pm1: [0, 10000],
  pm25: [0, 10000],
  pm10: [0, 10000],
  wind: [0, 120],
  wind_speed: [0, 120],
};

function checkValue(key, raw) {
  let v = raw;
  if (typeof v === 'string') {
    const trimmed = v.trim();
    if (trimmed === '') return { ok: false, reason: 'empty string' };
    v = Number(trimmed);
  }
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    return { ok: false, reason: `not a finite number (${typeof raw === 'number' ? raw : typeof raw})` };
  }
  const lower = key.toLowerCase();
  if (BOUNDED[lower]) {
    const [min, max] = BOUNDED[lower];
    if (v < min || v > max) return { ok: false, reason: `out of physical range [${min}, ${max}]` };
    return { ok: true, value: v };
  }
  if (NON_NEGATIVE.has(lower)) {
    if (v < 0) return { ok: false, reason: 'negative value for non-negative parameter' };
    return { ok: true, value: v };
  }
  return { ok: true, value: v };
}

/**
 * @param {object} sensors raw sensors object from any transport
 * @returns {{accepted: object, rejected: object, reason?: string}}
 */
function sanitizeSensors(sensors) {
  if (!sensors || typeof sensors !== 'object' || Array.isArray(sensors)) {
    return { accepted: {}, rejected: {}, reason: 'sensors must be an object' };
  }
  const keys = Object.keys(sensors);
  if (keys.length === 0) {
    return { accepted: {}, rejected: {}, reason: 'sensors is empty' };
  }

  const accepted = {};
  const rejected = {};
  let checked = 0;
  for (const key of keys) {
    if (checked >= MAX_SENSOR_KEYS) {
      rejected[key] = `payload exceeds ${MAX_SENSOR_KEYS} keys`;
      continue;
    }
    checked++;
    if (key.length > MAX_KEY_LENGTH || !KEY_RE.test(key)) {
      rejected[key] = 'invalid sensor key';
      continue;
    }
    const result = checkValue(key, sensors[key]);
    if (result.ok) accepted[key] = result.value;
    else rejected[key] = result.reason;
  }

  const out = { accepted, rejected };
  if (Object.keys(accepted).length === 0) out.reason = 'no valid sensor values';
  return out;
}

module.exports = { sanitizeSensors, MAX_SENSOR_KEYS, MAX_KEY_LENGTH, NON_NEGATIVE, BOUNDED };
