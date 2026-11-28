/**
 * Public benchmark results — publication and visibility rules.
 *
 * These tests do NOT execute any benchmark. They create ordinary experiment
 * records in memory, mark them completed/published, and assert the public
 * read contract.
 */

process.env.ENABLE_MEMORY_FALLBACK = 'true';

const connection = require('../models/connection');
connection.dbAvailable = false;
connection.isAvailable = () => false;

const research = require('../services/research-engine');

const ORG = 'org-publication-tests';
const USER = 'user-publication-tests';

async function createCompletedExperiment(title, target = 'target', dataset = 'real_labeled') {
  const { id } = await research.createExperiment(ORG, USER, {
    title,
    researchQuestion: 'Publication test fixture',
    taskType: 'benchmark',
    targetVariable: target,
    datasetVersion: dataset,
    baselines: ['persistence'],
    validationProtocol: 'chronological',
  });
  await research.updateExperimentStatus(ORG, id, 'completed', {
    comparison: { best_method: 'persistence', best_mae: 1.23 },
    split_info: { train_size: 10, test_size: 5, split_ratio: 0.8 },
  });
  return id;
}

describe('Public benchmark publication', () => {
  let publishedId;
  let privateId;

  beforeAll(async () => {
    publishedId = await createCompletedExperiment('Published fixture');
    privateId = await createCompletedExperiment('Private fixture');
    const res = await research.setBenchmarkPublished(ORG, publishedId, true, USER);
    expect(res.published).toBe(true);
  });

  it('lists only published benchmark runs', async () => {
    const runs = await research.listPublishedBenchmarks({});
    const ids = runs.map((r) => r.id);
    expect(ids).toContain(publishedId);
    expect(ids).not.toContain(privateId);
  });

  it('retrieves a published run by id', async () => {
    const run = await research.getPublishedBenchmark(publishedId);
    expect(run).not.toBeNull();
    expect(run.id).toBe(publishedId);
  });

  it('does not expose unpublished runs by id', async () => {
    const run = await research.getPublishedBenchmark(privateId);
    expect(run).toBeNull();
  });

  it('strips tenant information from the public payload', async () => {
    const run = await research.getPublishedBenchmark(publishedId);
    expect(run.org_id).toBeUndefined();
    expect(run.created_by).toBeUndefined();
    expect(run.approved_by).toBeUndefined();
  });

  it('excludes unpublished runs after unpublishing', async () => {
    await research.setBenchmarkPublished(ORG, publishedId, false, USER);
    const runs = await research.listPublishedBenchmarks({});
    expect(runs.map((r) => r.id)).not.toContain(publishedId);
    // restore for later assertions
    await research.setBenchmarkPublished(ORG, publishedId, true, USER);
  });

  it('refuses to publish a run that is not completed', async () => {
    const { id } = await research.createExperiment(ORG, USER, {
      title: 'Incomplete fixture',
      taskType: 'benchmark',
      targetVariable: 'target',
      datasetVersion: 'real_labeled',
    });
    const res = await research.setBenchmarkPublished(ORG, id, true, USER);
    expect(res.found).toBe(true);
    expect(res.published).toBe(false);
    expect(res.reason).toMatch(/completed/i);
    const pub = await research.getPublishedBenchmark(id);
    expect(pub).toBeNull();
  });

  it('returns null for an unknown id', async () => {
    const run = await research.getPublishedBenchmark('bench-does-not-exist');
    expect(run).toBeNull();
  });

  it('keeps private organization experiments out of the public list across orgs', async () => {
    const otherOrg = 'org-other-private';
    await research.createExperiment(otherOrg, USER, {
      title: 'Other org private',
      taskType: 'benchmark',
      targetVariable: 'pm25',
      datasetVersion: 'openaq_labeled',
    });
    const runs = await research.listPublishedBenchmarks({});
    expect(runs.every((r) => r.title !== 'Other org private')).toBe(true);
  });
});
