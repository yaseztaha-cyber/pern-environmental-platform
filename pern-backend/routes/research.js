/**
 * Research Engine API Routes
 *
 * Provides REST endpoints for research experiments, data quality,
 * sensor calibration, model governance, and virtual sensor research.
 */

const express = require('express');
const router = express.Router();
const research = require('../services/research-engine');
const { query } = require('../models/connection');
const logger = require('../utils/logger');
const { authenticateToken } = require('../auth');
const { requireRole, requireOrgMembership } = require('../middleware/rbac');

// Auth middleware — verifies JWT signature, expiry, and claims.
// All research routes require authentication.
router.use(authenticateToken);

// Organization membership required for all research operations
router.use(requireOrgMembership());

// ============================================================
// RESEARCH EXPERIMENTS
// ============================================================

// Create experiment - researcher or higher
router.post('/experiments', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const result = await research.createExperiment(orgId, (req.user && req.user.id) || (req.user && req.user.sub) || 'system', req.body);
    res.status(201).json(result);
  } catch (err) {
    logger.error('[Research] Create experiment failed', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// List experiments - any authenticated user
router.get('/experiments', async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const experiments = await research.listExperiments(orgId, req.query);
    res.json(experiments);
  } catch (err) {
    logger.error('[Research] List experiments failed', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// Get experiment - any authenticated user
router.get('/experiments/:id', async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const exp = await research.getExperiment(orgId, req.params.id);
    if (!exp) return res.status(404).json({ error: 'Experiment not found' });
    res.json(exp);
  } catch (err) {
    logger.error('[Research] Get experiment failed', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// Check eligibility - researcher or higher
router.post('/experiments/eligibility', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const result = research.checkExperimentEligibility(orgId, req.body);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update experiment status - researcher or higher
router.put('/experiments/:id/status', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const result = await research.updateExperimentStatus(orgId, req.params.id, req.body.status, req.body.results);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// DATA QUALITY
// ============================================================

router.post('/data-quality/assess', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const { observations } = req.body;
    const result = research.assessDataQuality(observations);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/data-quality/sensor-health', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const { sensorId, observations, calibrationAgeDays } = req.body;
    const result = research.assessSensorHealth(sensorId, observations, calibrationAgeDays);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// CALIBRATION
// ============================================================

router.post('/calibration/fit-linear', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const { pairedData } = req.body;
    const result = research.fitLinearCalibration(pairedData);
    res.json(result || { error: 'Insufficient data (need >= 2 pairs)' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/calibration/compare', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const { pairedData } = req.body;
    const result = research.compareCalibrationModels(pairedData);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// VIRTUAL SENSOR RESEARCH
// ============================================================

router.post('/virtual-sensors/validate-eligibility', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const { target, inputs, labels } = req.body;
    const result = research.validateVirtualSensorEligibility(target, inputs, labels);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/virtual-sensors/types', async (req, res) => {
  res.json(research.VIRTUAL_SENSOR_TYPES);
});

// ============================================================
// CROSS-SENSOR INTELLIGENCE
// ============================================================

router.post('/cross-sensor/correlation', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const { sensorData } = req.body;
    const result = research.computeCrossSensorCorrelation(sensorData);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/cross-sensor/inconsistency', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const { sensorData } = req.body;
    const result = research.detectCrossSensorInconsistency(sensorData);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// RESEARCH PRIORITY
// ============================================================

router.post('/priority/rank', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const { experiments } = req.body;
    const result = research.prioritizeExperiments(experiments);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// MODEL GOVERNANCE
// ============================================================

// Register model - researcher or higher
router.post('/models/register', requireRole('researcher', 'supervisor', 'admin'), async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const result = await research.registerModel(orgId, req.body);
    res.status(201).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List models - any authenticated user
router.get('/models', async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const models = await research.listModels(orgId, req.query);
    res.json(models);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Promote model - supervisor or admin only (governance operation)
router.post('/models/:id/promote', requireRole('supervisor', 'admin'), async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const result = await research.promoteModel(orgId, req.params.id, (req.user && req.user.id) || (req.user && req.user.sub) || 'system', req.body.evidence || {});
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// EXPERIMENT EXECUTION
// ============================================================

// Execute experiment - researcher or higher
router.post('/experiments/:id/execute', requireRole('researcher', 'supervisor', 'admin'), (req, res) => {
  const orgId = req.orgId || 'default';
  research.executeExperiment(orgId, req.params.id)
    .then(r => res.json(r))
    .catch(err => res.status(500).json({ error: err.message }));
});

router.get('/experiments/:id/results', (req, res) => {
  const orgId = req.orgId || 'default';
  research.getExperimentResults(orgId, req.params.id)
    .then(r => r ? res.json(r) : res.status(404).json({ error: 'Not found' }))
    .catch(err => res.status(500).json({ error: err.message }));
});

// Reproduce experiment - researcher or higher
router.post('/experiments/:id/reproduce', requireRole('researcher', 'supervisor', 'admin'), (req, res) => {
  const orgId = req.orgId || 'default';
  research.reproduceExperiment(orgId, req.params.id)
    .then(r => res.json(r))
    .catch(err => res.status(500).json({ error: err.message }));
});

// ============================================================
// DATASETS
// ============================================================

router.post('/datasets/register', requireRole('researcher', 'supervisor', 'admin'), (req, res) => {
  const orgId = req.orgId || 'default';
  research.registerDataset(orgId, req.body.userId || (req.user && req.user.id) || (req.user && req.user.sub) || 'system', req.body)
    .then(r => res.status(201).json(r))
    .catch(err => res.status(500).json({ error: err.message }));
});

router.get('/datasets', (req, res) => {
  const orgId = req.orgId || 'default';
  research.listDatasets(orgId)
    .then(r => res.json(r))
    .catch(err => res.status(500).json({ error: err.message }));
});

// ============================================================
// BENCHMARKS
// ============================================================

// List persisted benchmark runs (history survives page refresh).
router.get('/benchmarks', async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const runs = await research.listBenchmarks(orgId, req.query);
    res.json(runs);
  } catch (err) {
    logger.error('[Research] List benchmarks failed', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// Retrieve one persisted benchmark run with full evaluation results.
router.get('/benchmarks/:id', async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const run = await research.getBenchmark(orgId, req.params.id);
    if (!run) return res.status(404).json({ error: 'Benchmark not found' });
    res.json(run);
  } catch (err) {
    logger.error('[Research] Get benchmark failed', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// Publish / unpublish a completed benchmark result for public viewing.
// Supervisor or admin only — this is a governance decision, not a viewer action.
router.post('/benchmarks/:id/publish', requireRole('supervisor', 'admin'), async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const by = (req.user && (req.user.id || req.user.sub)) || 'system';
    const result = await research.setBenchmarkPublished(orgId, req.params.id, true, by);
    if (!result.found) return res.status(404).json({ error: 'Benchmark not found' });
    if (!result.published) return res.status(409).json(result);
    res.json(result);
  } catch (err) {
    logger.error('[Research] Publish benchmark failed', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

router.delete('/benchmarks/:id/publish', requireRole('supervisor', 'admin'), async (req, res) => {
  try {
    const orgId = req.orgId || 'default';
    const by = (req.user && (req.user.id || req.user.sub)) || 'system';
    const result = await research.setBenchmarkPublished(orgId, req.params.id, false, by);
    if (!result.found) return res.status(404).json({ error: 'Benchmark not found' });
    res.json(result);
  } catch (err) {
    logger.error('[Research] Unpublish benchmark failed', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

router.post('/benchmarks/run', requireRole('researcher', 'supervisor', 'admin'), (req, res) => {
  const orgId = req.orgId || 'default';
  research.runBenchmark(orgId, req.body.userId || (req.user && req.user.id) || (req.user && req.user.sub) || 'system', req.body)
    .then(r => res.json(r))
    .catch(err => res.status(500).json({ error: err.message }));
});

// ============================================================
// ARTIFACTS
// ============================================================

router.post('/artifacts/register', requireRole('researcher', 'supervisor', 'admin'), (req, res) => {
  const orgId = req.orgId || 'default';
  research.registerArtifact(orgId, req.body)
    .then(r => res.status(201).json(r))
    .catch(err => res.status(500).json({ error: err.message }));
});

router.post('/artifacts/verify', (req, res) => {
  const { artifactPath, expectedChecksum } = req.body;
  const result = research.verifyArtifact(artifactPath, expectedChecksum);
  res.json(result);
});
// ============================================================
// HEALTH
// ============================================================

router.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'research-engine', version: '1.0.0' });
});

module.exports = router;