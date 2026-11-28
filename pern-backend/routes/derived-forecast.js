const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../auth');
const { sendError } = require('../middleware/error-handler');
const derivedForecast = require('../services/derived-virtual-forecast');

// GET /api/derived-forecast/sensors - list eligible virtual sensors
router.get('/sensors', authenticateToken, (req, res) => {
  const sensors = derivedForecast.getEligibleVirtualSensors().map(s => ({
    id: s.id,
    name: s.name,
    unit: s.unit,
    inputs: s.inputs,
    category: s.category,
    limitations: s.limitations,
    outputRange: s.outputRange,
  }));
  res.json({ sensors });
});

// GET /api/derived-forecast/sensors/:id - get virtual sensor details
router.get('/sensors/:id', authenticateToken, (req, res) => {
  const sensor = derivedForecast.getVirtualSensor(req.params.id);
  if (!sensor) {
    return sendError(res, Object.assign(new Error('Unknown virtual sensor'), { code: 'NOT_FOUND' }), 404);
  }
  const depResolution = derivedForecast.resolveDependencies(req.params.id);
  res.json({
    id: sensor.id,
    name: sensor.name,
    unit: sensor.unit,
    inputs: sensor.inputs,
    category: sensor.category,
    limitations: sensor.limitations,
    outputRange: sensor.outputRange,
    dependencies: depResolution.dependencies || depResolution,
  });
});

// POST /api/derived-forecast/generate - generate derived forecast
router.post('/generate', authenticateToken, async (req, res) => {
  const { sensorId, horizon, forecastOrigin, inputForecasts } = req.body || {};
  if (!sensorId) {
    return sendError(res, Object.assign(new Error('sensorId is required'), { code: 'VALIDATION_ERROR' }), 400);
  }
  
  const result = await derivedForecast.generateDerivedForecast(sensorId, {
    horizon: horizon || 1,
    forecastOrigin: forecastOrigin || new Date().toISOString(),
    inputForecasts: inputForecasts || null,
  });
  
  if (!result.eligible) {
    return res.status(422).json(result);
  }
  
  res.json(result);
});

// POST /api/derived-forecast/evaluate - evaluate formula on inputs
router.post('/evaluate', authenticateToken, (req, res) => {
  const { sensorId, inputs } = req.body || {};
  if (!sensorId || !inputs) {
    return sendError(res, Object.assign(new Error('sensorId and inputs are required'), { code: 'VALIDATION_ERROR' }), 400);
  }
  
  const result = derivedForecast.applyFormula(sensorId, inputs);
  if (result.error) {
    return res.status(422).json(result);
  }
  res.json(result);
});

module.exports = router;
