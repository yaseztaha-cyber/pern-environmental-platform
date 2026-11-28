/**
 * PERN — Canonical measurement & unit contract (F-07 / B1).
 *
 * CANONICAL STORAGE/API UNITS. Every persisted or transmitted value is in
 * these units unless its entry explicitly carries a different `unit` together
 * with `unit_source` (declared | assumed | unknown). Values are NEVER
 * silently relabeled: when a conversion is not validated, the original unit
 * travels with the value.
 *
 *   pm1, pm25, pm10      ug/m3          (particulate matter)
 *   co, no, no2, so2, o3 ppb            (gases, molar conversion at 25 °C)
 *   ch4, hcho, voc       ppb
 *   nh3                  ppm            (EXCEPTION: MQ135 firmware is the only
 *                                        source; its thresholds are in ppm)
 *   co2, tds             ppm
 *   temperature, wT      C
 *   humidity, sm         %
 *   wind_speed, wind     m/s            (kilometres-per-hour is presentation-only)
 *   pressure             hPa
 *   precipitation        mm
 *   ph                   ''             (unitless)
 *   dO                   mg/L
 *   tb                   NTU
 *   light                lux
 *   mq                   ''             (dimensionless MQ135 relative index;
 *                                        NOT a concentration — see B2)
 *   aqi, iaqi            '' / 'iaqi'    (index, never a concentration)
 *   frp                  MW
 *   brightness           K
 *   rssi                 dBm
 */

const CANONICAL_UNITS = {
  pm1: 'ug/m3', pm25: 'ug/m3', pm10: 'ug/m3',
  co: 'ppb', no: 'ppb', no2: 'ppb', so2: 'ppb', o3: 'ppb',
  ch4: 'ppb', hcho: 'ppb', voc: 'ppb',
  nh3: 'ppm',
  co2: 'ppm', tds: 'ppm',
  temperature: 'C', tmp: 'C', wT: 'C', wt: 'C',
  humidity: '%', hum: '%', sm: '%',
  wind_speed: 'm/s', wind: 'm/s',
  pressure: 'hPa', precipitation: 'mm',
  ph: '', dO: 'mg/L', do: 'mg/L', tb: 'NTU', light: 'lux', mq: '',
  aqi: '', iaqi: 'iaqi', aerosol_index: '', confidence: '',
  frp: 'MW', brightness: 'K', rssi: 'dBm', noise: 'dB',
};

/**
 * Best-effort unit assumptions for legacy bare-number payloads (no declared
 * unit). These document the historical claim attached to each key; entries
 * surface as `unit_source: 'assumed'` so consumers can tell them apart from
 * provider-declared units.
 */
const ASSUMED_SOURCE_UNITS = {
  pm1: 'ug/m3', pm25: 'ug/m3', pm10: 'ug/m3',
  co: 'ppb', no: 'ppb', no2: 'ppb', so2: 'ppb', o3: 'ppb',
  ch4: 'ppb', hcho: 'ppb', voc: 'ppb', nh3: 'ppm',
  co2: 'ppm', tds: 'ppm',
  temperature: 'C', tmp: 'C', wT: 'C', wt: 'C',
  humidity: '%', hum: '%', sm: '%',
  wind: 'm/s', wind_speed: 'm/s',
  pressure: 'hPa', precipitation: 'mm',
  ph: '', dO: 'mg/L', tb: 'NTU', light: 'lux', mq: '',
  aqi: '', aerosol_index: '', confidence: '',
  frp: 'MW', brightness: 'K',
};

/** Alias → canonical key, used for unit resolution only (keys are never renamed). */
const PARAM_ALIASES = {
  tmp: 'temperature',
  temp: 'temperature',
  hum: 'humidity',
  wt: 'wT',
  do: 'dO',
  p2: 'pm25',
  p1: 'pm10',
  pm2_5: 'pm25',
};

/** Molar masses (g/mol). */
const MOLAR_MASSES = {
  co: 28.01,
  no: 30.01,
  no2: 46.0055,
  so2: 64.066,
  o3: 47.998,
  nh3: 17.031,
  ch4: 16.043,
  hcho: 30.026,
};

/** Molar volume of an ideal gas at 25 °C, 1013.25 hPa (L/mol). */
const MOLAR_VOLUME_L = 24.45;

const UNIT_ALIASES = new Map(Object.entries({
  'ug/m3': 'ug/m3', 'µg/m3': 'ug/m3', 'μg/m3': 'ug/m3', 'ug/m³': 'ug/m3', 'µg/m³': 'ug/m3', 'μg/m³': 'ug/m3',
  'microgram/m3': 'ug/m3', 'micrograms/m3': 'ug/m3',
  'mg/m3': 'mg/m3',
  ppb: 'ppb',
  ppm: 'ppm',
  'm/s': 'm/s', mps: 'm/s', 'ms-1': 'm/s',
  'km/h': 'km/h', kmh: 'km/h', kph: 'km/h',
  c: 'C', '°c': 'C', degc: 'C', celsius: 'C',
  '%': '%',
  hpa: 'hPa', mbar: 'hPa',
  mm: 'mm',
  'mg/l': 'mg/L',
  ntu: 'NTU',
  lux: 'lux', lx: 'lux',
  db: 'dB', 'db(a)': 'dB', dbm: 'dBm',
  k: 'K',
  mw: 'MW',
  iaqi: 'iaqi',
  ratio: '',
  unitless: '', index: '', idx: '', numeric: '',
}));

