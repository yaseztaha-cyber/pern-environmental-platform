/**
 * PERN v3 — Public API Routes
 * /public/v1/* — rate-limited, API-key-gated, with provenance metadata.
 */
const express = require('express');
const router = express.Router();
const publicApi = require('../services/public-api');
const globalIngestion = require('../services/global-ingestion');
const complianceEngine = require('../services/compliance-engine');
const windEngine = require('../services/wind-engine');
const satelliteEngine = require('../services/satellite-engine');
const createRateLimiter = require('../middleware/rate-limiter');
const { sendError } = require('../middleware/error-handler');

const publicLimiter = createRateLimiter(60000, 60);

async function requireApiKey(req, res, next) {
  const rawKey = req.headers['x-api-key'] || req.query.api_key;
  const auth = await publicApi.authenticate(rawKey);
  if (!auth) return sendError(res, Object.assign(new Error('Invalid or missing API key'), { code: 'UNAUTHORIZED', details: { hint: 'Register at POST /public/v1/register' } }), 401);
  if (auth.error === 'quota_exceeded') return sendError(res, Object.assign(new Error('Daily quota exceeded for this API key'), { code: 'RATE_LIMITED' }), 429);
  req.apiKeyTier = auth.tier;
  req.apiKeyName = auth.name;
  next();
}

router.get('/health', publicLimiter, (req, res) => {
  res.json({ status: 'ok', service: 'pern-public-api', version: 'v1', time: new Date().toISOString() });
});

router.post('/register', publicLimiter, async (req, res) => {
  const { name, email, tier } = req.body || {};
  if (!name) return sendError(res, Object.assign(new Error('name is required'), { code: "VALIDATION_ERROR" }), 400);
  const result = await publicApi.register({ name, email, tier });
  res.status(201).json(result);
});

router.get('/air-quality', publicLimiter, requireApiKey, async (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return sendError(res, Object.assign(new Error('lat and lng query params required'), { code: "VALIDATION_ERROR" }), 400);
  const result = await globalIngestion.runGlobalScan(lat, lng);
  const reading = result.readings?.[0] || null;
  const sources = (result.readings || []).map(r => r.source_type);
  // No hardcoded source confidence — without an actual trust evaluation we
  // emit null, never a constant that pretends accuracy was measured.
  res.json(publicApi.withProvenance({
    coordinates: { latitude: lat, longitude: lng },
    reading,
    generated_at: new Date().toISOString(),
  }, sources, null));
});

router.get('/air-quality/history', publicLimiter, requireApiKey, (req, res) => {
  const source = req.query.source;
  const readings = globalIngestion.getStoredReadings(source, parseInt(req.query.limit) || 50);
  res.json(publicApi.withProvenance({ readings, count: readings.length }, [source || 'waqi', 'openaq'], null));
});

router.get('/sensors', publicLimiter, requireApiKey, (req, res) => {
  const sensors = satelliteEngine.listVirtualSensors(req.query.region, req.query.type);
  res.json(publicApi.withProvenance({ sensors, count: sensors.length }, ['sentinel_5p'], null));
});

router.get('/satellite', publicLimiter, requireApiKey, async (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return sendError(res, Object.assign(new Error('lat and lng query params required'), { code: "VALIDATION_ERROR" }), 400);
  const data = await satelliteEngine.fetchSentinelData(lat, lng);
  res.json(publicApi.withProvenance({ coordinates: { lat, lng }, data }, ['sentinel_5p'], null));
});

router.get('/regions/:country/standards', publicLimiter, requireApiKey, (req, res) => {
  const framework = complianceEngine.getFramework(req.params.country);
  if (!framework) return sendError(res, Object.assign(new Error('No framework for country'), { code: "NOT_FOUND" }), 404);
  res.json(publicApi.withProvenance({ country_code: req.params.country.toUpperCase(), ...framework }, ['waqi', 'openaq'], null));
});

router.get('/fires/active', publicLimiter, requireApiKey, (req, res) => {
  const events = globalIngestion.getStoredReadings('nasa_firms', parseInt(req.query.limit) || 20);
  res.json(publicApi.withProvenance({ fires: events, count: events.length }, ['nasa_firms'], null));
});

router.get('/plume-events', publicLimiter, requireApiKey, (req, res) => {
  res.json(publicApi.withProvenance({ events: windEngine.getPlumeEvents() }, ['sentinel_5p', 'nasa_firms'], null));
});

module.exports = router;
