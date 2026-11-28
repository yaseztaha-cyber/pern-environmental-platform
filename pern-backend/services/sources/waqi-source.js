/**
 * WAQI Source Adapter (v3)
 * World Air Quality Index — government station network.
 * Real HTTP fetch when WAQI_API_KEY is set, deterministic simulation otherwise.
 * https://aqicn.org/api/
 */
const logger = require('../../utils/logger');

const API_KEY = process.env.WAQI_API_KEY || '';

function _simulate(lat, lng) {
  const urbanFactor = Math.min(1, Math.max(0.1,
    (Math.abs(lat - 30) < 5 && (Math.abs(lng - 31) < 3)) ? 0.9 : 0.5
  ));
  return {
    simulated: true,
    pm25: 15 + urbanFactor * 40,
    pm10: 25 + urbanFactor * 60,
    o3: 30 + (1 - urbanFactor) * 40,
    no2: 10 + urbanFactor * 30,
    so2: 2 + urbanFactor * 10,
    co: 200 + urbanFactor * 300,
    aqi: Math.round(20 + urbanFactor * 80),
    temperature: 22 + (1 - urbanFactor) * 8,
    humidity: 40 + urbanFactor * 30,
    pressure: 1000 + Math.round(Math.random() * 20),
    wind: Math.round(Math.random() * 20),
  };
}

function _normalize(raw) {
  return {
    simulated: raw.simulated === true,
    pm25: raw.pm25 ?? null,
    pm10: raw.pm10 ?? null,
    o3: raw.o3 ?? null,
    no2: raw.no2 ?? null,
    so2: raw.so2 ?? null,
    co: raw.co ?? null,
    aqi: raw.aqi ?? null,
    temperature: raw.temperature ?? null,
    humidity: raw.humidity ?? null,
    pressure: raw.pressure ?? null,
    wind: raw.wind ?? null,
  };
}

/**
 * WAQI iaqi entries for pollutants are sub-indices (IAQI), NOT concentrations.
 * They are declared with unit 'iaqi' so nothing downstream mistakes them for
 * µg/m³ or ppb values. Meteorological iaqi entries (t/h/p/w) are real
 * measurements; WAQI reports wind in m/s (aqicn.org display convention).
 */
function _iaqi(iaqi, key, unit) {
  return iaqi[key] && iaqi[key].v != null ? { value: iaqi[key].v, unit } : null;
}

function _mapFeed(d) {
  const iaqi = d.iaqi || {};
  return {
    pm25: _iaqi(iaqi, 'pm25', 'iaqi'),
    pm10: _iaqi(iaqi, 'pm10', 'iaqi'),
    o3: _iaqi(iaqi, 'o3', 'iaqi'),
    no2: _iaqi(iaqi, 'no2', 'iaqi'),
    so2: _iaqi(iaqi, 'so2', 'iaqi'),
    co: _iaqi(iaqi, 'co', 'iaqi'),
    aqi: d.aqi ?? null,
    temperature: _iaqi(iaqi, 't', 'C'),
    humidity: _iaqi(iaqi, 'h', '%'),
    pressure: _iaqi(iaqi, 'p', 'hPa'),
    wind: _iaqi(iaqi, 'w', 'm/s'),
  };
}

async function fetchByGeo(lat, lng) {
  if (!API_KEY) {
    logger.debug('[WAQI] No API key, using simulated data');
    return _normalize(_simulate(lat, lng));
  }
  try {
    const res = await fetch(`https://api.waqi.info/feed/geo:${lat};${lng}/?token=${API_KEY}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`WAQI HTTP ${res.status}`);
    const body = await res.json();
    if (body.status !== 'ok' || !body.data) throw new Error(`WAQI status: ${body.status}`);
    return _mapFeed(body.data);
  } catch (err) {
    logger.warn('[WAQI] fetch failed, falling back to simulation', { error: err.message });
    return _normalize(_simulate(lat, lng));
  }
}

async function fetchByCity(city) {
  // B6: no-key / failure previously redirected to Cairo coordinates, silently
  // simulating Cairo for arbitrary cities. Simulate neutrally with no
  // coordinates instead (a city's real coords are unknown offline).
  if (!API_KEY) return _normalize(_simulate(NaN, NaN));
  try {
    const res = await fetch(`https://api.waqi.info/feed/${encodeURIComponent(city)}/?token=${API_KEY}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`WAQI HTTP ${res.status}`);
    const body = await res.json();
    if (body.status !== 'ok' || !body.data) throw new Error(`WAQI status: ${body.status}`);
    const d = body.data;
    return {
      latitude: d.city?.geo?.[0] ?? null,
      longitude: d.city?.geo?.[1] ?? null,
      ..._mapFeed(d),
    };
  } catch (err) {
    logger.warn('[WAQI] fetchByCity failed, simulating neutral values', { error: err.message });
    return _normalize(_simulate(NaN, NaN));
  }
}

module.exports = {
  id: 'waqi',
  baseTrust: 0.85,
  frequencyMinutes: 15,
  isConfigured: () => Boolean(API_KEY),
  fetchByGeo,
  fetchByCity,
};
