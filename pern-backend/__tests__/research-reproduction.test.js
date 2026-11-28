/**
 * H-7: Forecast reproduction unit tests.
 * Tests the full execute → reproduce → compare flow.
 * Mocks the Python benchmark service to avoid external dependency.
 * Runs in memory mode by forcing dbAvailable = false.
 */

process.env.ENABLE_MEMORY_FALLBACK = 'true';

// Force in-memory mode by disabling DB availability on the already-loaded module
const connection = require('../models/connection');
connection.dbAvailable = false;
connection.isAvailable = () => false;

const crypto = require('crypto');

// Define constants first
const REAL_LABELED_FINGERPRINT = 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de';
const USER_ID = 'user-1';

const experimentConfig = {
  title: 'PM2.5 persistence vs climatology',
  researchQuestion: 'Does persistence outperform climatology for PM2.5?',
  hypothesis: 'Persistence will have lower MAE than climatology',
  taskType: 'forecast_benchmark',
  targetVariable: 'target',
  datasetVersion: 'real_labeled',
  datasetHash: REAL_LABELED_FINGERPRINT,
  inputFeatures: ['temperature'],
  candidateModels: ['persistence', 'climatology'],
  baselines: ['persistence', 'climatology'],
  validationProtocol: 'chronological',
  randomSeeds: [42],
};

const DEFAULT_BENCHMARK_RESULT = {
  dataset_id: 'real_labeled',
  dataset_fingerprint: REAL_LABELED_FINGERPRINT,
  split: { type: 'chronological', ratio: 0.8, train_rows: 1510, test_rows: 378 },
  target: 'target',
  methods: {
    persistence: { mae: 0.6524, rmse: 0.8782, bias: -0.0482, r2: 0.722, n: 378 },
    climatology: { mae: 5.2752, rmse: 5.5588, bias: -5.2163, r2: -10.1377, n: 378 },
  },
  quality: { missing_total: 0, rows: 1888 },
  version: 'phase3.1-forecast-benchmark-1.0',
};

function makeUniqueOrg() {
  return `test-org-${crypto.randomUUID().slice(0, 8)}`;
}

// Import modules first
const researchEngine = require('../services/research-engine');
const sciVal = require('../services/scientific-validation');

// Mock the benchmarkForecast function directly on the imported module
const originalBenchmarkForecast = sciVal.benchmarkForecast;
const benchmarkForecastMock = vi.fn().mockResolvedValue({
  dataset_id: 'real_labeled',
  dataset_fingerprint: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
  split: { type: 'chronological', ratio: 0.8, train_rows: 1510, test_rows: 378 },
  target: 'target',
  methods: {
    persistence: { mae: 0.6524, rmse: 0.8782, bias: -0.0482, r2: 0.722, n: 378 },
    climatology: { mae: 5.2752, rmse: 5.5588, bias: -5.2163, r2: -10.1377, n: 378 },
  },
  quality: { missing_total: 0, rows: 1888 },
  version: 'phase3.1-forecast-benchmark-1.0',
});

sciVal.benchmarkForecast = benchmarkForecastMock;

const {
  createExperiment,
  executeExperiment,
  reproduceExperiment,
  getExperiment,
} = researchEngine;

beforeEach(() => {
  vi.restoreAllMocks();
  benchmarkForecastMock.mockReset();
  benchmarkForecastMock.mockResolvedValue({
    dataset_id: 'real_labeled',
    dataset_fingerprint: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
    split: { type: 'chronological', ratio: 0.8, train_rows: 1510, test_rows: 378 },
    target: 'target',
    methods: {
      persistence: { mae: 0.6524, rmse: 0.8782, bias: -0.0482, r2: 0.722, n: 378 },
      climatology: { mae: 5.2752, rmse: 5.5588, bias: -5.2163, r2: -10.1377, n: 378 },
    },
    quality: { missing_total: 0, rows: 1888 },
    version: 'phase3.1-forecast-benchmark-1.0',
  });
});

