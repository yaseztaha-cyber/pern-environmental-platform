/**
 * Reward-and-penalty candidate scoring + acceptance gates. reward-v1.0.0 (2026-10-27)
 *
 * Supervised-model-selection framework — NOT reinforcement learning. There is
 * no sequential decision environment, actions, or environment feedback in this
 * system; candidates are regression/estimation models scored against a
 * baseline on the same masked paired samples.
 *
 * Design contract:
 *  - Metrics are normalized as RELATIVE improvements vs the baseline computed
 *    over the SAME paired samples, so units (ppm, µg/m³, °C…) cancel.
 *  - Reward points are for verified held-out improvement; penalty points for
 *    regressions, fragility, and unsupported behavior.
 *  - Data leakage / fabricated targets / invalid provenance are HARD
 *    rejections — they can never be offset by a high score.
 *  - Reward score never authorizes deployment alone; acceptance gates apply.
 *  - The composite score is a ranking signal, not a probability of correctness.
 *  - This module is deterministic: same inputs → same outputs.
 */

import type { SelectionDecision, EvidenceGate } from './status';
import { evidenceGate } from './status';

export const REWARD_CONFIG_VERSION = 'reward-v1.0.0';

export interface RewardWeights {
  /** Positive weights (points per unit of relative improvement, ×100 scaled). */
  maeImprovement: number;
  rmseImprovement: number;
  biasImprovement: number;
  foldConsistency: number;
  inputCoverage: number;
  /** Penalty weights (points subtracted per unit of relative regression). */
  maeRegression: number;
  rmseRegression: number;
  biasRegression: number;
  missingRate: number;
  noiseSensitivity: number;
  complexity: number;
  miscalibration: number;
  constraintViolation: number; // points per violation event
}

/**
 * Initial weights (v1.0.0 rationale):
 *  - MAE is the primary climate/env-science metric (Willmott 2005 favors MAE
 *    over RMSE when outliers would dominate); normalized to 1.0.
 *  - RMSE 0.6, |bias| 0.5: secondary — a candidate that only wins by RMSE
 *    without MAE gain is suspicious of outlier-chasing.
 *  - Fold consistency 0.6: improvements must hold across rolling-origin folds.
 *  - Missing/failure-rate 0.4: an estimator that often fails to emit is worse
 *    than its score suggests.
 *  - Complexity 0.4 points per doubling of free parameters vs baseline: a
 *    candidate must EARN its extra complexity.
 *  - Constraint-violation penalty is per event (never averaged away).
 * Weights are project-defined engineering choices, recorded here as the
 * frozen configuration; changing them requires a new config version.
 */
export const DEFAULT_REWARD_WEIGHTS: RewardWeights = {
  maeImprovement: 1.0,
  rmseImprovement: 0.6,
  biasImprovement: 0.5,
  foldConsistency: 0.6,
  inputCoverage: 0.3,
  maeRegression: 1.2,
  rmseRegression: 0.7,
  biasRegression: 0.6,
  missingRate: 0.4,
  noiseSensitivity: 0.5,
  complexity: 0.4,
  miscalibration: 0.7,
  constraintViolation: 10,
};

export interface CandidateMetrics {
  /** Valid paired samples used for these metrics. */
  n: number;
  mae: number;
  rmse: number;
  /** Mean bias error (signed). */
  mbe?: number;
  /** Physical-domain violations observed on this candidate (count). */
  constraintViolations?: number;
  /** Fraction of evaluation rows where the candidate returned no value. */
  missingRate?: number;
  /** Mean of per-fold MAEs (evaluated per rolling-origin fold). */
  foldMaes?: number[];
  /** Input coverage 0–1 required by the candidate (fraction of rows usable). */
  inputCoverage?: number;
  /** Approximate free-parameter count (for complexity penalty). */
  parameters?: number;
  /** Calibration gap |nominal − empirical| for any interval claim. */
  calibrationGap?: number | null;
  /** Fraction of inputs perturbed by 1 % that moved the output > 5 % (fragility). */
  noiseSensitivity?: number;
}

