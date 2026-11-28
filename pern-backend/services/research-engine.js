/**
 * PERN Research Engine
 *
 * Scientific experiment management, data quality assessment,
 * sensor calibration, virtual sensor research, and model governance.
 *
 * All operations are organization-scoped and audit-traceable.
 */

const { query, isAvailable, memory } = require('../models/connection');
const logger = require('../utils/logger');
const sciVal = require('./scientific-validation');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Known dataset registry — maps dataset_id to file path, target column, value column, and fingerprint.
const KNOWN_DATASETS = {
  real_labeled: {
    path: path.resolve(__dirname, '../../pern-ai/data/real_labeled.csv'),
    target: 'target',
    value_col: 'temperature',
    fingerprint: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
  },
  openaq_labeled: {
    path: path.resolve(__dirname, '../../pern-ai/data/openaq_labeled.csv'),
    target: 'pm25',
    value_col: 'pm25',
    fingerprint: 'd4d69e30395d56709a550d9e246dfc0450d8f94626e51d72594751b9c86d322b',
  },
};

function loadObservationsFromDataset(datasetId, targetVariable) {
  const ds = KNOWN_DATASETS[datasetId];
  if (!ds) return null;
  if (!fs.existsSync(ds.path)) return null;
  const lines = fs.readFileSync(ds.path, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const header = lines[0].split(',').map(h => h.trim().replace(/^\uFEFF/, ''));
  const targetIdx = header.indexOf(targetVariable || ds.target);
  const valueIdx = header.indexOf(ds.value_col);
  const tsIdx = header.indexOf('ts');
  if (targetIdx < 0 || valueIdx < 0) return null;
  const observations = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    const targetVal = parseFloat(cols[targetIdx]);
    const valueVal = parseFloat(cols[valueIdx]);
    const tsVal = tsIdx >= 0 ? (cols[tsIdx] || '').trim() : null;
    if (!isNaN(targetVal) && !isNaN(valueVal)) {
      observations.push({ value: targetVal, timestamp: tsVal, [ds.value_col]: valueVal });
    }
  }
  return { observations, fingerprint: ds.fingerprint, target: ds.target };
}

const ENABLE_MEMORY_FALLBACK = process.env.ENABLE_MEMORY_FALLBACK === 'true';

function generateId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

// In-memory fallback for research data when PostgreSQL is unavailable
const researchMemory = {
  experiments: new Map(),
  models: new Map(),
  datasets: new Map(),
  calibrationExperiments: new Map(),
  dataQualityAssessments: new Map(),
  sensorHealthRecords: new Map(),
  virtualSensorResearch: new Map(),
};

function useMemory() {
  return ENABLE_MEMORY_FALLBACK && !isAvailable();
}

function getOrgMemory(orgId) {
  if (!researchMemory.experiments.has(orgId)) {
    researchMemory.experiments.set(orgId, []);
  }
  if (!researchMemory.models.has(orgId)) {
    researchMemory.models.set(orgId, []);
  }
  if (!researchMemory.datasets.has(orgId)) {
    researchMemory.datasets.set(orgId, []);
  }
  if (!researchMemory.calibrationExperiments.has(orgId)) {
    researchMemory.calibrationExperiments.set(orgId, []);
  }
  if (!researchMemory.dataQualityAssessments.has(orgId)) {
    researchMemory.dataQualityAssessments.set(orgId, []);
  }
  if (!researchMemory.sensorHealthRecords.has(orgId)) {
    researchMemory.sensorHealthRecords.set(orgId, []);
  }
  if (!researchMemory.virtualSensorResearch.has(orgId)) {
    researchMemory.virtualSensorResearch.set(orgId, []);
  }
  return {
    experiments: researchMemory.experiments.get(orgId),
    models: researchMemory.models.get(orgId),
    datasets: researchMemory.datasets.get(orgId),
    calibrationExperiments: researchMemory.calibrationExperiments.get(orgId),
    dataQualityAssessments: researchMemory.dataQualityAssessments.get(orgId),
    sensorHealthRecords: researchMemory.sensorHealthRecords.get(orgId),
    virtualSensorResearch: researchMemory.virtualSensorResearch.get(orgId),
  };
}

// Helper to safely execute database operations with memory fallback
async function withDbFallback(dbOperation, memoryOperation) {
  if (useMemory()) {
    return memoryOperation();
  }
  try {
    return await dbOperation();
  } catch (err) {
    logger.warn('[ResearchEngine] DB operation failed, falling back to memory', { error: err.message });
    return memoryOperation();
  }
}

// ============================================================
// RESEARCH EXPERIMENT REGISTRY
// ============================================================

