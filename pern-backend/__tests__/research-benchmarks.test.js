/**
 * Benchmark persistence & retrieval tests.
 *
 * Guarantees covered:
 *  - A successful benchmark persists real evaluation metrics.
 *  - Persisted runs are retrievable after the fact (survive refresh).
 *  - Failed runs are persisted and reported as failed, never completed.
 *  - Persisted evaluation series are genuine and have the expected length.
 *  - No metrics are fabricated for runs that could not be evaluated.
 */

process.env.ENABLE_MEMORY_FALLBACK = 'true';

const connection = require('../models/connection');
connection.dbAvailable = false;
connection.isAvailable = () => false;

const research = require('../services/research-engine');

const REAL_LABELED_FINGERPRINT =
  'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de';

const ORG = 'org-benchmark-tests';
const USER = 'user-benchmark-tests';

describe('Benchmark persistence and retrieval', () => {
  let completedId;

  beforeAll(async () => {
    const result = await research.runBenchmark(ORG, USER, {
      dataset_id: 'real_labeled',
      datasetFingerprint: REAL_LABELED_FINGERPRINT,
      targetVariable: 'target',
      baselines: ['persistence', 'climatology'],
      candidates: [],
      splitPolicy: 'chronological',
      benchmark_type: 'forecast',
    });
    completedId = result.benchmark_id;
  }, 60000);

  it('marks a successful benchmark as completed with real metrics', async () => {
    const run = await research.getBenchmark(ORG, completedId);
    expect(run).not.toBeNull();
    expect(run.status).toBe('completed');
    expect(typeof run.primary_value).toBe('number');
    expect(run.primary_value).toBeGreaterThan(0);
    expect(run.n_test).toBeGreaterThan(0);
    expect(run.n_train).toBeGreaterThan(run.n_test);
  });

  it('persists baseline metrics for both baselines', async () => {
    const run = await research.getBenchmark(ORG, completedId);
    expect(run.methods).toHaveProperty('persistence');
    expect(run.methods).toHaveProperty('climatology');
    expect(typeof run.methods.persistence.mae).toBe('number');
    expect(typeof run.methods.climatology.mae).toBe('number');
    expect(typeof run.methods.persistence.rmse).toBe('number');
  });

  it('persists a genuine evaluation series with matching lengths', async () => {
    const run = await research.getBenchmark(ORG, completedId);
    expect(run.predictions_available).toBe(true);
    expect(Array.isArray(run.series.actual)).toBe(true);
    expect(run.series.actual.length).toBe(run.n_test);
    expect(run.series.persistence_prediction.length).toBe(run.series.actual.length);
    // Actual values must be finite numbers (no placeholders / NaNs)
    expect(run.series.actual.every((v) => Number.isFinite(v))).toBe(true);
  });

  it('records reproducibility configuration', async () => {
    const run = await research.getBenchmark(ORG, completedId);
    expect(run.reproducibility).toBeTruthy();
    expect(run.reproducibility.dataset_id).toBe('real_labeled');
    expect(run.reproducibility.target_variable).toBe('target');
    expect(run.reproducibility.split_policy).toBe('chronological');
    expect(run.reproducibility.baselines).toContain('persistence');
  });

  it('lists persisted runs, including the completed one', async () => {
    const runs = await research.listBenchmarks(ORG, {});
    const ids = runs.map((r) => r.id);
    expect(ids).toContain(completedId);
    const listed = runs.find((r) => r.id === completedId);
    expect(listed.status).toBe('completed');
    expect(listed.primary_metric).toBe('mae');
  });

  it('filters runs by status', async () => {
    const completed = await research.listBenchmarks(ORG, { status: 'completed' });
    expect(completed.every((r) => r.status === 'completed')).toBe(true);
    const failed = await research.listBenchmarks(ORG, { status: 'failed' });
    expect(failed.every((r) => r.status === 'failed')).toBe(true);
  });

  it('persists an unevaluable run as failed and does not fabricate metrics', async () => {
    const result = await research.runBenchmark(ORG, USER, {
      dataset_id: 'nonexistent_dataset',
      datasetFingerprint: 'deadbeef',
      targetVariable: 'target',
      baselines: ['persistence'],
      candidates: [],
      splitPolicy: 'chronological',
      benchmark_type: 'forecast',
    });

    expect(result.status).not.toBe('completed');
    const run = await research.getBenchmark(ORG, result.benchmark_id);
    expect(run).not.toBeNull();
    expect(run.status).toBe('failed');
    expect(run.primary_value).toBeNull();
    expect(run.error).toBeTruthy();
    expect(Object.keys(run.methods).length).toBe(0);
    expect(run.predictions_available).toBe(false);
  });

  it('returns null for an unknown benchmark id', async () => {
    const run = await research.getBenchmark(ORG, 'bench-does-not-exist');
    expect(run).toBeNull();
  });

  it('scopes retrieval to the organization (tenant isolation)', async () => {
    const run = await research.getBenchmark('different-org', completedId);
    expect(run).toBeNull();
  });
});