export interface HardRejection {
  reason: 'DATA_LEAKAGE' | 'FABRICATED_TARGETS' | 'INVALID_PROVENANCE' | 'METRIC_TAMPERING';
  detail: string;
}

export interface RewardComponent {
  key: string;
  label: string;
  /** Signed delta of the underlying metric (candidate − baseline; negative = better for errors). */
  delta: number | null;
  /** Points contributed to the composite score (positive reward, negative penalty). */
  points: number;
  weight: number;
  explanation: string;
}

export interface RewardScore {
  configVersion: string;
  /** Composite ranking score. Higher is better. NOT a probability. */
  score: number;
  components: RewardComponent[];
  hardRejections: HardRejection[];
  evidence: EvidenceGate;
  pareto: { dominates: boolean; dominatedBy: boolean };
}

export interface BaselineMetrics {
  mae: number;
  rmse: number;
  mbe?: number;
  parameters?: number;
  missingRate?: number;
  foldMaes?: number[];
}

const MEAN = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const STD = (xs: number[]): number => {
  if (xs.length < 2) return 0;
  const m = MEAN(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1));
};
const SAFE_DIV = (a: number, b: number): number | null => (Number.isFinite(a) && Number.isFinite(b) && b > 0 ? a / b : null);

/**
 * Pareto comparison over the dominance keys. A candidate dominates when it is
 * no-worse on every key and strictly better on at least one (all keys are
 * "lower is better").
 */
export function paretoCompare(
  candidate: { mae: number; rmse: number; mbe?: number; missingRate?: number; constraintViolations?: number },
  baseline: { mae: number; rmse: number; mbe?: number; missingRate?: number; constraintViolations?: number },
): { dominates: boolean; dominatedBy: boolean } {
  const keyOf = (m: { mae: number; rmse: number; mbe?: number; missingRate?: number; constraintViolations?: number }): number[] => [
    m.mae, m.rmse,
    Math.abs(m.mbe ?? 0),
    m.missingRate ?? 0,
    m.constraintViolations ?? 0,
  ];
  const c = keyOf(candidate);
  const b = keyOf(baseline);
  let worse = false, better = false;
  for (let i = 0; i < c.length; i++) {
    const cv = c[i] ?? Number.POSITIVE_INFINITY;
    const bv = b[i] ?? Number.POSITIVE_INFINITY;
    if (cv > bv + 1e-12) worse = true;
    if (cv < bv - 1e-12) better = true;
  }
  return { dominates: better && !worse, dominatedBy: worse && !better };
}