async function createExperiment(orgId, userId, experiment) {
  const id = generateId('exp');
  const {
    title, researchQuestion, hypothesis, taskType, targetVariable,
    datasetVersion, datasetHash, inputFeatures, candidateModels,
    baselines, validationProtocol, randomSeeds
  } = experiment;

  const expData = {
    id, org_id: orgId, title, research_question: researchQuestion, hypothesis,
    task_type: taskType, target_variable: targetVariable,
    dataset_version: datasetVersion, dataset_hash: datasetHash,
    input_features: JSON.stringify(inputFeatures || []),
    candidate_models: JSON.stringify(candidateModels || []),
    baselines: JSON.stringify(baselines || []),
    validation_protocol: validationProtocol || 'chronological',
    random_seeds: JSON.stringify(randomSeeds || []),
    created_by: userId,
    status: 'created',
    metrics: '{}',
    uncertainty_analysis: '{}',
    results: '{}',
    limitations: null,
    reproducibility_info: '{}',
    approved_by: null,
    approved_at: null,
    created_at: new Date(),
    updated_at: new Date()
  };

  return withDbFallback(
    async () => {
      await query(
        `INSERT INTO research_experiments
         (id, org_id, title, research_question, hypothesis, task_type, target_variable,
           dataset_version, dataset_hash, input_features, candidate_models, baselines,
           validation_protocol, random_seeds, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [id, orgId, title, researchQuestion, hypothesis, taskType, targetVariable,
         datasetVersion, datasetHash, JSON.stringify(inputFeatures || []),
         JSON.stringify(candidateModels || []), JSON.stringify(baselines || []),
         validationProtocol || 'chronological', JSON.stringify(randomSeeds || []),
         userId]
      );
      logger.info('[ResearchEngine] Experiment created', { id, orgId, taskType });
      return { id, status: 'created' };
    },
    () => {
      getOrgMemory(orgId).experiments.push(expData);
      logger.info('[ResearchEngine] Experiment created (memory)', { id, orgId, taskType });
      return { id, status: 'created' };
    }
  );
}

async function getExperiment(orgId, experimentId) {
  return withDbFallback(
    async () => {
      const result = await query(
        'SELECT * FROM research_experiments WHERE id = $1 AND org_id = $2',
        [experimentId, orgId]
      );
      return result.rows[0] || null;
    },
    () => {
      const experiments = getOrgMemory(orgId).experiments;
      return experiments.find(e => e.id === experimentId) || null;
    }
  );
}

async function listExperiments(orgId, filters = {}) {
  const { status, taskType, limit = 50 } = filters;

  return withDbFallback(
    async () => {
      let sql = 'SELECT * FROM research_experiments WHERE org_id = $1';
      const params = [orgId];
      let idx = 2;

      if (status) { sql += ` AND status = $${idx++}`; params.push(status); }
      if (taskType) { sql += ` AND task_type = $${idx++}`; params.push(taskType); }

      sql += ` ORDER BY created_at DESC LIMIT $${idx}`;
      params.push(limit);

      const result = await query(sql, params);
      return result.rows;
    },
    () => {
      let experiments = getOrgMemory(orgId).experiments;
      if (status) experiments = experiments.filter(e => e.status === status);
      if (taskType) experiments = experiments.filter(e => e.task_type === taskType);
      experiments.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return experiments.slice(0, limit);
    }
  );
}

async function updateExperimentStatus(orgId, experimentId, status, results) {
  return withDbFallback(
    async () => {
      await query(
        `UPDATE research_experiments SET status = $1, results = $2, updated_at = NOW()
         WHERE id = $3 AND org_id = $4`,
        [status, JSON.stringify(results || {}), experimentId, orgId]
      );
      return { id: experimentId, status };
    },
    () => {
      const experiments = getOrgMemory(orgId).experiments;
      const exp = experiments.find(e => e.id === experimentId);
      if (exp) {
        exp.status = status;
        exp.results = JSON.stringify(results || {});
        exp.updated_at = new Date();
      }
      return { id: experimentId, status };
    }
  );
}

async function checkExperimentEligibility(orgId, experiment) {
  const checks = [];
  const { targetVariable, inputFeatures, datasetVersion } = experiment;

  // Check 1: Target variable defined
  checks.push({
    name: 'target_defined',
    passed: !!targetVariable,
    message: targetVariable ? 'Target variable specified' : 'Target variable is required'
  });

  // Check 2: Input features provided
  checks.push({
    name: 'inputs_defined',
    passed: Array.isArray(inputFeatures) && inputFeatures.length > 0,
    message: (Array.isArray(inputFeatures) && inputFeatures.length > 0)
      ? `${inputFeatures.length} input features specified`
      : 'At least one input feature is required'
  });

  // Check 3: Dataset version
  checks.push({
    name: 'dataset_versioned',
    passed: !!datasetVersion,
    message: datasetVersion ? 'Dataset version specified' : 'Dataset version is required for reproducibility'
  });

  // Check 4: Candidate models
  checks.push({
    name: 'models_defined',
    passed: Array.isArray(experiment.candidateModels) && experiment.candidateModels.length > 0,
    message: (Array.isArray(experiment.candidateModels) && experiment.candidateModels.length > 0)
      ? `${experiment.candidateModels.length} candidate models`
      : 'At least one candidate model is required'
  });

  // Check 5: Baselines
  checks.push({
    name: 'baselines_defined',
    passed: Array.isArray(experiment.baselines) && experiment.baselines.length > 0,
    message: (Array.isArray(experiment.baselines) && experiment.baselines.length > 0)
      ? `${experiment.baselines.length} baselines specified`
      : 'At least one baseline is required for comparison'
  });

  const allPassed = checks.every(c => c.passed);
  return {
    eligible: allPassed,
    checks,
    recommendation: allPassed
      ? 'Experiment is eligible to proceed'
      : 'Address failed checks before training'
  };
}

// ============================================================
// DATA QUALITY ENGINE
// ============================================================

function assessDataQuality(observations) {
  const issues = [];
  const metrics = {};

  if (!Array.isArray(observations) || observations.length === 0) {
    return { quality_status: 'INSUFFICIENT_DATA', issues: ['No observations provided'], metrics: {} };
  }

  const values = observations.map(o => o.value).filter(v => v !== null && v !== undefined && !isNaN(v));
  const timestamps = observations.map(o => o.timestamp).filter(t => t);

  // Check 1: Missing values
  const missingCount = observations.length - values.length;
  const missingRatio = missingCount / observations.length;
  if (missingRatio > 0.1) {
    issues.push({ type: 'missing_values', count: missingCount, ratio: missingRatio });
  }

  // Check 2: Duplicate timestamps
  const uniqueTs = new Set(timestamps);
  if (uniqueTs.size < timestamps.length) {
    issues.push({ type: 'duplicate_timestamps', count: timestamps.length - uniqueTs.size });
  }

  // Check 3: Future timestamps
  const now = Date.now();
  const futureCount = timestamps.filter(t => new Date(t).getTime() > now).length;
  if (futureCount > 0) {
    issues.push({ type: 'future_timestamps', count: futureCount });
  }

  // Check 4: Out-of-order timestamps
  let outOfOrder = 0;
  for (let i = 1; i < timestamps.length; i++) {
    if (new Date(timestamps[i]).getTime() < new Date(timestamps[i-1]).getTime()) outOfOrder++;
  }
  if (outOfOrder > 0) {
    issues.push({ type: 'out_of_order', count: outOfOrder });
  }

  // Check 5: Flatline detection
  if (values.length > 5) {
    const uniqueValues = new Set(values.map(v => Math.round(v * 1000)));
    if (uniqueValues.size <= 2) {
      issues.push({ type: 'flatline', unique_values: uniqueValues.size });
    }
  }

  // Check 6: Sudden jumps (rate of change)
  const jumps = [];
  for (let i = 1; i < values.length; i++) {
    const change = Math.abs(values[i] - values[i-1]);
    const median = values.reduce((a, b) => a + b, 0) / values.length;
    if (change > 3 * Math.abs(median) && median !== 0) {
      jumps.push({ index: i, change, value: values[i] });
    }
  }
  if (jumps.length > 0) {
    issues.push({ type: 'sudden_jumps', count: jumps.length, details: jumps.slice(0, 5) });
  }

  // Check 7: Stale data (last reading too old)
  if (timestamps.length > 0) {
    const lastTs = Math.max(...timestamps.map(t => new Date(t).getTime()));
    const ageMinutes = (now - lastTs) / 60000;
    if (ageMinutes > 30) {
      issues.push({ type: 'stale_data', age_minutes: Math.round(ageMinutes) });
    }
  }

  // Metrics
  metrics.total_observations = observations.length;
  metrics.valid_values = values.length;
  metrics.missing_ratio = Math.round(missingRatio * 10000) / 10000;
  metrics.unique_timestamps = uniqueTs.size;
  metrics.value_range = values.length > 0 ? { min: Math.min(...values), max: Math.max(...values) } : null;
  metrics.mean = values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;

  // Determine quality status
  let quality_status = 'HEALTHY';
  if (issues.length === 0) quality_status = 'HEALTHY';
  else if (issues.some(i => ['future_timestamps', 'flatline'].includes(i.type))) quality_status = 'SUSPECT';
  else if (issues.some(i => ['missing_values', 'stale_data', 'sudden_jumps'].includes(i.type))) quality_status = 'DEGRADED';
  else quality_status = 'HEALTHY';

  return { quality_status, issues, metrics };
}

// ============================================================
// SENSOR HEALTH ENGINE
// ============================================================

function assessSensorHealth(sensorId, observations, calibrationAgeDays) {
  const dq = assessDataQuality(observations);

  const dataAvailability = observations.length > 0
    ? observations.filter(o => o.value !== null && o.value !== undefined).length / observations.length
    : 0;

  const missingRatio = 1 - dataAvailability;

  // Noise level (coefficient of variation)
  const values = observations.map(o => o.value).filter(v => v !== null && !isNaN(v));
  let noiseLevel = null;
  if (values.length > 5) {
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
    noiseLevel = mean !== 0 ? Math.sqrt(variance) / Math.abs(mean) : null;
  }

  // Determine health status
  let healthStatus = 'HEALTHY';
  if (dataAvailability < 0.5) healthStatus = 'INSUFFICIENT_DATA';
  else if (dq.quality_status === 'SUSPECT') healthStatus = 'SUSPECT';
  else if (dq.quality_status === 'DEGRADED') healthStatus = 'DEGRADED';
  else if (calibrationAgeDays && calibrationAgeDays > 90) healthStatus = 'CALIBRATION_REQUIRED';
  else if (observations.length === 0) healthStatus = 'DISCONNECTED';

  return {
    sensor_id: sensorId,
    health_status: healthStatus,
    data_availability: Math.round(dataAvailability * 10000) / 10000,
    missing_ratio: Math.round(missingRatio * 10000) / 10000,
    noise_level: noiseLevel ? Math.round(noiseLevel * 10000) / 10000 : null,
    calibration_age_days: calibrationAgeDays || null,
    communication_stability: dataAvailability > 0.9 ? 1.0 : dataAvailability,
    assessment_details: dq
  };
}

// ============================================================
// CALIBRATION ENGINE
// ============================================================

function fitLinearCalibration(pairedData) {
  // pairedData: [{raw, reference}]
  if (pairedData.length < 2) return null;

  const n = pairedData.length;
  const sumX = pairedData.reduce((s, d) => s + d.raw, 0);
  const sumY = pairedData.reduce((s, d) => s + d.reference, 0);
  const sumXY = pairedData.reduce((s, d) => s + d.raw * d.reference, 0);
  const sumX2 = pairedData.reduce((s, d) => s + d.raw * d.raw, 0);

  const slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
  const intercept = (sumY - slope * sumX) / n;

  // Calculate metrics
  const predictions = pairedData.map(d => slope * d.raw + intercept);
  const errors = predictions.map((p, i) => p - pairedData[i].reference);
  const mae = errors.reduce((s, e) => s + Math.abs(e), 0) / n;
  const rmse = Math.sqrt(errors.reduce((s, e) => s + e * e, 0) / n);
  const bias = errors.reduce((s, e) => s + e, 0) / n;
  const maxAbsError = Math.max(...errors.map(e => Math.abs(e)));

  return {
    model_type: 'linear',
    parameters: { slope, intercept },
    metrics: { mae, rmse, bias, max_abs_error: maxAbsError, n_samples: n },
    predict: (raw) => slope * raw + intercept
  };
}

function compareCalibrationModels(pairedData) {
  const results = [];

  // Baseline: no correction (identity)
  const identityErrors = pairedData.map(d => d.raw - d.reference);
  const identityMae = identityErrors.reduce((s, e) => s + Math.abs(e), 0) / pairedData.length;
  results.push({
    model_type: 'identity (no correction)',
    metrics: { mae: identityMae, rmse: Math.sqrt(identityErrors.reduce((s, e) => s + e * e, 0) / pairedData.length) },
    rank: null
  });

  // Linear calibration
  const linear = fitLinearCalibration(pairedData);
  if (linear) {
    results.push({
      model_type: 'linear',
      parameters: linear.parameters,
      metrics: linear.metrics,
      rank: null
    });
  }

  // Rank by MAE
  results.sort((a, b) => a.metrics.mae - b.metrics.mae);
  results.forEach((r, i) => { r.rank = i + 1; });

  return results;
}

// ============================================================
// VIRTUAL SENSOR RESEARCH FRAMEWORK
// ============================================================

const VIRTUAL_SENSOR_TYPES = {
  DETERMINISTIC: 'deterministic_formula',
  COMPOSITE_SCORE: 'application_defined_score',
  ML_ESTIMATE: 'ml_estimated'
};

function validateVirtualSensorEligibility(target, inputs, labels) {
  const checks = [];

  checks.push({
    name: 'target_defined',
    passed: !!target,
    message: target ? `Target: ${target}` : 'Target variable is required'
  });

  checks.push({
    name: 'inputs_available',
    passed: Array.isArray(inputs) && inputs.length > 0,
    message: (Array.isArray(inputs) && inputs.length > 0)
      ? `${inputs.length} input features`
      : 'At least one input feature required'
  });

  checks.push({
    name: 'labels_available',
    passed: Array.isArray(labels) && labels.length >= 10,
    message: (Array.isArray(labels) && labels.length >= 10)
      ? `${labels.length} reference labels available`
      : `Insufficient labels (need >= 10, have ${labels ? labels.length : 0})`
  });

  checks.push({
    name: 'provenance_verified',
    passed: labels && labels.every(l => l.provenance && l.provenance !== 'simulated'),
    message: (labels && labels.every(l => l.provenance && l.provenance !== 'simulated'))
      ? 'All labels have verified provenance'
      : 'Labels must have verified (non-simulated) provenance'
  });

  const eligible = checks.every(c => c.passed);
  return {
    eligible,
    checks,
    recommendation: eligible
      ? 'Virtual sensor is eligible for ML training'
      : 'Address failed checks before training'
  };
}

// ============================================================
// CROSS-SENSOR INTELLIGENCE
// ============================================================

function computeCrossSensorCorrelation(sensorData) {
  // sensorData: { sensorId: [values...] }
  const sensors = Object.keys(sensorData);
  const correlations = {};

  for (let i = 0; i < sensors.length; i++) {
    for (let j = i + 1; j < sensors.length; j++) {
      const s1 = sensors[i], s2 = sensors[j];
      const v1 = sensorData[s1], v2 = sensorData[s2];
      const minLen = Math.min(v1.length, v2.length);
      if (minLen < 5) continue;

      const a = v1.slice(0, minLen), b = v2.slice(0, minLen);
      const meanA = a.reduce((s, v) => s + v, 0) / minLen;
      const meanB = b.reduce((s, v) => s + v, 0) / minLen;
      let cov = 0, varA = 0, varB = 0;
      for (let k = 0; k < minLen; k++) {
        const da = a[k] - meanA, db = b[k] - meanB;
        cov += da * db;
        varA += da * da;
        varB += db * db;
      }
      const corr = (varA > 0 && varB > 0) ? cov / Math.sqrt(varA * varB) : 0;

      correlations[`${s1}__${s2}`] = {
        sensor1: s1, sensor2: s2,
        correlation: Math.round(corr * 10000) / 10000,
        strength: Math.abs(corr) > 0.7 ? 'strong' : Math.abs(corr) > 0.4 ? 'moderate' : 'weak',
        n_samples: minLen
      };
    }
  }

  return correlations;
}

function detectCrossSensorInconsistency(sensorData, thresholds) {
  const issues = [];
  const sensors = Object.keys(sensorData);

  // Check 1: Temperature-Humidity consistency
  if (sensorData.temperature && sensorData.humidity) {
    const temps = sensorData.temperature, hums = sensorData.humidity;
    const minLen = Math.min(temps.length, hums.length);
    for (let i = 0; i < minLen; i++) {
      if (temps[i] !== null && hums[i] !== null) {
        if (temps[i] < 0 && hums[i] > 95) {
          issues.push({ type: 'temp_humidity_inconsistency', index: i, temp: temps[i], humidity: hums[i] });
        }
      }
    }
  }

  // Check 2: Flatline across multiple sensors (possible disconnection)
  for (const s of sensors) {
    const vals = sensorData[s];
    if (vals.length > 10) {
      const unique = new Set(vals.map(v => Math.round(v * 100)));
      if (unique.size <= 2) {
        issues.push({ type: 'flatline', sensor: s, unique_values: unique.size });
      }
    }
  }

  return { consistent: issues.length === 0, issues };
}

// ============================================================
// RESEARCH PRIORITY ENGINE
// ============================================================

function prioritizeExperiments(experiments) {
  return experiments.map(exp => {
    let score = 0;
    const factors = [];

    // Data availability (0-30 points)
    if (exp.dataPoints && exp.dataPoints > 1000) { score += 30; factors.push('abundant_data'); }
    else if (exp.dataPoints && exp.dataPoints > 100) { score += 15; factors.push('moderate_data'); }
    else { score += 5; factors.push('limited_data'); }

    // Independent labels (0-25 points)
    if (exp.hasIndependentLabels) { score += 25; factors.push('independent_labels'); }
    else { score += 0; factors.push('no_independent_labels'); }

    // Practical value (0-20 points)
    if (exp.practicalValue === 'high') { score += 20; factors.push('high_value'); }
    else if (exp.practicalValue === 'medium') { score += 10; factors.push('medium_value'); }

    // Computational cost (0-15 points, lower cost = higher score)
    if (exp.computationalCost === 'low') { score += 15; factors.push('low_cost'); }
    else if (exp.computationalCost === 'medium') { score += 8; factors.push('medium_cost'); }
    else { score += 2; factors.push('high_cost'); }

    // Hardware requirements (0-10 points)
    if (!exp.requiresHardware) { score += 10; factors.push('no_hardware'); }
    else { score += 0; factors.push('hardware_required'); }

    return { ...exp, priority_score: score, priority_factors: factors };
  }).sort((a, b) => b.priority_score - a.priority_score);
}

// ============================================================
// MODEL GOVERNANCE
// ============================================================

async function registerModel(orgId, model) {
  const id = generateId('model');
  const {
    modelType, targetVariable, version, artifactPath,
    trainingDatasetHash, metrics
  } = model;

  const modelData = {
    id, org_id: orgId, model_type: modelType, target_variable: targetVariable,
    version: version || 1, artifact_path: artifactPath,
    training_dataset_hash: trainingDatasetHash,
    metrics: JSON.stringify(metrics || {}),
    status: 'candidate',
    champion: false,
    approved_by: null,
    approved_at: null,
    created_at: new Date(),
    updated_at: new Date()
  };

  if (useMemory()) {
    getOrgMemory(orgId).models.push(modelData);
    return { id, status: 'candidate' };
  }

  await query(
    `INSERT INTO model_registry
     (id, org_id, model_type, target_variable, version, artifact_path,
       training_dataset_hash, metrics, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [id, orgId, modelType, targetVariable, version || 1,
     artifactPath, trainingDatasetHash, JSON.stringify(metrics || {}),
     'candidate']
  );

  return { id, status: 'candidate' };
}

async function promoteModel(orgId, modelId, approvedBy, evidence = {}) {
  if (useMemory()) {
    const models = getOrgMemory(orgId).models;
    const modelIdx = models.findIndex(m => m.id === modelId);
    if (modelIdx === -1) return { error: 'Model not found' };

    const model = models[modelIdx];
    if (model.status !== 'candidate') {
      return { error: `Model status is ${model.status}, must be candidate` };
    }

    // Evidence checks for promotion
    const evidenceChecks = [];

    // Check 1: Model has metrics
    const metrics = typeof model.metrics === 'string' ? JSON.parse(model.metrics) : (model.metrics || {});
    evidenceChecks.push({
      name: 'has_metrics',
      passed: Object.keys(metrics).length > 0,
      message: Object.keys(metrics).length > 0 ? 'Model has evaluation metrics' : 'Model must have evaluation metrics to be promoted'
    });

    // Check 2: MAE threshold (target-aware, not universal)
    const targetMae = metrics.mae;
    const targetVar = model.target_variable || model.target || '';
    const targetStd = metrics.training_target_std ?? metrics.target_std ?? null;
    let maeThreshold;
    let maeThresholdBasis;
    if (targetStd !== null && targetStd > 0) {
      // Relative: MAE must be better than half a standard deviation of the target
      maeThreshold = 0.5 * targetStd;
      maeThresholdBasis = `0.5 x target_std (${targetStd.toFixed(2)})`;
    } else if (/pm25|pm10|particulate/i.test(targetVar)) {
      maeThreshold = 10;
      maeThresholdBasis = 'pm25/pm10 default (10)';
    } else if (/temp|temperature/i.test(targetVar)) {
      maeThreshold = 2.0;
      maeThresholdBasis = 'temperature default (2.0)';
    } else if (/no2|so2|o3|co/i.test(targetVar)) {
      maeThreshold = 5.0;
      maeThresholdBasis = 'trace gas default (5.0)';
    } else {
      maeThreshold = 10;
      maeThresholdBasis = 'generic default (10)';
    }
    evidenceChecks.push({
      name: 'mae_threshold',
      passed: targetMae !== undefined && targetMae < maeThreshold,
      message: targetMae !== undefined && targetMae < maeThreshold
        ? `MAE (${targetMae.toFixed(4)}) below threshold (${maeThresholdBasis}, limit ${maeThreshold.toFixed(2)})`
        : `MAE must be below ${maeThreshold.toFixed(2)} (${maeThresholdBasis}) or metric not available`
    });

    // Check 3: Model has been benchmarked against baselines
    const hasBenchmark = evidence.benchmarkResults && Object.keys(evidence.benchmarkResults).length > 0;
    evidenceChecks.push({
      name: 'benchmarked',
      passed: hasBenchmark,
      message: hasBenchmark ? 'Model has been benchmarked' : 'Model must be benchmarked against baselines before promotion'
    });

    // Check 4: Reproducibility evidence
    const hasReproducibility = evidence.reproductionStatus && (evidence.reproductionStatus === 'REPRODUCED_EXACTLY' || evidence.reproductionStatus === 'REPRODUCED_WITHIN_TOLERANCE');
    evidenceChecks.push({
      name: 'reproducible',
      passed: hasReproducibility,
      message: hasReproducibility ? 'Model results are reproducible' : 'Model must have reproducibility evidence (REPRODUCED_EXACTLY or REPRODUCED_WITHIN_TOLERANCE)'
    });

    // Check 5: Training dataset hash recorded (for reproducibility)
    evidenceChecks.push({
      name: 'dataset_tracked',
      passed: !!model.training_dataset_hash,
      message: model.training_dataset_hash ? 'Training dataset hash recorded' : 'Training dataset hash must be recorded for reproducibility'
    });

    const allChecksPassed = evidenceChecks.every(c => c.passed);

    if (!allChecksPassed) {
      const failedChecks = evidenceChecks.filter(c => !c.passed).map(c => c.message).join('; ');
      return { error: `Evidence checks failed: ${failedChecks}`, evidence_checks: evidenceChecks };
    }

    // Demote current champion
    for (const m of models) {
      if (m.target_variable === model.target_variable && m.champion) {
        m.champion = false;
        m.status = 'retired';
        m.updated_at = new Date();
      }
    }

    // Promote new model
    model.champion = true;
    model.status = 'champion';
    model.approved_by = approvedBy;
    model.approved_at = new Date();
    model.updated_at = new Date();

    return { id: modelId, status: 'champion', promoted: true, evidence_checks: evidenceChecks };
  }

  // Check if model exists and is a candidate
  const result = await query(
    'SELECT * FROM model_registry WHERE id = $1 AND org_id = $2',
    [modelId, orgId]
  );
  if (result.rows.length === 0) return { error: 'Model not found' };

  const model = result.rows[0];
  if (model.status !== 'candidate') {
    return { error: `Model status is ${model.status}, must be candidate` };
  }

  // Evidence checks for promotion
  const evidenceChecks = [];

  // Check 1: Model has metrics
  const metrics = typeof model.metrics === 'string' ? JSON.parse(model.metrics) : (model.metrics || {});
  evidenceChecks.push({
    name: 'has_metrics',
    passed: Object.keys(metrics).length > 0,
    message: Object.keys(metrics).length > 0 ? 'Model has evaluation metrics' : 'Model must have evaluation metrics to be promoted'
  });

  // Check 2: MAE threshold (target-aware, not universal)
  const targetMae = metrics.mae;
  const targetVar = model.target_variable || model.target || '';
  const targetStd = metrics.training_target_std ?? metrics.target_std ?? null;
  let maeThreshold;
  let maeThresholdBasis;
  if (targetStd !== null && targetStd > 0) {
    maeThreshold = 0.5 * targetStd;
    maeThresholdBasis = `0.5 x target_std (${targetStd.toFixed(2)})`;
  } else if (/pm25|pm10|particulate/i.test(targetVar)) {
    maeThreshold = 10;
    maeThresholdBasis = 'pm25/pm10 default (10)';
  } else if (/temp|temperature/i.test(targetVar)) {
    maeThreshold = 2.0;
    maeThresholdBasis = 'temperature default (2.0)';
  } else if (/no2|so2|o3|co/i.test(targetVar)) {
    maeThreshold = 5.0;
    maeThresholdBasis = 'trace gas default (5.0)';
  } else {
    maeThreshold = 10;
    maeThresholdBasis = 'generic default (10)';
  }
  evidenceChecks.push({
    name: 'mae_threshold',
    passed: targetMae !== undefined && targetMae < maeThreshold,
    message: targetMae !== undefined && targetMae < maeThreshold
      ? `MAE (${targetMae.toFixed(4)}) below threshold (${maeThresholdBasis}, limit ${maeThreshold.toFixed(2)})`
      : `MAE must be below ${maeThreshold.toFixed(2)} (${maeThresholdBasis}) or metric not available`
  });

  // Check 3: Model has been benchmarked against baselines
  const hasBenchmark = evidence.benchmarkResults && Object.keys(evidence.benchmarkResults).length > 0;
  evidenceChecks.push({
    name: 'benchmarked',
    passed: hasBenchmark,
    message: hasBenchmark ? 'Model has been benchmarked' : 'Model must be benchmarked against baselines before promotion'
  });

  // Check 4: Reproducibility evidence
  const hasReproducibility = evidence.reproductionStatus && (evidence.reproductionStatus === 'REPRODUCED_EXACTLY' || evidence.reproductionStatus === 'REPRODUCED_WITHIN_TOLERANCE');
  evidenceChecks.push({
    name: 'reproducible',
    passed: hasReproducibility,
    message: hasReproducibility ? 'Model results are reproducible' : 'Model must have reproducibility evidence (REPRODUCED_EXACTLY or REPRODUCED_WITHIN_TOLERANCE)'
  });

  // Check 5: Training dataset hash recorded (for reproducibility)
  evidenceChecks.push({
    name: 'dataset_tracked',
    passed: !!model.training_dataset_hash,
    message: model.training_dataset_hash ? 'Training dataset hash recorded' : 'Training dataset hash must be recorded for reproducibility'
  });

  const allChecksPassed = evidenceChecks.every(c => c.passed);

  if (!allChecksPassed) {
    const failedChecks = evidenceChecks.filter(c => !c.passed).map(c => c.message).join('; ');
    return { error: `Evidence checks failed: ${failedChecks}`, evidence_checks: evidenceChecks };
  }

  // Demote current champion
  await query(
    `UPDATE model_registry SET champion = false, status = 'retired'
     WHERE org_id = $1 AND target_variable = $2 AND champion = true`,
    [orgId, model.target_variable]
  );

  // Promote new model
  await query(
    `UPDATE model_registry SET champion = true, status = 'champion',
     approved_by = $1, approved_at = NOW(), updated_at = NOW()
     WHERE id = $2`,
    [approvedBy, modelId]
  );

  return { id: modelId, status: 'champion', promoted: true, evidence_checks: evidenceChecks };
}

async function listModels(orgId, filters = {}) {
  const { targetVariable, status } = filters;

  if (useMemory()) {
    let models = getOrgMemory(orgId).models;
    if (targetVariable) models = models.filter(m => m.target_variable === targetVariable);
    if (status) models = models.filter(m => m.status === status);
    models.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return models;
  }

  let sql = 'SELECT * FROM model_registry WHERE org_id = $1';
  const params = [orgId];
  let idx = 2;

  if (targetVariable) { sql += ` AND target_variable = $${idx++}`; params.push(targetVariable); }
  if (status) { sql += ` AND status = $${idx++}`; params.push(status); }

  sql += ' ORDER BY created_at DESC';
  const result = await query(sql, params);
  return result.rows;
}

// ============================================================
// EXPORTS
// ============================================================


// ============================================================
// EXPERIMENT EXECUTION ENGINE
// ============================================================

async function executeExperiment(orgId, experimentId) {
  const exp = await getExperiment(orgId, experimentId);
  if (!exp) return { error: 'Experiment not found' };
  if (exp.status !== 'validated' && exp.status !== 'created') {
    return { error: 'Experiment must be in created or validated status to execute' };
  }

  await updateExperimentStatus(orgId, experimentId, 'running', { startedAt: new Date().toISOString() });

  const startTime = Date.now();
  const results = {
    experiment_id: experimentId,
    started_at: new Date().toISOString(),
    methods: {},
    evaluation: {},
    warnings: [],
    errors: []
  };

  try {
    const benchmarkResult = await sciVal.benchmarkForecast('real_labeled', 0.8);
    if (benchmarkResult && benchmarkResult.methods) {
      for (const [name, m] of Object.entries(benchmarkResult.methods)) {
        results.methods[name] = { status: 'completed', metrics: { mae: m.mae, rmse: m.rmse, bias: m.bias, r2: m.r2 }, n: m.n };
      }
      results.evaluation = {
        best_method: Object.entries(benchmarkResult.methods).sort((a,b)=>a[1].mae-b[1].mae)[0][0],
        method_count: Object.keys(benchmarkResult.methods).length,
        dataset_fingerprint: benchmarkResult.dataset_fingerprint,
        split: benchmarkResult.split,
      };
      results.dataset_fingerprint = benchmarkResult.dataset_fingerprint;
      results.split = benchmarkResult.split;
    } else {
      results.errors.push('benchmark unavailable');
      results.completed_at = new Date().toISOString();
      results.total_execution_time_ms = Date.now() - startTime;
      await updateExperimentStatus(orgId, experimentId, 'failed', results);
      return results;
    }
    results.completed_at = new Date().toISOString();
    results.total_execution_time_ms = Date.now() - startTime;
    await updateExperimentStatus(orgId, experimentId, 'completed', results);
    return results;
  } catch (err) {
    results.errors.push(err.message);
    results.completed_at = new Date().toISOString();
    await updateExperimentStatus(orgId, experimentId, 'failed', results);
    return results;
  }
}

async function reproduceExperiment(orgId, experimentId) {
  const exp = await getExperiment(orgId, experimentId);
  if (!exp) return { error: 'Experiment not found' };
  if (exp.status !== 'completed') {
    return { error: 'Can only reproduce completed experiments' };
  }

  // Create a new experiment with the same configuration
  const newExp = await createExperiment(orgId, exp.created_by, {
    title: 'Reproduction: ' + exp.title,
    researchQuestion: exp.research_question,
    hypothesis: exp.hypothesis,
    taskType: exp.task_type,
    targetVariable: exp.target_variable,
    datasetVersion: exp.dataset_version,
    datasetHash: exp.dataset_hash,
    inputFeatures: typeof exp.input_features === 'string' ? JSON.parse(exp.input_features) : exp.input_features,
    candidateModels: typeof exp.candidate_models === 'string' ? JSON.parse(exp.candidate_models) : exp.candidate_models,
    baselines: typeof exp.baselines === 'string' ? JSON.parse(exp.baselines) : exp.baselines,
    validationProtocol: exp.validation_protocol,
    randomSeeds: typeof exp.random_seeds === 'string' ? JSON.parse(exp.random_seeds) : exp.random_seeds
  });

  // Execute the reproduction
  const reproResults = await executeExperiment(orgId, newExp.id);

  const origResults = typeof exp.results === 'string' ? JSON.parse(exp.results) : exp.results;
  const reproMetrics = reproResults.methods || {};
  const origMetrics = (origResults && origResults.methods) || {};

  // Compare metrics
  let matchStatus = 'REPRODUCED_EXACTLY';
  const comparison = {};
  for (const method of Object.keys(origMetrics)) {
    if (reproMetrics[method]) {
      const origMae = origMetrics[method].metrics ? origMetrics[method].metrics.mae : null;
      const reproMae = reproMetrics[method].metrics ? reproMetrics[method].metrics.mae : null;
      const diff = (origMae !== null && reproMae !== null) ? Math.abs(origMae - reproMae) : null;
      comparison[method] = { original_mae: origMae, reproduction_mae: reproMae, difference: diff };
      if (diff !== null && diff > 0.001) {
        matchStatus = 'REPRODUCED_WITHIN_TOLERANCE';
      }
      if (diff !== null && diff > 0.1) {
        matchStatus = 'REPRODUCTION_MISMATCH';
      }
    }
  }

  if (reproResults.status === 'failed') matchStatus = 'REPRODUCTION_FAILED';
  if (exp.dataset_hash !== (reproResults.dataset_fingerprint || exp.dataset_hash)) matchStatus = 'DATASET_VERSION_CHANGED';

  return {
    original_experiment: experimentId,
    reproduction_experiment: newExp.id,
    original_results: origResults,
    reproduction_results: reproResults,
    reproducible: matchStatus === 'REPRODUCED_EXACTLY' || matchStatus === 'REPRODUCED_WITHIN_TOLERANCE',
    reproduction_status: matchStatus,
    comparison: comparison
  };
}

async function getExperimentResults(orgId, experimentId) {
  const exp = await getExperiment(orgId, experimentId);
  if (!exp) return null;
  return {
    id: exp.id,
    title: exp.title,
    status: exp.status,
    results: typeof exp.results === 'string' ? JSON.parse(exp.results) : exp.results,
    created_at: exp.created_at,
    updated_at: exp.updated_at
  };
}

// ============================================================
// DATASET MANAGEMENT
// ============================================================

async function registerDataset(orgId, userId, dataset) {
  const id = generateId('ds');
  const { name, source, license, fingerprint, metadata } = dataset;

  const dsData = {
    id, org_id: orgId, title: name || 'Dataset', task_type: 'dataset_registration',
    dataset_version: source, dataset_hash: fingerprint, created_by: userId,
    status: 'completed', created_at: new Date()
  };

  if (useMemory()) {
    getOrgMemory(orgId).datasets.push(dsData);
    return { id, name, source, license, fingerprint, status: 'registered' };
  }

  await query(
    `INSERT INTO research_experiments (id, org_id, title, task_type, dataset_version, dataset_hash, created_by, status)
     VALUES ($1, $2, $3, 'dataset_registration', $4, $5, $6, 'completed')`,
    [id, orgId, name || 'Dataset', source, fingerprint, userId]
  );

  return { id, name, source, license, fingerprint, status: 'registered' };
}

async function listDatasets(orgId) {
  if (useMemory()) {
    return getOrgMemory(orgId).datasets;
  }

  const result = await query(
    `SELECT id, title, task_type, dataset_version, dataset_hash, created_at
     FROM research_experiments WHERE org_id = $1 AND task_type = 'dataset_registration'
     ORDER BY created_at DESC`,
    [orgId]
  );
  return result.rows;
}

// ============================================================
// BENCHMARK EXECUTION
// ============================================================

async function runBenchmark(orgId, userId, benchmark) {
  const id = generateId('bench');
  const { datasetFingerprint, dataset_id, targetVariable, baselines, candidates, splitPolicy, observations: reqObservations } = benchmark;
  const benchmarkType = benchmark.benchmark_type || benchmark.type || 'forecast';

  // Resolve dataset fingerprint and observations from dataset_id when provided.
  // Observations MUST be loaded whenever they were not supplied explicitly —
  // a client-supplied fingerprint is metadata, not a substitute for the data.
  let resolvedFingerprint = datasetFingerprint;
  let resolvedObservations = reqObservations;
  let resolvedTarget = targetVariable;
  if ((!resolvedObservations || resolvedObservations.length === 0) && dataset_id && KNOWN_DATASETS[dataset_id]) {
    const ds = KNOWN_DATASETS[dataset_id];
    resolvedFingerprint = resolvedFingerprint || ds.fingerprint;
    resolvedTarget = targetVariable || ds.target;
    const loaded = loadObservationsFromDataset(dataset_id, resolvedTarget);
    if (loaded) {
      resolvedObservations = loaded.observations;
      resolvedFingerprint = resolvedFingerprint || loaded.fingerprint;
      resolvedTarget = resolvedTarget || loaded.target;
    }
  }

  const startTime = Date.now();
  const results = {
    benchmark_id: id,
    dataset_fingerprint: resolvedFingerprint,
    target_variable: resolvedTarget,
    split_policy: splitPolicy || 'chronological',
    baselines: {},
    candidates: {},
    comparison: {},
    started_at: new Date().toISOString(),
    status: 'running'
  };

  const observations = resolvedObservations;

  // Failed runs are persisted too, so the Workbench can show them honestly
  // as failed instead of hiding them.
  const finalizeFailure = async (status, error, extra = {}) => {
    results.status = status;
    results.error = error;
    results.benchmark_type = benchmarkType;
    results.dataset_id = dataset_id || null;
    results.completed_at = new Date().toISOString();
    results.total_execution_time_ms = Date.now() - startTime;
    Object.assign(results, extra);
    try {
      await persistBenchmarkRun(orgId, userId, id, results, {
        benchmarkType,
        datasetId: dataset_id || null,
        targetVariable: resolvedTarget || null,
        datasetFingerprint: resolvedFingerprint || null,
        splitPolicy: splitPolicy || 'chronological',
        candidates: candidates || [],
        baselines: baselines || ['persistence', 'climatology'],
      });
      results.persisted = true;
    } catch (e) {
      logger.error('[ResearchEngine] Benchmark failure persistence failed', { id, error: e.message });
      results.persisted = false;
      results.persist_error = e.message;
    }
    results.persisted_status = 'failed';
    return results;
  };

  if (!resolvedFingerprint && !dataset_id) {
    return finalizeFailure('DATASET_NOT_FOUND', 'Dataset fingerprint or dataset_id is required');
  }

  if (!resolvedTarget) {
    return finalizeFailure('NOT_EVALUABLE', 'Target variable is required');
  }

  if (!Array.isArray(observations) || observations.length < 10) {
    return finalizeFailure('NOT_EVALUABLE', 'Insufficient observations for benchmark (need >= 10)');
  }

  const values = observations.map(o => o.value !== undefined ? o.value : o[resolvedTarget]).filter(v => v !== null && v !== undefined && !isNaN(v));
  if (values.length < 10) {
    return finalizeFailure('NOT_EVALUABLE', 'Insufficient valid target values');
  }

  const splitIdx = Math.floor(values.length * 0.8);
  const trainValues = values.slice(0, splitIdx);
  const testValues = values.slice(splitIdx);

  if (testValues.length < 2) {
    return finalizeFailure('NOT_EVALUABLE', 'Insufficient test samples after split');
  }

  const persistPreds = testValues.map((_, i) => i > 0 ? testValues[i-1] : trainValues[trainValues.length-1]);
  const persistActuals = testValues;
  const persistErrors = persistPreds.map((p, i) => Math.abs(p - persistActuals[i]));
  const persistMae = persistErrors.reduce((s, e) => s + e, 0) / persistErrors.length;
  const persistRmse = Math.sqrt(persistPreds.reduce((s, p, i) => s + (p - persistActuals[i])**2, 0) / persistPreds.length);

  const trainMean = trainValues.reduce((s, v) => s + v, 0) / trainValues.length;
  const climPreds = testValues.map(() => trainMean);
  const climErrors = climPreds.map((p, i) => Math.abs(p - testValues[i]));
  const climMae = climErrors.reduce((s, e) => s + e, 0) / climErrors.length;
  const climRmse = Math.sqrt(climPreds.reduce((s, p, i) => s + (p - testValues[i])**2, 0) / climPreds.length);

  for (const baseline of (baselines || ['persistence', 'climatology'])) {
    if (baseline === 'persistence') {
      results.baselines[baseline] = {
        mae: Math.round(persistMae * 10000) / 10000,
        rmse: Math.round(persistRmse * 10000) / 10000,
        r2: null,
        n_train: trainValues.length,
        n_test: testValues.length,
        execution_time_ms: Date.now() - startTime
      };
    } else if (baseline === 'climatology') {
      results.baselines[baseline] = {
        mae: Math.round(climMae * 10000) / 10000,
        rmse: Math.round(climRmse * 10000) / 10000,
        r2: null,
        n_train: trainValues.length,
        n_test: testValues.length,
        execution_time_ms: Date.now() - startTime
      };
    } else {
      results.baselines[baseline] = {
        status: 'NOT_IMPLEMENTED',
        message: 'Baseline method not yet implemented'
      };
    }
  }

  for (const candidate of (candidates || [])) {
    results.candidates[candidate] = {
      status: 'NOT_IMPLEMENTED',
      message: 'Candidate method requires ML pipeline integration'
    };
  }

  const allMethods = {};
  for (const [name, data] of Object.entries(results.baselines)) {
    if (data.mae !== undefined) allMethods[name] = data;
  }
  for (const [name, data] of Object.entries(results.candidates)) {
    if (data.mae !== undefined) allMethods[name] = data;
  }

  let bestMethod = null, bestMae = Infinity;
  for (const [name, data] of Object.entries(allMethods)) {
    if (data.mae < bestMae) { bestMae = data.mae; bestMethod = name; }
  }

  results.comparison = {
    best_method: bestMethod,
    best_mae: bestMae !== Infinity ? bestMae : null,
    total_methods: Object.keys(allMethods).length,
    baseline_count: Object.keys(results.baselines).length,
    candidate_count: Object.keys(results.candidates).length
  };

  results.split_info = {
    train_size: trainValues.length,
    test_size: testValues.length,
    split_ratio: 0.8
  };

  results.status = Object.keys(allMethods).length > 0 ? 'completed' : 'NOT_EVALUABLE';
  results.completed_at = new Date().toISOString();
  results.total_execution_time_ms = Date.now() - startTime;

  // Enrich the persisted record with everything needed to inspect the run later.
  results.benchmark_type = benchmarkType;
  results.dataset_id = dataset_id || null;
  results.candidates_requested = candidates || [];
  results.baselines_requested = baselines || ['persistence', 'climatology'];

  // Persist the real evaluation series (test actuals + predictions) so charts
  // can be rendered from genuine data. Small arrays, bounded to 500 points.
  if (persistPreds.length <= 500) {
    results.series = {
      actual: persistActuals,
      persistence_prediction: persistPreds,
      climatology_prediction: climPreds,
    };
  } else {
    results.series = null;
    results.series_note = 'Evaluation series omitted (more than 500 test points).';
  }
  results.predictions_available = Boolean(results.series);

  // A run is only marked `completed` when real metrics exist.
  const persistedStatus = results.status === 'completed' ? 'completed' : 'failed';

  try {
    await persistBenchmarkRun(orgId, userId, id, results, {
      benchmarkType,
      datasetId: dataset_id || null,
      targetVariable: resolvedTarget,
      datasetFingerprint: resolvedFingerprint,
      splitPolicy: splitPolicy || 'chronological',
      candidates: candidates || [],
      baselines: baselines || ['persistence', 'climatology'],
    });
    results.persisted = true;
  } catch (e) {
    logger.error('[ResearchEngine] Benchmark persistence failed', { id, error: e.message });
    results.persisted = false;
    results.persist_error = e.message;
  }

  results.persisted_status = persistedStatus;

  return results;
}

/**
 * Persist a benchmark run into research_experiments (single source of truth —
 * no duplicate benchmark table). Returns the id used for later retrieval.
 */
async function persistBenchmarkRun(orgId, userId, benchmarkId, results, meta) {
  const baselineMetrics = {};
  for (const [k, v] of Object.entries(results.baselines || {})) {
    if (v && typeof v.mae === 'number') {
      baselineMetrics[k] = { mae: v.mae, rmse: v.rmse, n_train: v.n_train, n_test: v.n_test };
    }
  }

  const metricsSummary = {
    primary_metric: 'mae',
    primary_value: results.comparison ? results.comparison.best_mae : null,
    best_method: results.comparison ? results.comparison.best_method : null,
    n_train: results.split_info ? results.split_info.train_size : null,
    n_test: results.split_info ? results.split_info.test_size : null,
    baselines: baselineMetrics,
  };

  const reproducibility = {
    benchmark_type: meta.benchmarkType,
    split_policy: meta.splitPolicy,
    split_ratio: results.split_info ? results.split_info.split_ratio : null,
    dataset_id: meta.datasetId,
    dataset_fingerprint: meta.datasetFingerprint,
    target_variable: meta.targetVariable,
    baselines: meta.baselines,
    candidates: meta.candidates,
    engine_version: (meta.extra && meta.extra.engine_version) || 'research-engine/1.0.0',
    execution_time_ms: results.total_execution_time_ms || null,
    started_at: results.started_at || null,
    ...(meta.extra || {}),
  };

  const limitations = results.limitations_text
    ? results.limitations_text
    : [
        'Evaluation is a chronological 80/20 holdout on the target series, not a full walk-forward backtest.',
        meta.splitPolicy !== 'chronological' ? `Split policy: ${meta.splitPolicy}.` : null,
        results.status !== 'completed' ? `Run did not produce metrics: ${results.error || results.status}.` : null,
      ].filter(Boolean).join(' ');

  const title = `Benchmark: ${meta.benchmarkType} · ${meta.targetVariable}`;
  const question = `Compare ${(meta.baselines || []).join(', ') || 'baseline methods'} for ${meta.targetVariable}`;
  const statusColumn = results.status === 'completed' ? 'completed' : 'failed';

  return withDbFallback(
    async () => {
      await query(
        `INSERT INTO research_experiments
         (id, org_id, title, research_question, hypothesis, task_type, target_variable,
           dataset_version, dataset_hash, input_features, candidate_models, baselines,
           validation_protocol, random_seeds, created_by, status, metrics, results,
           reproducibility_info, limitations)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           metrics = EXCLUDED.metrics,
           results = EXCLUDED.results,
           reproducibility_info = EXCLUDED.reproducibility_info,
           limitations = EXCLUDED.limitations,
           updated_at = NOW()`,
        [benchmarkId, orgId, title, question, null, 'benchmark', meta.targetVariable,
         meta.datasetId, meta.datasetFingerprint,
         JSON.stringify([]), JSON.stringify(meta.candidates || []), JSON.stringify(meta.baselines || []),
         meta.splitPolicy, JSON.stringify([]), userId, statusColumn,
         JSON.stringify(metricsSummary), JSON.stringify(results),
         JSON.stringify(reproducibility), limitations]
      );
      logger.info('[ResearchEngine] Benchmark persisted', { id: benchmarkId, status: statusColumn });
      return { id: benchmarkId };
    },
    () => {
      const orgMem = getOrgMemory(orgId);
      const row = {
        id: benchmarkId, org_id: orgId, title, task_type: 'benchmark',
        target_variable: meta.targetVariable, dataset_version: meta.datasetId,
        dataset_hash: meta.datasetFingerprint, status: statusColumn,
        metrics: metricsSummary, results, reproducibility_info: reproducibility,
        limitations, created_by: userId, created_at: new Date(), updated_at: new Date(),
      };
      const idx = orgMem.experiments.findIndex(e => e.id === benchmarkId);
      if (idx !== -1) orgMem.experiments[idx] = row;
      else orgMem.experiments.push(row);
      return { id: benchmarkId };
    }
  );
}

function parseJsonMaybe(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

/** Shape a persisted research_experiments benchmark row for the API/frontend. */
function normalizeBenchmark(row) {
  if (!row) return null;
  const results = parseJsonMaybe(row.results, {});
  const metrics = parseJsonMaybe(row.metrics, {});
  const repro = parseJsonMaybe(row.reproducibility_info, {});
  const baselinesObj = (results && results.baselines) || {};

  const methods = {};
  for (const [k, v] of Object.entries(baselinesObj)) {
    if (v && typeof v.mae === 'number') methods[k] = v;
  }

  const primaryValue =
    typeof metrics.primary_value === 'number' ? metrics.primary_value
    : results && results.comparison && typeof results.comparison.best_mae === 'number' ? results.comparison.best_mae
    : null;

  return {
    id: row.id,
    title: row.title,
    status: row.status,
    benchmark_type: (results && results.benchmark_type) || repro.benchmark_type || 'forecast',
    benchmark_version: (results && results.methodology_version) || repro.methodology_version || null,
    dataset_id: (results && results.dataset_id) || row.dataset_version || null,
    dataset_fingerprint: row.dataset_hash || repro.dataset_fingerprint || null,
    target_variable: row.target_variable || repro.target_variable || null,
    target_label: (results && results.target_label) || repro.target_label || null,
    unit: (results && results.unit) || repro.unit || null,
    model: results && results.comparison ? results.comparison.best_method : null,
    primary_metric: 'mae',
    primary_value: primaryValue,
    n_train: results && results.split_info ? results.split_info.train_size : (metrics.n_train != null ? metrics.n_train : null),
    n_test: results && results.split_info ? results.split_info.test_size : (metrics.n_test != null ? metrics.n_test : null),
    horizon_steps: (results && results.horizon_steps) || repro.horizon_steps || null,
    horizon_kind: (results && results.horizon_kind) || repro.horizon_kind || null,
    status_family: (results && results.status_family) || repro.status_family || null,
    ablations: (results && results.ablations) || repro.ablations || null,
    executed_at: row.created_at || null,
    completed_at: (results && results.completed_at) || row.updated_at || null,
    methods,
    baselines: baselinesObj,
    results,
    metrics,
    reproducibility: repro,
    limitations: row.limitations || null,
    error: (results && results.error) || null,
    predictions_available: Boolean(results && results.series),
    series: (results && results.series) || null,
  };
}

/** List persisted benchmark runs for an org with optional filters. */
async function listBenchmarks(orgId, filters = {}) {
  const { status, dataset_id, target_variable, search, limit = 100, offset = 0 } = filters;
  const lim = Math.max(1, Math.min(500, Number(limit) || 100));
  const off = Math.max(0, Number(offset) || 0);

  return withDbFallback(
    async () => {
      let sql = `SELECT * FROM research_experiments WHERE org_id = $1 AND task_type = 'benchmark'`;
      const params = [orgId];
      let i = 2;
      if (status) { sql += ` AND status = $${i++}`; params.push(status); }
      if (target_variable) { sql += ` AND target_variable = $${i++}`; params.push(target_variable); }
      if (dataset_id) { sql += ` AND dataset_version = $${i++}`; params.push(dataset_id); }
      if (search) { sql += ` AND (title ILIKE $${i} OR target_variable ILIKE $${i})`; params.push(`%${search}%`); i++; }
      sql += ` ORDER BY created_at DESC LIMIT $${i++} OFFSET $${i}`;
      params.push(lim, off);

      const result = await query(sql, params);
      return result.rows.map(normalizeBenchmark).filter(Boolean);
    },
    () => {
      let rows = getOrgMemory(orgId).experiments.filter(e => e.task_type === 'benchmark');
      if (status) rows = rows.filter(e => e.status === status);
      if (target_variable) rows = rows.filter(e => e.target_variable === target_variable);
      if (dataset_id) rows = rows.filter(e => e.dataset_version === dataset_id);
      if (search) {
        const q = String(search).toLowerCase();
        rows = rows.filter(e => String(e.title || '').toLowerCase().includes(q) || String(e.target_variable || '').toLowerCase().includes(q));
      }
      rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return rows.slice(off, off + lim).map(normalizeBenchmark).filter(Boolean);
    }
  );
}

/** Retrieve one persisted benchmark run by id. */
async function getBenchmark(orgId, benchmarkId) {
  return withDbFallback(
    async () => {
      const result = await query(
        `SELECT * FROM research_experiments WHERE id = $1 AND org_id = $2 AND task_type = 'benchmark'`,
        [benchmarkId, orgId]
      );
      return result.rows[0] ? normalizeBenchmark(result.rows[0]) : null;
    },
    () => {
      const row = getOrgMemory(orgId).experiments.find(e => e.id === benchmarkId && e.task_type === 'benchmark');
      return row ? normalizeBenchmark(row) : null;
    }
  );
}

// ============================================================
// BENCHMARK PUBLICATION (public, read-only results)
// ============================================================

/**
 * Publish or unpublish one of the caller organization's benchmark runs.
 * Only completed runs can be published — a failed run is never "approved".
 */
async function setBenchmarkPublished(orgId, benchmarkId, published, publishedBy) {
  return withDbFallback(
    async () => {
      const current = await query(
        `SELECT id, status FROM research_experiments
         WHERE id = $1 AND org_id = $2 AND task_type = 'benchmark'`,
        [benchmarkId, orgId]
      );
      if (!current.rows[0]) return { found: false };
      if (published && current.rows[0].status !== 'completed') {
        return { found: true, published: false, reason: 'Only completed benchmarks can be published' };
      }
      await query(
        `UPDATE research_experiments
         SET is_published = $1, published_at = CASE WHEN $1 THEN NOW() ELSE NULL END,
             approved_by = CASE WHEN $1 THEN $2 ELSE NULL END,
             updated_at = NOW()
         WHERE id = $3 AND org_id = $4 AND task_type = 'benchmark'`,
        [Boolean(published), publishedBy || 'system', benchmarkId, orgId]
      );
      return { found: true, published: Boolean(published) };
    },
    () => {
      const row = getOrgMemory(orgId).experiments.find(e => e.id === benchmarkId && e.task_type === 'benchmark');
      if (!row) return { found: false };
      if (published && row.status !== 'completed') {
        return { found: true, published: false, reason: 'Only completed benchmarks can be published' };
      }
      row.is_published = Boolean(published);
      row.published_at = published ? new Date() : null;
      return { found: true, published: Boolean(published) };
    }
  );
}

/** Strip anything internal from a run before it leaves the public API. */
function toPublicBenchmark(run) {
  if (!run) return null;
  const r = run.results || {};
  return {
    id: run.id,
    title: run.title,
    status: run.status,
    benchmark_type: run.benchmark_type,
    dataset_id: run.dataset_id,
    dataset_fingerprint: run.dataset_fingerprint,
    target_variable: run.target_variable,
    model: run.model,
    primary_metric: run.primary_metric,
    primary_value: run.primary_value,
    n_train: run.n_train,
    n_test: run.n_test,
    executed_at: run.executed_at,
    completed_at: run.completed_at,
    methods: run.methods,
    baselines: run.baselines,
    metrics: run.metrics,
    reproducibility: run.reproducibility,
    limitations: run.limitations,
    predictions_available: run.predictions_available,
    series: run.series,
    // Whitelisted, non-tenant evaluation detail used by the public page.
    results: {
      benchmark_type: r.benchmark_type,
      unit: r.unit,
      target_label: r.target_label || null,
      horizon_steps: r.horizon_steps ?? null,
      horizon_kind: r.horizon_kind || null,
      ablations: r.ablations || null,
      methodology_version: r.methodology_version,
      split_info: r.split_info,
      comparison: r.comparison,
      folds: r.folds || [],
      sites: r.sites || null,
      uncertainty: r.uncertainty || { available: false },
      features: r.features || [],
      n_sites_total: r.n_sites_total ?? null,
      n_sites_evaluated: r.n_sites_evaluated ?? null,
      partial: Boolean(r.partial),
      limitations_text: r.limitations_text || null,
    },
  };
}

/** Published, completed benchmark runs across all organizations. */
async function listPublishedBenchmarks(filters = {}) {
  const { dataset_id, target_variable, benchmark_type, search, limit = 100, offset = 0 } = filters;
  const lim = Math.max(1, Math.min(200, Number(limit) || 100));
  const off = Math.max(0, Number(offset) || 0);

  return withDbFallback(
    async () => {
      let sql = `SELECT * FROM research_experiments
                 WHERE task_type = 'benchmark' AND status = 'completed' AND is_published = TRUE`;
      const params = [];
      let i = 1;
      if (dataset_id) { sql += ` AND dataset_version = $${i++}`; params.push(dataset_id); }
      if (target_variable) { sql += ` AND target_variable = $${i++}`; params.push(target_variable); }
      if (benchmark_type) { sql += ` AND (results->>'benchmark_type') = $${i++}`; params.push(benchmark_type); }
      if (search) { sql += ` AND (title ILIKE $${i} OR target_variable ILIKE $${i})`; params.push(`%${search}%`); i++; }
      sql += ` ORDER BY published_at DESC NULLS LAST, created_at DESC LIMIT $${i++} OFFSET $${i}`;
      params.push(lim, off);
      const result = await query(sql, params);
      return result.rows.map(r => toPublicBenchmark(normalizeBenchmark(r))).filter(Boolean);
    },
    () => {
      let rows = [];
      for (const orgId of researchMemory.experiments.keys()) {
        rows.push(...getOrgMemory(orgId).experiments.filter(
          e => e.task_type === 'benchmark' && e.status === 'completed' && e.is_published === true
        ));
      }
      if (dataset_id) rows = rows.filter(e => e.dataset_version === dataset_id);
      if (target_variable) rows = rows.filter(e => e.target_variable === target_variable);
      if (search) {
        const q = String(search).toLowerCase();
        rows = rows.filter(e => String(e.title || '').toLowerCase().includes(q) || String(e.target_variable || '').toLowerCase().includes(q));
      }
      rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return rows.slice(off, off + lim).map(r => toPublicBenchmark(normalizeBenchmark(r))).filter(Boolean);
    }
  );
}

/** One published benchmark run by id (no organization scoping by design). */
async function getPublishedBenchmark(benchmarkId) {
  return withDbFallback(
    async () => {
      const result = await query(
        `SELECT * FROM research_experiments
         WHERE id = $1 AND task_type = 'benchmark' AND status = 'completed' AND is_published = TRUE`,
        [benchmarkId]
      );
      return result.rows[0] ? toPublicBenchmark(normalizeBenchmark(result.rows[0])) : null;
    },
    () => {
      for (const orgId of researchMemory.experiments.keys()) {
        const row = getOrgMemory(orgId).experiments.find(
          e => e.id === benchmarkId && e.task_type === 'benchmark' && e.status === 'completed' && e.is_published === true
        );
        if (row) return toPublicBenchmark(normalizeBenchmark(row));
      }
      return null;
    }
  );
}

async function registerArtifact(orgId, artifact) {
  const id = generateId('artifact');
  const { modelId, artifactPath, checksum, version, metadata } = artifact;

  if (useMemory()) {
    // Store artifact metadata in memory
    if (modelId) {
      const models = getOrgMemory(orgId).models;
      const modelIdx = models.findIndex(m => m.id === modelId);
      if (modelIdx !== -1) {
        models[modelIdx].artifact_path = artifactPath;
        models[modelIdx].updated_at = new Date();
      }
    }
    return { id, modelId, artifactPath, checksum, version, status: 'registered' };
  }

  // Store artifact metadata in model_registry
  if (modelId) {
    await query(
      `UPDATE model_registry SET artifact_path = $1, updated_at = NOW() WHERE id = $2 AND org_id = $3`,
      [artifactPath, modelId, orgId]
    );
  }

  return { id, modelId, artifactPath, checksum, version, status: 'registered' };
}

async function verifyArtifact(artifactPath, expectedChecksum) {
  const crypto = require('crypto');
  const fs = require('fs');
  try {
    const data = fs.readFileSync(artifactPath);
    const hash = crypto.createHash('sha256').update(data).digest('hex');
    return { verified: hash === expectedChecksum, computed: hash, expected: expectedChecksum };
  } catch (err) {
    return { verified: false, error: err.message };
  }
}


module.exports = {
  // Research experiments
  createExperiment,
  getExperiment,
  listExperiments,
  updateExperimentStatus,
  checkExperimentEligibility,
  // Data quality
  assessDataQuality,
  // Sensor health
  assessSensorHealth,
  // Calibration
  fitLinearCalibration,
  compareCalibrationModels,
  // Virtual sensors
  VIRTUAL_SENSOR_TYPES,
  validateVirtualSensorEligibility,
  // Cross-sensor
  computeCrossSensorCorrelation,
  detectCrossSensorInconsistency,
  // Research priority
  prioritizeExperiments,
  // Model governance
  registerModel,
  promoteModel,
  listModels,
  // Experiment execution
  executeExperiment,
  reproduceExperiment,
  getExperimentResults,
  // Dataset management
  registerDataset,
  listDatasets,
  // Benchmark execution
  runBenchmark,
  persistBenchmarkRun,
  listBenchmarks,
  getBenchmark,
  normalizeBenchmark,
  // Benchmark publication (public read-only results)
  setBenchmarkPublished,
  listPublishedBenchmarks,
  getPublishedBenchmark,
  toPublicBenchmark,
  // Artifact management
  registerArtifact,
  verifyArtifact,
  // Utilities
  generateId
};
