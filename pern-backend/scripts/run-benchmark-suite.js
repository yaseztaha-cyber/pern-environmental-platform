#!/usr/bin/env node
/**
 * Internal benchmark suite runner (engineering tool, not user-facing).
 *
 * Runs the leakage-safe Python suite (pern-ai/app/ml/benchmark_suite.py) for
 * each dataset/family and persists the full evaluation into research_experiments.
 *
 * Usage:
 *   node scripts/run-benchmark-suite.js [--org demo-org] [--families temporal,spatial] [--datasets real_labeled,openaq_labeled]
 */

const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const research = require('../services/research-engine');

const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
}

const ORG = arg('org', 'demo-org');
const USER = 'benchmark-suite';
const DATASETS = arg('datasets', 'real_labeled,openaq_labeled').split(',');
const FAMILIES = arg('families', 'temporal,spatial').split(',');
const HORIZONS = arg('horizons', '1').split(',').map(Number);
const MODE = arg('mode', 'eval');

const AI_ROOT = path.join(__dirname, '..', '..', 'pern-ai');
const PY = process.env.PYTHON_BIN || 'python';
const LABELS = {
  temporal: 'temporal_forecast',
  spatial: 'spatial_generalization',
  reference: 'reference_holdout',
};

function fingerprint(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function runSuite(dataset, family, horizon = 1, mode = 'eval') {
  // `ablation` is a Python *mode*, not a family — pass it through the mode
  // argument and leave family unset (Python defaults to temporal).
  const pyFamily = family === 'ablation' ? 'temporal' : family;
  const pyMode = family === 'ablation' ? 'ablation' : mode;
  const out = execFileSync(PY, ['-m', 'app.ml.benchmark_suite', 'data', dataset, pyFamily, String(horizon), pyMode], {
    cwd: AI_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PYTHONPATH: AI_ROOT },
  });
  return JSON.parse(out);
}

function toResults(py, dataset, family, horizon = 1) {
  const models = py.models || {};
  const baselines = {};
  for (const [name, m] of Object.entries(models)) {
    if (m && typeof m.mae === 'number') {
      baselines[name] = {
        mae: m.mae, rmse: m.rmse, r2: m.r2, medae: m.medae,
        mase: m.mase, wape: m.wape, n_test: m.n_test,
      };
    }
  }
  const folds = Array.isArray(py.folds) ? py.folds : [];
  const totalTest = folds.reduce((s, f) => s + (f.n_test || 0), 0) || null;
  const lastTrain = folds.length ? folds[folds.length - 1].n_train : null;

  const limitations = {
    temporal_forecast:
      'Walk-forward validation across time-ordered folds; each fold trains only on earlier dates. ' +
      'One-step-ahead horizon. Persistence is a strong reference for this horizon. ' +
      'Not a deployment study and not evidence of real-world sensor accuracy.',
    spatial_generalization:
      'Leave-site-out validation: each held-out site is never seen during training for its fold. ' +
      'Training uses other sites up to the temporal cutoff. ' +
      'This measures cross-site transfer, not future performance at a new site after deployment.',
    reference_holdout:
      'Single chronological 80/20 holdout retained only for comparability with earlier methodology. ' +
      'Do not compare its metrics directly with walk-forward results.',
  }[LABELS[family] || 'reference_holdout'];

  return {
    status: 'completed',
    benchmark_type: family === 'ablation' ? 'feature_ablation' : (LABELS[family] || py.family),
    horizon_steps: py.horizon_steps || horizon,
    horizon_kind: py.horizon_kind || 'fixed',
    target_label: py.target_label,
    dataset_id: dataset,
    target_variable: py.target_variable,
    unit: py.unit,
    comparison: py.best_method ? { best_method: py.best_method, best_mae: py.best_mae } : null,
    split_info: { train_size: lastTrain, test_size: totalTest, split_ratio: 0.8 },
    baselines,
    series: py.series || null,
    folds: py.folds,
    sites: py.sites || null,
    uncertainty: py.uncertainty || { available: false },
    features: py.features,
    methodology_version: py.methodology_version,
    ablations: py.ablations || null,
    n_sites_total: py.n_sites_total || py.n_sites || null,
    n_sites_evaluated: py.n_sites_evaluated || (py.folds ? py.folds.length : null),
    partial: Boolean(py.partial),
    not_evaluable: Boolean(py.not_evaluable),
    predictions_available: Boolean(py.series && py.series.actual && py.series.actual.length),
    status_family: py.family,
    limitations_text: limitations,
    started_at: new Date().toISOString(),
    completed_at: new Date().toISOString(),
  };
}

(async () => {
  const created = [];
  for (const dataset of DATASETS) {
    const file = path.join(AI_ROOT, 'data', `${dataset}.csv`);
    if (!fs.existsSync(file)) {
      console.error(`[suite] missing dataset ${dataset}`);
      continue;
    }
    const fp = fingerprint(file);
    for (const family of FAMILIES) {
      const horizons = family === 'temporal' ? HORIZONS : [1];
      for (const horizon of horizons) {
      const tag = family === 'temporal' ? `${family} h${horizon}` : family;
      process.stdout.write(`[suite] ${dataset} / ${tag} ... `);
      try {
        const py = runSuite(dataset, family, horizon, MODE);
        if (py.not_evaluable) {
          console.log(`NOT_EVALUABLE (${py.reason})`);
          continue;
        }
        const results = toResults(py, dataset, family, horizon);
        const id = 'bench-' + crypto.randomBytes(4).toString('hex');
        await research.persistBenchmarkRun(ORG, USER, id, results, {
          benchmarkType: results.benchmark_type,
          datasetId: dataset,
          targetVariable: py.target_variable,
          datasetFingerprint: fp,
          splitPolicy: py.split_policy,
          candidates: Object.keys(py.models || {}),
          baselines: ['persistence', 'climatology', 'seasonal_naive'],
          extra: {
            methodology_version: py.methodology_version,
    ablations: py.ablations || null,
            engine_version: py.engine_version,
            seed: py.seed,
            unit: py.unit,
            folds: (results.folds || []).map(f => ({ fold: f.fold, train: f.train_period, eval: f.evaluation_period, n_train: f.n_train, n_test: f.n_test })),
            feature_definitions: py.features,
            uncertainty: py.uncertainty,
            target_label: py.target_label,
          },
        });
        created.push({ id, dataset, family: results.benchmark_type, horizon, best: py.best_method, mae: py.best_mae, folds: (py.folds || []).length });
        console.log(`OK ${id} best=${py.best_method} mae=${py.best_mae}`);
      } catch (err) {
        console.log(`ERROR ${err.message}`);
      }
      }
    }
  }
  console.log(JSON.stringify({ org: ORG, created }, null, 2));
  process.exit(0);
})();