/** Compute the transparent reward/penalty score of one candidate vs its baseline. */
export function scoreCandidate(
  candidate: CandidateMetrics,
  baseline: BaselineMetrics,
  flags?: { hardRejections?: HardRejection[] },
  weights: RewardWeights = DEFAULT_REWARD_WEIGHTS,
): RewardScore {
  const components: RewardComponent[] = [];
  const hardRejections = [...(flags?.hardRejections ?? [])];
  const evidence = evidenceGate(candidate.n);

  // Positive relative improvements (negative deltas are gains for error metrics)
  const rel = (base: number | undefined, cand: number | undefined, lowerIsBetter: boolean): number | null => {
    if (base === undefined || cand === undefined) return null;
    const d = lowerIsBetter ? cand - base : cand - base;
    const denom = Math.abs(base) > 1e-12 ? Math.abs(base) : null;
    return denom === null ? d : d / denom;
  };
  const relMae = rel(baseline.mae, candidate.mae, true);
  const relRmse = rel(baseline.rmse, candidate.rmse, true);
  const relMbe = rel(baseline.mbe ?? 0, candidate.mbe ?? 0, true);

  if (relMae !== null) {
    const points = -relMae * weights.maeImprovement * 100;
    components.push({
      key: 'mae', label: 'MAE vs baseline', delta: candidate.mae - baseline.mae,
      points: Math.round(points * 1000) / 1000, weight: weights.maeImprovement,
      explanation: relMae <= 0 ? `Held-out MAE improved ${((-relMae) * 100).toFixed(1)} %` : `Held-out MAE regressed ${(relMae * 100).toFixed(1)} %`,
    });
  }
  if (relRmse !== null) {
    const points = -relRmse * weights.rmseImprovement * 100;
    components.push({
      key: 'rmse', label: 'RMSE vs baseline', delta: candidate.rmse - baseline.rmse,
      points: Math.round(points * 1000) / 1000, weight: weights.rmseImprovement,
      explanation: relRmse <= 0 ? `RMSE improved ${((-relRmse) * 100).toFixed(1)} %` : `RMSE regressed ${(relRmse * 100).toFixed(1)} %`,
    });
  }
  if (relMbe !== null) {
    const points = -relMbe * weights.biasImprovement * 100;
    components.push({
      key: 'bias', label: 'Mean bias vs baseline', delta: (candidate.mbe ?? 0) - (baseline.mbe ?? 0),
      points: Math.round(points * 1000) / 1000, weight: weights.biasImprovement,
      explanation: relMbe <= 0 ? 'Systematic bias reduced' : 'Systematic bias increased',
    });
  }

  // Fold consistency: prefer candidates whose across-fold MAE spread shrinks
  if (candidate.foldMaes && baseline.foldMaes && candidate.foldMaes.length > 1 && baseline.foldMaes.length > 1) {
    const cvC = STD(candidate.foldMaes) / Math.max(1e-12, MEAN(candidate.foldMaes));
    const cvB = STD(baseline.foldMaes) / Math.max(1e-12, MEAN(baseline.foldMaes));
    const points = (cvB - cvC) * weights.foldConsistency * 100;
    components.push({
      key: 'foldConsistency', label: 'Fold-MAE consistency', delta: cvC - cvB,
      points: Math.round(points * 1000) / 1000, weight: weights.foldConsistency,
      explanation: points >= 0 ? 'More consistent across folds' : 'Less consistent across folds',
    });
  }

  // Input coverage (fewer required inputs = applicable to more devices)
  if (candidate.inputCoverage !== undefined) {
    const points = candidate.inputCoverage * weights.inputCoverage * 100;
    components.push({
      key: 'coverage', label: 'Input coverage', delta: candidate.inputCoverage,
      points: Math.round(points * 1000) / 1000, weight: weights.inputCoverage,
      explanation: `${Math.round(candidate.inputCoverage * 100)} % of rows usable`,
    });
  }

  // Penalties
  if (candidate.missingRate !== undefined) {
    const baseMissing = baseline.missingRate ?? 0;
    const delta = candidate.missingRate - baseMissing;
    const points = candidate.missingRate * 100 * weights.missingRate + (delta > 0 ? delta * 100 * weights.missingRate : 0);
    components.push({
      key: 'missing', label: 'Missing-output rate', delta,
      points: -Math.round(points * 1000) / 1000, weight: weights.missingRate,
      explanation: `${(candidate.missingRate * 100).toFixed(1)} % of rows produced no estimate`,
    });
  }
  if (candidate.constraintViolations && candidate.constraintViolations > 0) {
    const points = candidate.constraintViolations * weights.constraintViolation;
    components.push({
      key: 'constraints', label: 'Physical-constraint violations', delta: candidate.constraintViolations,
      points: -points, weight: weights.constraintViolation,
      explanation: `${candidate.constraintViolations} impossible/out-of-domain value(s) emitted`,
    });
  }
  if (candidate.noiseSensitivity !== undefined && candidate.noiseSensitivity > 0) {
    const points = candidate.noiseSensitivity * weights.noiseSensitivity * 100;
    components.push({
      key: 'noise', label: 'Noise sensitivity', delta: candidate.noiseSensitivity,
      points: -Math.round(points * 1000) / 1000, weight: weights.noiseSensitivity,
      explanation: `${Math.round(candidate.noiseSensitivity * 100)} % of inputs fragile to 1 % noise`,
    });
  }
  if (candidate.calibrationGap != null && Math.abs(candidate.calibrationGap) > 0.05) {
    const points = Math.abs(candidate.calibrationGap) * weights.miscalibration * 100;
    components.push({
      key: 'calibration', label: 'Miscalibration', delta: candidate.calibrationGap,
      points: -Math.round(points * 1000) / 1000, weight: weights.miscalibration,
      explanation: `Interval coverage off by ${(candidate.calibrationGap * 100).toFixed(1)} pts (> 5 pt miscalibration flag)`,
    });
  }
  if (candidate.parameters !== undefined && baseline.parameters !== undefined && candidate.parameters > baseline.parameters) {
    const points = Math.log2(candidate.parameters / baseline.parameters) * weights.complexity;
    components.push({
      key: 'complexity', label: 'Added complexity', delta: candidate.parameters - baseline.parameters,
      points: -Math.round(points * 1000) / 1000, weight: weights.complexity,
      explanation: `${(candidate.parameters / baseline.parameters).toFixed(1)}× parameters vs baseline — must be earned by performance`,
    });
  }

  const score = Math.round(components.reduce((s, c) => s + c.points, 0) * 1000) / 1000;
  const pareto = paretoCompare(
    { mae: candidate.mae, rmse: candidate.rmse, mbe: candidate.mbe, missingRate: candidate.missingRate, constraintViolations: candidate.constraintViolations },
    { mae: baseline.mae, rmse: baseline.rmse, mbe: baseline.mbe, missingRate: baseline.missingRate },
  );
  return { configVersion: REWARD_CONFIG_VERSION, score, components, hardRejections, evidence, pareto };
}

