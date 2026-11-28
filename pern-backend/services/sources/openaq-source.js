/**
 * OpenAQ Source Adapter (v3)
 * Government-aggregated air quality measurements.
 * Real HTTP fetch with optional OPENAQ_API_KEY, simulated fallback otherwise.
 * https://docs.openaq.org/
 */
const logger = require('../../utils/logger');

const API_KEY = process.env.OPENAQ_API_KEY || '';

function _simulate(lat, lng) {
  const urbanFactor = Math.min(1, Math.max(0.1,
    (Math.abs(lat - 30) < 5 && Math.abs(lng - 31) < 3) ? 0.9 : 0.5
  ));
  return {
    simulated: true,
    pm25: 15 + urbanFactor * 40,
    pm10: 25 + urbanFactor * 60,
    no2: 10 + urbanFactor * 30,
    o3: 30 + (1 - urbanFactor) * 40,
    so2: 2 + urbanFactor * 10,
    co: 200 + urbanFactor * 300,
  };
}

function _normalize(raw) {
  return {
    simulated: raw.simulated === true,
    pm25: raw.pm25 ?? null,
    pm10: raw.pm10 ?? null,
    no2: raw.no2 ?? null,
    o3: raw.o3 ?? null,
    so2: raw.so2 ?? null,
    co: raw.co ?? null,
  };
}

const PARAM_MAP = {
  pm25: 'pm25', pm10: 'pm10', no2: 'no2', o3: 'o3', so2: 'so2', co: 'co',
};

function _measurement(value, units) {
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return null;
  // OpenAQ returns per-measurement units (µg/m³, ppb, ppm, …). When present
  // they are declared so the normalizer can convert to canonical units; when
  // absent the unit stays undeclared rather than guessed.
  return { value: n, unit: units || null };
}

async function fetchLatest(params = ['pm25', 'pm10', 'no2', 'o3'], country) {
  if (!API_KEY) {
    logger.debug('[OpenAQ] No API key, using simulated data');
    // B6: simulate NEUTRAL values (no location given → no urban bias).
    // Previously this fabricated Cairo-biased values regardless of `country`.
    return _normalize(_simulate(NaN, NaN));
  }
  try {
    const qs = new URLSearchParams({ limit: 100, sort: 'desc', parameter: params.join(',') });
    if (country) qs.set('country', country);
    const res = await fetch(`https://api.openaq.org/v3/latest?${qs}`, {
      headers: { 'X-API-Key': API_KEY },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`OpenAQ HTTP ${res.status}`);
    const body = await res.json();
    const results = body.results || [];
    if (results.length === 0) throw new Error('OpenAQ no results');
    // Results are individual measurements sorted newest-first. Select by the
    // parameter each measurement actually carries — never by array position.
    const out = {};
    for (const r of results) {
      const name = r?.parameter?.name || r?.parameter || r?.name;
      const key = PARAM_MAP[name];
      if (!key || out[key] !== undefined) continue;
      const m = _measurement(r.value, r?.parameter?.units || r?.units);
      if (m) out[key] = m;
    }
    if (Object.keys(out).length === 0) throw new Error('OpenAQ no matching measurements');
    return out;
  } catch (err) {
    logger.warn('[OpenAQ] fetch failed, falling back to simulation', { error: err.message });
    return _normalize(_simulate(NaN, NaN));
  }
}

async function fetchByLocation(lat, lng, radiusKm = 50) {
  if (!API_KEY) {
    logger.debug('[OpenAQ] No API key, using simulated data');
    return { latitude: lat, longitude: lng, ..._normalize(_simulate(lat, lng)) };
  }
  try {
    const qs = new URLSearchParams({ limit: 5, sort: 'desc', radius: String(radiusKm * 1000) });
    const res = await fetch(`https://api.openaq.org/v3/locations?${qs}&coordinates=${lat},${lng}`, {
      headers: { 'X-API-Key': API_KEY },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`OpenAQ HTTP ${res.status}`);
    const body = await res.json();
    const loc = (body.results || [])[0];
    if (!loc) return { latitude: lat, longitude: lng, ..._normalize(_simulate(lat, lng)) };
    const out = { latitude: lat, longitude: lng, name: loc.name };
    for (const p of loc.parameters || []) {
      const name = p?.parameter?.name || p?.parameter || p?.name;
      const key = PARAM_MAP[name];
      if (!key || out[key] !== undefined) continue;
      const m = _measurement(p.lastValue, p?.units || p?.parameter?.units);
      if (m) out[key] = m;
    }
    return out;
  } catch (err) {
    logger.warn('[OpenAQ] fetchByLocation failed, falling back to simulation', { error: err.message });
    return { latitude: lat, longitude: lng, ..._normalize(_simulate(lat, lng)) };
  }
}

module.exports = {
  id: 'openaq',
  baseTrust: 0.80,
  frequencyMinutes: 30,
  isConfigured: () => Boolean(API_KEY),
  fetchLatest,
  fetchByLocation,
};
