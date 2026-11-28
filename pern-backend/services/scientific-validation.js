/**
 * Node-side client for the Python scientific validation service.
 * Calls PERN_AI_URL (default http://localhost:8000) with timeouts + retries.
 * Never fabricates a validation result: on failure returns { status: 'pending_validation' }.
 */
const logger = require('../utils/logger');

const AI_URL = process.env.PERN_AI_URL || 'http://localhost:8000';
const TIMEOUT_MS = 3000;
const MAX_RETRIES = 2;

async function callPython(path, body) {
  let lastErr = null;
  for (let i = 0; i <= MAX_RETRIES; i++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${AI_URL}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      clearTimeout(t);
      lastErr = e;
      if (i < MAX_RETRIES) await new Promise(r => setTimeout(r, 100 * (i + 1)));
    }
  }
  logger.warn('[SciVal] Python service unavailable', { path, error: lastErr && lastErr.message });
  return null;
}

async function validateObservation(obs) {
  const r = await callPython('/v1/validate', {
    sensor_id: obs.sensor_id,
    raw: obs.raw,
    converted: obs.converted,
    ts_valid: obs.ts_valid !== false,
    stale: !!obs.stale,
    calib_status: obs.calib_status || 'uncalibrated',
    provenance: obs.provenance || 'unknown',
    ts_future: !!obs.ts_future,
    duplicate: !!obs.duplicate,
  });
  if (!r) return { status: 'pending_validation', flags: ['python_service_unavailable'], version: 'pern-dq-1.0' };
  return r;
}

async function computeAqi(pollutants) {
  const r = await callPython('/v1/aqi', { pollutants });
  if (!r) return { overall_aqi: null, quality_flags: ['python_service_unavailable'] };
  return r;
}

async function computeHeatIndex(temp_c, rh) {
  const r = await callPython('/v1/heat-index', { temp_c, rh });
  if (!r) return { value_c: null, quality_flags: ['python_service_unavailable'] };
  return r;
}

async function benchmarkForecast(datasetId, splitRatio) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${AI_URL}/v1/benchmark/forecast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataset_id: datasetId, split_ratio: splitRatio }),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    clearTimeout(t);
    return { status: 'pending_validation', error: e.message };
  }
}

async function listDatasets() {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(`${AI_URL}/v1/datasets`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    clearTimeout(t);
    return null;
  }
}

module.exports = { validateObservation, computeAqi, computeHeatIndex, callPython, benchmarkForecast, listDatasets };