// ── Acceptance gates ───────────────────────────────────────────────────────

export interface AcceptanceGateConfig {
  /** Minimum relative held-out MAE improvement vs baseline to authorize replacement. */
  minRelativeMaeImprovement: number;
  /** Candidate's held-out RMSE may not exceed baseline RMSE by this fraction. */
  maxRelativeRmseRegression: number;
  /** |bias| may not exceed baseline |bias| beyond this fraction. */
  maxRelativeBiasRegression: number;
  /** Absolute zero-tolerance for physical-impossible values. */
  maxConstraintViolations: number;
  /** Amount of paired evidence required before replacement (gate level). */
  minEvidenceLevel: 'preliminary' | 'candidate';
  /** Missing-output ceiling. */
  maxMissingRate: number;
}

/**
 * Gates v1.0.0 — deliberately conservative. 10 % MAE improvement with NO
 * RMSE/bias regression, on ≥ preliminary evidence (30+ pairs), zero
 * constraint violations, missing outputs < 5 %.
 */
export const DEFAULT_ACCEPTANCE_GATES: AcceptanceGateConfig = {
  minRelativeMaeImprovement: 0.10,
  maxRelativeRmseRegression: 0.05,
  maxRelativeBiasRegression: 0.05,
  maxConstraintViolations: 0,
  minEvidenceLevel: 'preliminary',
  maxMissingRate: 0.05,
};

export interface GateOutcome {
  decision: SelectionDecision;
  passed: boolean;
  rationale: string[];
  failures: string[];
}

const GATE_RANK: Record<string, number> = { none: 0, exploratory: 1, preliminary: 2, candidate: 3 };

/**
 * Apply acceptance gates to a scored candidate. Gates, not reward size,
 * authorize deployment. A candidate that fails one gate is not deployed,
 * regardless of how large its other rewards are.
 */
