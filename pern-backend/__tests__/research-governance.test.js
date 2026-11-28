/**
 * H-6: Model governance unit tests for promoteModel().
 * Tests the 5 evidence checks, target-aware MAE thresholds, and champion demotion.
 * Runs in memory mode by forcing dbAvailable = false on the already-loaded module.
 */

process.env.ENABLE_MEMORY_FALLBACK = 'true';

// Force in-memory mode by disabling DB availability on the already-loaded module
const connection = require('../models/connection');
connection.dbAvailable = false;
connection.isAvailable = () => false;

const { promoteModel, registerModel, listModels } = require('../services/research-engine');

function uniqueOrg() {
  return `test-org-${crypto.randomUUID().slice(0, 8)}`;
}

function makeModel(overrides = {}) {
  return {
    modelType: overrides.modelType || 'quantile_regression',
    targetVariable: overrides.targetVariable || 'pm25',
    version: overrides.version || 1,
    artifactPath: overrides.artifactPath || '/artifacts/model.joblib',
    trainingDatasetHash: overrides.trainingDatasetHash !== undefined ? overrides.trainingDatasetHash : 'ds-hash-abc123',
    metrics: overrides.metrics !== undefined ? overrides.metrics : { mae: 5.0, rmse: 8.0, training_target_std: 20.0 },
  };
}

function makeEvidence(overrides = {}) {
  return {
    benchmarkResults: overrides.benchmarkResults !== undefined ? overrides.benchmarkResults : { persistence: { mae: 6.0 } },
    reproductionStatus: overrides.reproductionStatus !== undefined ? overrides.reproductionStatus : 'REPRODUCED_EXACTLY',
  };
}

describe('promoteModel — evidence checks', () => {
  it('promotes when all 5 evidence checks pass', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel());
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.status).toBe('champion');
    expect(result.promoted).toBe(true);
    expect(result.evidence_checks).toHaveLength(5);
    expect(result.evidence_checks.every(c => c.passed)).toBe(true);
  });

  it('rejects when model has no metrics', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel({ metrics: {} }));
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.error).toContain('Evidence checks failed');
    expect(result.evidence_checks.find(c => c.name === 'has_metrics').passed).toBe(false);
  });

  it('rejects when MAE exceeds target-aware threshold', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel({ metrics: { mae: 15.0, training_target_std: 20.0 } }));
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.error).toContain('Evidence checks failed');
    expect(result.evidence_checks.find(c => c.name === 'mae_threshold').passed).toBe(false);
  });

  it('rejects when MAE meets but does not beat threshold (strict <)', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel({ metrics: { mae: 10.0, training_target_std: 20.0 } }));
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.error).toContain('Evidence checks failed');
    expect(result.evidence_checks.find(c => c.name === 'mae_threshold').passed).toBe(false);
  });

  it('rejects when not benchmarked', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel());
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence({ benchmarkResults: {} }));
    expect(result.error).toContain('Evidence checks failed');
    expect(result.evidence_checks.find(c => c.name === 'benchmarked').passed).toBe(false);
  });

  it('rejects when not reproducible', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel());
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence({ reproductionStatus: 'NOT_REPRODUCED' }));
    expect(result.error).toContain('Evidence checks failed');
    expect(result.evidence_checks.find(c => c.name === 'reproducible').passed).toBe(false);
  });

  it('rejects when training dataset hash is missing', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel({ trainingDatasetHash: null }));
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.error).toContain('Evidence checks failed');
    expect(result.evidence_checks.find(c => c.name === 'dataset_tracked').passed).toBe(false);
  });

  it('rejects when model not found', async () => {
    const orgId = uniqueOrg();
    const result = await promoteModel(orgId, 'nonexistent-id', 'user-1', makeEvidence());
    expect(result.error).toBe('Model not found');
  });

  it('rejects when model is not candidate status', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel());
    await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.error).toContain('must be candidate');
  });
});

describe('promoteModel — target-aware MAE thresholds', () => {
  it('uses 0.5 x target_std when std is provided', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel({ targetVariable: 'pm25', metrics: { mae: 4.0, training_target_std: 10.0 } }));
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.status).toBe('champion');
  });

  it('uses pm25 default threshold (10) when no std', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel({ targetVariable: 'pm25', metrics: { mae: 9.0 } }));
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.status).toBe('champion');
  });

  it('uses temperature default threshold (2.0)', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel({ targetVariable: 'temperature', metrics: { mae: 1.5 } }));
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.status).toBe('champion');
  });

  it('uses trace gas default threshold (5.0) for NO2', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel({ targetVariable: 'no2', metrics: { mae: 4.0 } }));
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.status).toBe('champion');
  });

  it('uses generic default threshold (10) for unknown target', async () => {
    const orgId = uniqueOrg();
    const reg = await registerModel(orgId, makeModel({ targetVariable: 'unknown_param', metrics: { mae: 9.0 } }));
    const result = await promoteModel(orgId, reg.id, 'user-1', makeEvidence());
    expect(result.status).toBe('champion');
  });
});

describe('promoteModel — champion demotion', () => {
  it('demotes existing champion when promoting new model for same target', async () => {
    const orgId = uniqueOrg();
    const m1 = await registerModel(orgId, makeModel({ targetVariable: 'pm25', metrics: { mae: 5.0 } }));
    const m2 = await registerModel(orgId, makeModel({ targetVariable: 'pm25', metrics: { mae: 4.0 } }));

    await promoteModel(orgId, m1.id, 'user-1', makeEvidence());
    await promoteModel(orgId, m2.id, 'user-1', makeEvidence());

    const models = await listModels(orgId);
    const champions = models.filter(m => m.champion);
    expect(champions.length).toBe(1);
    expect(champions[0].id).toBe(m2.id);

    const demoted = models.find(m => m.id === m1.id);
    expect(demoted.status).toBe('retired');
    expect(demoted.champion).toBe(false);
  });

  it('allows multiple champions for different targets', async () => {
    const orgId = uniqueOrg();
    const m1 = await registerModel(orgId, makeModel({ targetVariable: 'pm25', metrics: { mae: 5.0 } }));
    const m2 = await registerModel(orgId, makeModel({ targetVariable: 'temperature', metrics: { mae: 1.0 } }));

    await promoteModel(orgId, m1.id, 'user-1', makeEvidence());
    await promoteModel(orgId, m2.id, 'user-1', makeEvidence());

    const models = await listModels(orgId);
    const champions = models.filter(m => m.champion);
    expect(champions.length).toBe(2);
  });
});