describe('reproduceExperiment — full flow', () => {
  it('creates, executes, and reproduces an experiment with matching results', async () => {
    const orgId = makeUniqueOrg();

    const created = await createExperiment(orgId, USER_ID, {
      title: 'PM2.5 persistence vs climatology',
      researchQuestion: 'Does persistence outperform climatology for PM2.5?',
      hypothesis: 'Persistence will have lower MAE than climatology',
      taskType: 'forecast_benchmark',
      targetVariable: 'target',
      datasetVersion: 'real_labeled',
      datasetHash: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
      inputFeatures: ['temperature'],
      candidateModels: ['persistence', 'climatology'],
      baselines: ['persistence', 'climatology'],
      validationProtocol: 'chronological',
      randomSeeds: [42],
    });
    expect(created.status).toBe('created');

    await executeExperiment(orgId, created.id);
    const stored = await getExperiment(orgId, created.id);
    expect(stored.status).toBe('completed');

    const storedResults = typeof stored.results === 'string' ? JSON.parse(stored.results) : stored.results;
    expect(storedResults.methods).toBeDefined();
    expect(storedResults.methods.persistence.metrics.mae).toBe(0.6524);

    const reproduction = await reproduceExperiment(orgId, created.id);
    expect(reproduction.reproduction_status).toBe('REPRODUCED_EXACTLY');
    expect(reproduction.reproducible).toBe(true);
    expect(reproduction.original_experiment).toBe(created.id);
    expect(reproduction.reproduction_experiment).not.toBe(created.id);

    for (const [, comp] of Object.entries(reproduction.comparison)) {
      expect(comp.difference).toBeLessThanOrEqual(0.001);
    }
  });

  it('reports REPRODUCED_WITHIN_TOLERANCE when metrics differ slightly', async () => {
    const orgId = makeUniqueOrg();
    const firstResult = { 
      dataset_id: 'real_labeled',
      dataset_fingerprint: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
      split: { type: 'chronological', ratio: 0.8, train_rows: 1510, test_rows: 378 },
      target: 'target',
      methods: {
        persistence: { mae: 0.6524, rmse: 0.8782, bias: -0.0482, r2: 0.722, n: 378 },
        climatology: { mae: 5.2752, rmse: 5.5588, bias: -5.2163, r2: -10.1377, n: 378 },
      },
      quality: { missing_total: 0, rows: 1888 },
      version: 'phase3.1-forecast-benchmark-1.0',
    };
    const secondResult = { 
      ...firstResult,
      methods: {
        ...firstResult.methods,
        persistence: { ...firstResult.methods.persistence, mae: 0.6540 },
      },
    };

    const benchmarkForecastMock = require('../services/scientific-validation').benchmarkForecast;
    benchmarkForecastMock
      .mockResolvedValueOnce(firstResult)
      .mockResolvedValueOnce(secondResult);

    const created = await createExperiment(orgId, USER_ID, {
      title: 'PM2.5 persistence vs climatology',
      researchQuestion: 'Does persistence outperform climatology for PM2.5?',
      hypothesis: 'Persistence will have lower MAE than climatology',
      taskType: 'forecast_benchmark',
      targetVariable: 'target',
      datasetVersion: 'real_labeled',
      datasetHash: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
      inputFeatures: ['temperature'],
      candidateModels: ['persistence', 'climatology'],
      baselines: ['persistence', 'climatology'],
      validationProtocol: 'chronological',
      randomSeeds: [42],
    });
    await executeExperiment(orgId, created.id);

    const reproduction = await reproduceExperiment(orgId, created.id);
    expect(reproduction.reproduction_status).toBe('REPRODUCED_WITHIN_TOLERANCE');
    expect(reproduction.reproducible).toBe(true);
  });

  it('reports REPRODUCTION_MISMATCH when metrics differ significantly', async () => {
    const orgId = makeUniqueOrg();
    const firstResult = { 
      dataset_id: 'real_labeled',
      dataset_fingerprint: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
      split: { type: 'chronological', ratio: 0.8, train_rows: 1510, test_rows: 378 },
      target: 'target',
      methods: {
        persistence: { mae: 0.6524, rmse: 0.8782, bias: -0.0482, r2: 0.722, n: 378 },
        climatology: { mae: 5.2752, rmse: 5.5588, bias: -5.2163, r2: -10.1377, n: 378 },
      },
      quality: { missing_total: 0, rows: 1888 },
      version: 'phase3.1-forecast-benchmark-1.0',
    };
    const secondResult = { 
      ...firstResult,
      methods: {
        ...firstResult.methods,
        persistence: { ...firstResult.methods.persistence, mae: 2.5 },
      },
    };

    const benchmarkForecastMock = require('../services/scientific-validation').benchmarkForecast;
    benchmarkForecastMock
      .mockResolvedValueOnce(firstResult)
      .mockResolvedValueOnce(secondResult);

    const created = await createExperiment(orgId, USER_ID, {
      title: 'PM2.5 persistence vs climatology',
      researchQuestion: 'Does persistence outperform climatology for PM2.5?',
      hypothesis: 'Persistence will have lower MAE than climatology',
      taskType: 'forecast_benchmark',
      targetVariable: 'target',
      datasetVersion: 'real_labeled',
      datasetHash: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
      inputFeatures: ['temperature'],
      candidateModels: ['persistence', 'climatology'],
      baselines: ['persistence', 'climatology'],
      validationProtocol: 'chronological',
      randomSeeds: [42],
    });
    await executeExperiment(orgId, created.id);

    const reproduction = await reproduceExperiment(orgId, created.id);
    expect(reproduction.reproduction_status).toBe('REPRODUCTION_MISMATCH');
    expect(reproduction.reproducible).toBe(false);
  });

  it('fails reproduction when Python benchmark is unavailable', async () => {
    const orgId = makeUniqueOrg();
    const benchmarkForecastMock = require('../services/scientific-validation').benchmarkForecast;
    benchmarkForecastMock.mockResolvedValue({ status: 'pending_validation', error: 'Connection refused' });

    const created = await createExperiment(orgId, USER_ID, {
      title: 'PM2.5 persistence vs climatology',
      researchQuestion: 'Does persistence outperform climatology for PM2.5?',
      hypothesis: 'Persistence will have lower MAE than climatology',
      taskType: 'forecast_benchmark',
      targetVariable: 'target',
      datasetVersion: 'real_labeled',
      datasetHash: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
      inputFeatures: ['temperature'],
      candidateModels: ['persistence', 'climatology'],
      baselines: ['persistence', 'climatology'],
      validationProtocol: 'chronological',
      randomSeeds: [42],
    });
    await executeExperiment(orgId, created.id);

    const stored = await getExperiment(orgId, created.id);
    expect(stored.status).toBe('failed');
    const results = typeof stored.results === 'string' ? JSON.parse(stored.results) : stored.results;
    expect(results.errors).toContain('benchmark unavailable');
  });

  it('fails reproduction when dataset fingerprint is changed between runs', async () => {
    const orgId = makeUniqueOrg();
    const firstResult = { 
      dataset_id: 'real_labeled',
      dataset_fingerprint: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
      split: { type: 'chronological', ratio: 0.8, train_rows: 1510, test_rows: 378 },
      target: 'target',
      methods: {
        persistence: { mae: 0.6524, rmse: 0.8782, bias: -0.0482, r2: 0.722, n: 378 },
        climatology: { mae: 5.2752, rmse: 5.5588, bias: -5.2163, r2: -10.1377, n: 378 },
      },
      quality: { missing_total: 0, rows: 1888 },
      version: 'phase3.1-forecast-benchmark-1.0',
    };
    const secondResult = { 
      ...firstResult,
      dataset_fingerprint: 'different-fingerprint-xyz789',
    };

    let callCount = 0;
    const benchmarkForecastMock = require('../services/scientific-validation').benchmarkForecast;
    benchmarkForecastMock.mockImplementation(async () => {
      if (callCount === 0) {
        callCount++;
        return firstResult;
      }
      return secondResult;
    });

    const created = await createExperiment(orgId, USER_ID, {
      title: 'PM2.5 persistence vs climatology',
      researchQuestion: 'Does persistence outperform climatology for PM2.5?',
      hypothesis: 'Persistence will have lower MAE than climatology',
      taskType: 'forecast_benchmark',
      targetVariable: 'target',
      datasetVersion: 'real_labeled',
      datasetHash: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
      inputFeatures: ['temperature'],
      candidateModels: ['persistence', 'climatology'],
      baselines: ['persistence', 'climatology'],
      validationProtocol: 'chronological',
      randomSeeds: [42],
    });
    await executeExperiment(orgId, created.id);

    const reproduction = await reproduceExperiment(orgId, created.id);
    expect(reproduction.reproduction_status).toBe('DATASET_VERSION_CHANGED');
    expect(reproduction.reproducible).toBe(false);
  });

  it('fails when experiment is not in completed status', async () => {
    const orgId = makeUniqueOrg();
    const created = await createExperiment(orgId, USER_ID, {
      title: 'PM2.5 persistence vs climatology',
      researchQuestion: 'Does persistence outperform climatology for PM2.5?',
      hypothesis: 'Persistence will have lower MAE than climatology',
      taskType: 'forecast_benchmark',
      targetVariable: 'target',
      datasetVersion: 'real_labeled',
      datasetHash: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
      inputFeatures: ['temperature'],
      candidateModels: ['persistence', 'climatology'],
      baselines: ['persistence', 'climatology'],
      validationProtocol: 'chronological',
      randomSeeds: [42],
    });
    const result = await reproduceExperiment(orgId, created.id);
    expect(result.error).toBe('Can only reproduce completed experiments');
  });

  it('fails when experiment does not exist', async () => {
    const orgId = makeUniqueOrg();
    const result = await reproduceExperiment(orgId, 'nonexistent-id');
    expect(result.error).toBe('Experiment not found');
  });
});