export function gateDecision(
  scored: RewardScore,
  candidate: CandidateMetrics,
  baseline: BaselineMetrics,
  gates: AcceptanceGateConfig = DEFAULT_ACCEPTANCE_GATES,
): GateOutcome {
  const rationale: string[] = [];
  const failures: string[] = [];

  if (scored.hardRejections.length > 0) {
    for (const r of scored.hardRejections) {
      failures.push(`HARD REJECTION ${r.reason}: ${r.detail}`);
    }
    rationale.push('Leakage/provenance violations are hard rejections — score cannot offset them.');
    return { decision: 'KEEP_EXISTING', passed: false, rationale, failures };
  }

  const evidenceOk = GATE_RANK[scored.evidence.level] >= GATE_RANK[gates.minEvidenceLevel];
  if (!evidenceOk) {
    failures.push(`Evidence gate: ${scored.evidence.level} < required ${gates.minEvidenceLevel} (n=${candidate.n}); ${scored.evidence.rule}`);
  } else {
    rationale.push(`Evidence level ${scored.evidence.level} (n=${candidate.n}) meets the ${gates.minEvidenceLevel} requirement.`);
  }

  const relMae = (candidate.mae - baseline.mae) / (Math.abs(baseline.mae) > 1e-12 ? Math.abs(baseline.mae) : 1);
  const relRmse = (candidate.rmse - baseline.rmse) / (Math.abs(baseline.rmse) > 1e-12 ? Math.abs(baseline.rmse) : 1);
  const relMbe = ((candidate.mbe ?? 0) - (baseline.mbe ?? 0)) / (Math.max(1e-12, Math.abs(baseline.mbe ?? 0)));

  if (relMae < -gates.minRelativeMaeImprovement && relRmse <= gates.maxRelativeRmseRegression) {
    rationale.push(`MAE improvement ${(-(relMae * 100)).toFixed(1)} % ≥ ${gates.minRelativeMaeImprovement * 100} %.`);
  } else {
    const why = relRmse > gates.maxRelativeRmseRegression
      ? `accompanied by RMSE regression ${+(relRmse * 100).toFixed(1)} % > allowed ${gates.maxRelativeRmseRegression * 100} %`
      : `MAE improvement ${(-(relMae * 100)).toFixed(1)} % < required ${gates.minRelativeMaeImprovement * 100} %`;
    failures.push(`Improvement gate failed: ${why}.`);
  }

  if (relMbe > gates.maxRelativeBiasRegression) {
    failures.push(`Bias gate: |bias| regression ${((candidate.mbe ?? 0) - (baseline.mbe ?? 0)).toFixed(3)} exceeds ${gates.maxRelativeBiasRegression * 100} % of baseline bias.`);
  }

  if ((candidate.constraintViolations ?? 0) > gates.maxConstraintViolations) {
    failures.push(`Constraint gate: ${candidate.constraintViolations} physical-domain violation(s) > ${gates.maxConstraintViolations}.`);
  }

  if ((candidate.missingRate ?? 0) > gates.maxMissingRate) {
    failures.push(`Reliability gate: missing-output rate ${(((candidate.missingRate ?? 0)) * 100).toFixed(1)} % > ${gates.maxMissingRate * 100} %.`);
  }

  if (scored.pareto.dominatedBy) {
    failures.push('Pareto gate: candidate is strictly worse on at least one dominance key and better on none.');
  } else if (scored.pareto.dominates) {
    rationale.push('Pareto: candidate dominates baseline on error/bias/missingness/constraint keys.');
  }

  const passed = failures.length === 0;
  const decision: SelectionDecision = passed ? 'REPLACE_WITH_VALIDATED_MODEL' : 'KEEP_EXISTING';
  if (passed) rationale.push('All acceptance gates passed — candidate may replace the baseline.');
  else rationale.push(`${failures.length} gate failure(s) — existing implementation retained.`);
  return { decision, passed, rationale, failures };
}
