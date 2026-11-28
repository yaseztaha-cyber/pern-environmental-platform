/**
 * OpenAQ Routes — OpenAQ-compatible proxy backed by Open-Meteo Air Quality API
 */

const express = require('express');
const router = express.Router();
const logger = require('../utils/logger');
const rateLimiter = require('../middleware/rate-limiter');
const { sendError } = require('../middleware/error-handler');

router.use(rateLimiter(60000, 30));

const CITY_COORDS = {
  Cairo: { lat: 30.04, lng: 31.24 }, Alexandria: { lat: 31.20, lng: 29.92 },
  Giza: { lat: 30.01, lng: 31.21 }, London: { lat: 51.51, lng: -0.13 },
  Paris: { lat: 48.86, lng: 2.35 }, Berlin: { lat: 52.52, lng: 13.41 },
  'New York': { lat: 40.71, lng: -74.01 }, Beijing: { lat: 39.90, lng: 116.41 },
  Delhi: { lat: 28.70, lng: 77.10 }, Tokyo: { lat: 35.68, lng: 139.69 },
};

router.get('/', async (req, res) => {
  const { city } = req.query;
  if (!city) return sendError(res, Object.assign(new Error('city is required'), { code: 'VALIDATION_ERROR' }), 400);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const coords = CITY_COORDS[city] || { lat: 30.04, lng: 31.24 };
    const params = new URLSearchParams({
      latitude: String(coords.lat),
      longitude: String(coords.lng),
      current: 'pm2_5,pm10,nitrogen_dioxide,ozone',
      timezone: 'auto',
    });
    const response = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`Open-Meteo ${response.status}`);
    const data = await response.json();
    if (!data.current) {
      // F-16: upstream answered but has no usable payload — a 503, not a
      // 200 full of nulls that reads as a valid observation.
      return sendError(res, Object.assign(new Error('Upstream air-quality service returned no current data'), { code: 'UPSTREAM_NO_DATA' }), 503);
    }
    const { current } = data;
    res.json({
      location: city,
      pm25: current.pm2_5 ?? null,
      pm10: current.pm10 ?? null,
      no2: current.nitrogen_dioxide ?? null,
      o3: current.ozone ?? null,
      timestamp: current.time || null,
    });
  } catch (err) {
    // F-16: outage must not be masked as a 200 with null values.
    logger.warn('[Open-Meteo] Proxy failed', { city, error: err.message });
    sendError(res, Object.assign(new Error(`Upstream air-quality service unavailable: ${err.message}`), { code: 'UPSTREAM_UNAVAILABLE' }), 503);
  } finally {
    clearTimeout(timer);
  }
});

module.exports = router;
