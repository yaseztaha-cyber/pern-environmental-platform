import type { EstimatedSensor } from './types';
import { round } from './types';
import { ALL_ESTIMATORS, ESTIMATOR_METADATA } from './metadata';
import type { EvidenceLevel, ValidationStatus } from './status';
import { evidenceGate, statusForEvidence } from './status';

/** Real sensor key each estimator predicts (enables honest cross-validation). */
export const ESTIMATE_REAL_KEY: Record<string, string> = {
  vco2: 'co2',
  vpm25: 'pm25',
  vdo: 'dO',
  vph: 'ph',
  vnh3: 'nh3',
  vtb: 'tb',
};

export interface ValidationSample {
  estimate: number;
  actual: number;
}

export interface ValidationResult {
  id: string;
  name: string;
  unit: string;
  n: number;
  /** Evidence-gate level derived from n (status.ts: <3 none, 3–29 exploratory, 30–99 preliminary, ≥100 candidate). */
  gate: EvidenceLevel;
  /** Honest validation status implied by the evidence count. */
  status: ValidationStatus;
  /**
   * Held-out metrics. NULL when n < 3 — no meaningful metric exists at that
   * evidence level and a fabricated 0 would be a lie. Metrics at n ≥ 3 are
   * exploratory diagnostics, never validation claims.
   */
  mae: number | null;
  rmse: number | null;
  mbe: number | null;
  r2: number | null;
  min: number | null;
  max: number | null;
  samples: ValidationSample[];
  /** Compatibility flag: true iff the evidence level licenses metrics. */
  sufficient: boolean;
}

/**
 * Mask-and-recompute validation: for each historical reading that contains
 * BOTH the estimator inputs and the real sensor value, mask the real sensor,
 * compute the estimate, and compare against the recorded value.
 *
 * Evidence semantics (status.ts gates):
 *  - n < 3   → metrics are NULL INSUFFICIENT_DATA (never fabricated zeros);
 *  - 3–29    → metrics reported EXPLORATORY (diagnostics only);
 *  - 30–99   → PRELIMINARY;
 *  - ≥ 100   → candidate for acceptance-gate evaluation (reward.ts).
 */
export function validateEstimates(
  readings: Array<Record<string, number>>,
): ValidationResult[] {
  const results: ValidationResult[] = [];

  for (const [id, realKey] of Object.entries(ESTIMATE_REAL_KEY)) {
    const meta = ESTIMATOR_METADATA.find(m => m.id === id);
    const samples: ValidationSample[] = [];

    for (const r of readings) {
      const actual = r[realKey];
      if (actual === undefined || actual === null || Number.isNaN(Number(actual))) continue;
      // Leakage re-check: the target key must be removed before the
      // estimator runs, so no direct/derivative path can see it.
      const stripped = { ...r };
      delete stripped[realKey];
      const est = ALL_ESTIMATORS.find(e => e(stripped)?.id === id);
      const estimate = est ? est(stripped) : null;
      if (!estimate || typeof estimate.value !== 'number') continue;
      samples.push({ estimate: estimate.value, actual: Number(actual) });
    }

    const gate = evidenceGate(samples.length);
    const status = statusForEvidence(samples.length);
    const name = meta?.name || id;
    const unit = meta?.unit || '';

    if (!gate.metricsMeaningful) {
      results.push({
        id, name, unit,
        n: samples.length, gate: gate.level, status,
        mae: null, rmse: null, mbe: null, r2: null, min: null, max: null,
        samples: [], sufficient: false,
      });
      continue;
    }

    // Metrics at this point are EXPLORATORY-or-better diagnostics. They are
    // computed on the masked pairs but must be displayed with their gate
    // level, never as a validated score.
    const estimates = samples.map(s => s.estimate);
    const actuals = samples.map(s => s.actual);
    const meanA = actuals.reduce((a, b) => a + b, 0) / samples.length;

    let mae = 0, rmse = 0, mbe = 0, ssRes = 0, ssTot = 0;
    for (let i = 0; i < samples.length; i++) {
      const err = estimates[i] - actuals[i];
      mae += Math.abs(err);
      rmse += err * err;
      mbe += err;
      ssRes += err * err;
      ssTot += (actuals[i] - meanA) ** 2;
    }
    mae /= samples.length;
    rmse = Math.sqrt(rmse / samples.length);
    mbe /= samples.length;
    const r2 = ssTot === 0 ? null : 1 - ssRes / ssTot;

    results.push({
      id, name, unit,
      n: samples.length, gate: gate.level, status,
      mae: round(mae, 3), rmse: round(rmse, 3), mbe: round(mbe, 3),
      r2: r2 === null ? null : round(Math.max(0, Math.min(1, r2)), 3),
      min: round(Math.min(...actuals), 2), max: round(Math.max(...actuals), 2),
      samples, sufficient: true,
    });
  }

  return results;
}

/** Quick helper to check whether any estimator has gate-sufficient evidence. */
export function hasValidatableEstimators(readings: Array<Record<string, number>>): boolean {
  return validateEstimates(readings).some(r => r.sufficient);
}
