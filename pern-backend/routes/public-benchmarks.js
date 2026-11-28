/**
 * Public Benchmark Results API (read-only, unauthenticated).
 *
 * Exposes ONLY benchmark runs that were explicitly published
 * (research_experiments.is_published = TRUE) and completed successfully.
 *
 * This router deliberately:
 *  - never accepts writes,
 *  - never starts a benchmark job,
 *  - never returns organization ids, authors, or unpublished runs,
 *  - does not bypass authorization for /api/research (private research).
 */

const express = require('express');
const router = express.Router();
const research = require('../services/research-engine');
const logger = require('../utils/logger');

// GET /api/public/benchmarks?dataset_id=&target_variable=&benchmark_type=&search=&limit=&offset=
router.get('/benchmarks', async (req, res) => {
  try {
    const runs = await research.listPublishedBenchmarks({
      dataset_id: req.query.dataset_id,
      target_variable: req.query.target_variable,
      benchmark_type: req.query.benchmark_type,
      search: req.query.search,
      limit: req.query.limit,
      offset: req.query.offset,
    });
    res.set('Cache-Control', 'public, max-age=60');
    res.json(runs);
  } catch (err) {
    logger.error('[PublicBenchmarks] list failed', { error: err.message });
    res.status(500).json({ error: 'Unable to load published benchmark results' });
  }
});

// GET /api/public/benchmarks/:id
router.get('/benchmarks/:id', async (req, res) => {
  try {
    const run = await research.getPublishedBenchmark(req.params.id);
    if (!run) {
      return res.status(404).json({ error: 'Published benchmark result not found' });
    }
    res.set('Cache-Control', 'public, max-age=60');
    res.json(run);
  } catch (err) {
    logger.error('[PublicBenchmarks] get failed', { error: err.message });
    res.status(500).json({ error: 'Unable to load published benchmark result' });
  }
});

module.exports = router;