/**
 * Normalize a unit spelling to its canonical token.
 * Returns null when no unit is declared (null/undefined/empty string),
 * otherwise the canonical token or, for unrecognized spellings, the original
 * trimmed string (kept verbatim so it can never be mistaken for a known unit).
 */
function normalizeUnit(unit) {
  if (unit === null || unit === undefined) return null;
  const raw = String(unit).trim();
  if (raw === '') return null;
  const token = UNIT_ALIASES.get(raw.toLowerCase().replace(/μ/g, 'µ'));
  return token === undefined ? raw : token;
}

function resolveParam(param) {
  return PARAM_ALIASES[param] || param;
}

/** Canonical unit for a parameter key, or null when the parameter is unknown. */
function unitFor(param) {
  const key = resolveParam(param);
  return Object.prototype.hasOwnProperty.call(CANONICAL_UNITS, key)
    ? CANONICAL_UNITS[key]
    : null;
}

function _ugm3ToPpb(value, param) {
  const mass = MOLAR_MASSES[resolveParam(param)];
  return mass === undefined ? null : (value * MOLAR_VOLUME_L) / mass;
}

function _ppbToUgm3(value, param) {
  const mass = MOLAR_MASSES[resolveParam(param)];
  return mass === undefined ? null : (value * mass) / MOLAR_VOLUME_L;
}

/**
 * Convert between units. Returns null when the pair is not a validated
 * conversion (callers must then keep the original value + unit).
 */
function convertValue(value, fromUnit, toUnit, param) {
  const from = normalizeUnit(fromUnit);
  const to = normalizeUnit(toUnit);
  if (from === null || to === null) return null;
  if (from === to) return value;

  if (from === 'ug/m3' && to === 'ppb') return _ugm3ToPpb(value, param);
  if (from === 'ppb' && to === 'ug/m3') return _ppbToUgm3(value, param);
  if (from === 'ppm' && to === 'ppb') return value * 1000;
  if (from === 'ppb' && to === 'ppm') return value / 1000;
  if (from === 'ppm' && to === 'ug/m3') {
    const ppb = value * 1000;
    return _ppbToUgm3(ppb, param);
  }
  if (from === 'ug/m3' && to === 'ppm') {
    const ppb = _ugm3ToPpb(value, param);
    return ppb === null ? null : ppb / 1000;
  }
  if (from === 'mg/m3' && to === 'ug/m3') return value * 1000;
  if (from === 'ug/m3' && to === 'mg/m3') return value / 1000;
  if (from === 'm/s' && to === 'km/h') return value * 3.6;
  if (from === 'km/h' && to === 'm/s') return value / 3.6;

  return null;
}

/**
 * Resolve one measurement against the canonical contract.
 *
 * @param {string} param          parameter key (aliases resolved for units)
 * @param {number} value          numeric value
 * @param {string|null} declaredUnit  provider-declared unit, if any
 * @returns {{ value: number, unit: string, unit_source: 'declared'|'assumed'|'unknown', source_unit: string|null }}
 */
function toCanonical(param, value, declaredUnit) {
  const key = resolveParam(param);
  const canonical = Object.prototype.hasOwnProperty.call(CANONICAL_UNITS, key)
    ? CANONICAL_UNITS[key]
    : null;

  let sourceUnit = declaredUnit === null || declaredUnit === undefined
    ? null
    : normalizeUnit(declaredUnit);
  let unitSource = 'declared';

  if (sourceUnit === null) {
    if (Object.prototype.hasOwnProperty.call(ASSUMED_SOURCE_UNITS, key)) {
      sourceUnit = ASSUMED_SOURCE_UNITS[key];
      unitSource = 'assumed';
    } else {
      unitSource = 'unknown';
    }
  }

  if (sourceUnit === null) {
    // Nothing vouches for the unit — label it exactly as that.
    return { value, unit: '', unit_source: 'unknown', source_unit: null };
  }

  if (canonical === null || canonical === sourceUnit) {
    return { value, unit: sourceUnit, unit_source: unitSource, source_unit: sourceUnit };
  }

  const converted = convertValue(value, sourceUnit, canonical, key);
  if (converted === null) {
    // No validated conversion — keep the value and its declared unit.
    return { value, unit: sourceUnit, unit_source: unitSource, source_unit: sourceUnit };
  }

  return { value: converted, unit: canonical, unit_source: unitSource, source_unit: sourceUnit };
}

module.exports = {
  CANONICAL_UNITS,
  ASSUMED_SOURCE_UNITS,
  PARAM_ALIASES,
  MOLAR_MASSES,
  MOLAR_VOLUME_L,
  normalizeUnit,
  resolveParam,
  unitFor,
  convertValue,
  toCanonical,
};
