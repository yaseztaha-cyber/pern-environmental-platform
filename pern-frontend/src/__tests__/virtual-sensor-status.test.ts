import { describe, it, expect } from 'vitest';
import {
  ALL_ESTIMATORS,
  ESTIMATOR_METADATA,
  STATUS_DOCUMENTATION,
  DECISION_DOCUMENTATION,
  HARD_REJECTION_REASONS,
  CATEGORY_DOCUMENTATION,
  ESTIMATOR_AUDIT,
  COMPOSITE_AUDIT,
  PUBLISHED_R2_ANCHORS,
  auditSummary,
  evidenceGate,
  statusForEvidence,
} from '../lib/virtual-sensor-estimators';

const EXPECTED_COMPOSITE_IDS = [
  'aqi', 'wqi', 'risk', 'thermal', 'indoor', 'corrosion', 'bod', 'agri', 'eutro', 'exposure',
];

describe('Evidence gates (n → metric justification)', () => {
  it('n < 3 (or unknown) → no metric, INSUFFICIENT_DATA', () => {
    for (const n of [null, undefined, NaN, -5, 0, 1, 2]) {
      const g = evidenceGate(n as number);
      expect(g.level).toBe('none');
      expect(g.metricsMeaningful).toBe(false);
      // A null/absent gate must NEVER license a numeric performance claim.
      expect(g.claimsAllowed).toMatch(/INSUFFICIENT_DATA|No metric/);
      expect(statusForEvidence(n as number | null | undefined)).toBe('INSUFFICIENT_DATA');
    }
  });

  it('3–29 → exploratory; metrics are diagnostics only', () => {
    for (const n of [3, 10, 29]) {
      const g = evidenceGate(n);
      expect(g.level).toBe('exploratory');
      expect(g.metricsMeaningful).toBe(true);
      expect(g.claimsAllowed).toMatch(/EXPLORATORY/);
      expect(statusForEvidence(n)).toBe('EXPLORATORY');
    }
  });

  it('30–99 → preliminary; never deployment proof', () => {
    for (const n of [30, 55, 99]) {
      expect(evidenceGate(n).level).toBe('preliminary');
      expect(statusForEvidence(n)).toBe('PRELIMINARY');
    }
  });

  it('n ≥ 100 → candidate evaluation only — NOT automatic VALIDATED', () => {
    for (const n of [100, 5000]) {
      expect(evidenceGate(n).level).toBe('candidate');
      // VALIDATED requires the reward.ts acceptance gates, not n alone.
      expect(statusForEvidence(n)).toBe('EXPLORATORY');
      expect(statusForEvidence(n)).not.toBe('VALIDATED');
    }
  });

  it('gates can only be tightened, not secretly lowered (documented contract)', () => {
    // Contract check: the gate function must remain monotone in n.
    const seq = [0, 2, 3, 29, 30, 99, 100].map(n => evidenceGate(n).level);
    expect(seq).toEqual(['none', 'none', 'exploratory', 'exploratory', 'preliminary', 'preliminary', 'candidate']);
  });
});

describe('Audit integrity (registry sync)', () => {
  it('EXACTLY 21 estimator audit entries, ids identical to the estimator registry/metadata', () => {
    expect(Object.keys(ESTIMATOR_AUDIT).length).toBe(21);
    const auditIds = Object.keys(ESTIMATOR_AUDIT).sort();
    const metaIds = ESTIMATOR_METADATA.map(m => m.id).sort();
    expect(auditIds).toEqual(metaIds);
    expect(new Set(auditIds).size).toBe(21);
  });

  it('EXACTLY 10 composite audit entries for the composite layer', () => {
    expect(Object.keys(COMPOSITE_AUDIT).length).toBe(10);
    expect(Object.keys(COMPOSITE_AUDIT).sort()).toEqual([...EXPECTED_COMPOSITE_IDS].sort());
  });

  it('runtime estimator count reconciles with metadata (no invented totals)', () => {
    expect(ALL_ESTIMATORS.length).toBe(21);
    expect(ESTIMATOR_METADATA.length).toBe(21);
    // Full estimator-input readings → 19 emitted (vph + vtb are DISABLED).
    const readings = { tmp: 25, hum: 50, mq: 0.3, light: 20000, wT: 20, ph: 7.2, tds: 200 };
    const emitted = ALL_ESTIMATORS.map(est => est(readings)?.id).filter(Boolean);
    expect(emitted.length).toBe(19);
    expect(emitted).not.toContain('vph');
    expect(emitted).not.toContain('vtb');
  });

  it('every audit entry is fully documented and uses documented enums', () => {
    for (const entry of Object.values(ESTIMATOR_AUDIT)) {
      expect(entry.formulaBasis.length).toBeGreaterThan(0);
      expect(entry.inputs.length).toBeGreaterThan(0);
      expect(entry.evidenceAvailability.length).toBeGreaterThan(0);
      expect(CATEGORY_DOCUMENTATION[entry.category]).toBeDefined();
      expect(DECISION_DOCUMENTATION[entry.recommendedAction]).toBeDefined();
      expect(STATUS_DOCUMENTATION[entry.currentStatus]).toBeDefined();
      expect(entry.tier).toBeGreaterThanOrEqual(0);
      expect(entry.tier).toBeLessThanOrEqual(4);
    }
    for (const entry of Object.values(COMPOSITE_AUDIT)) {
      expect(entry.formulaBasis.length).toBeGreaterThan(0);
      expect(entry.inputs.length).toBeGreaterThan(0);
      expect(entry.evidenceAvailability.length).toBeGreaterThan(0);
      expect(CATEGORY_DOCUMENTATION[entry.category]).toBeDefined();
      expect(DECISION_DOCUMENTATION[entry.recommendedAction]).toBeDefined();
      expect(STATUS_DOCUMENTATION[entry.currentStatus]).toBeDefined();
    }
  });

  it('audit tier distribution matches the estimator tiers', () => {
    const byTier = Object.values(ESTIMATOR_AUDIT).reduce((m, e) => {
      m[e.tier] = (m[e.tier] || 0) + 1;
      return m;
    }, {} as Record<number, number>);
    expect(byTier).toEqual({ 1: 8, 2: 5, 3: 4, 4: 4 });
    expect(Object.values(ESTIMATOR_AUDIT).every(e => e.tier > 0)).toBe(true);
    expect(Object.values(COMPOSITE_AUDIT).length).toBe(10); // composite layer = tier-0 semantics
  });

  it('disabled estimators carry the UNSUPPORTED_INPUTS decision + status', () => {
    for (const id of ['vph', 'vtb']) {
      const entry = ESTIMATOR_AUDIT[id];
      expect(entry.recommendedAction).toBe('UNSUPPORTED_INPUTS');
      expect(entry.currentStatus).toBe('UNSUPPORTED_INPUTS');
      expect(entry.correctionsApplied.join(' ')).toMatch(/disabled|returns null/i);
    }
  });
});

describe('Published R² anchors are illustrative, never local validation', () => {
  it('all 21 anchors exist, basis is project-defined, values are plausible 0–1', () => {
    const anchorIds = Object.keys(PUBLISHED_R2_ANCHORS).sort();
    expect(anchorIds.length).toBe(21);
    expect(anchorIds).toEqual(ESTIMATOR_METADATA.map(m => m.id).sort());
    for (const a of Object.values(PUBLISHED_R2_ANCHORS)) {
      expect(a.basis).toBe('project-defined');
      if (a.value !== null) {
        expect(a.value).toBeGreaterThanOrEqual(0);
        expect(a.value).toBeLessThanOrEqual(1);
      }
      expect(a.note).toMatch(/never measured|Never measured/i);
    }
  });

  it('anchors stay in sync with metadata rSquared (single source of truth)', () => {
    for (const m of ESTIMATOR_METADATA) {
      expect(PUBLISHED_R2_ANCHORS[m.id].value).toBe(m.rSquared);
    }
  });

  it('anchor provenance note refuses local-validation claims', () => {
    // The note must forbid reading these as PERN-measured scores.
    expect(Object.values(PUBLISHED_R2_ANCHORS)[0].note).toMatch(/not a published peer measurement|Never measured against PERN/i);
  });
});

describe('auditSummary (dashboard source of truth)', () => {
  it('without evidence: 0/31 empirically validated; unsupported inputs = 2', () => {
    const s = auditSummary();
    expect(s.totalEstimators).toBe(21);
    expect(s.totalComposites).toBe(31 - 21);
    expect(s.empiricallyValidated).toBe(0);
    const statusTotal = Object.values(s.byStatus).reduce((a, b) => a + b, 0);
    expect(statusTotal).toBe(31);
    expect(s.byStatus['UNSUPPORTED_INPUTS']).toBe(2);
    expect(s.byStatus['VALIDATED']).toBeUndefined();
    const decisionTotal = Object.values(s.byDecision).reduce((a, b) => a + b, 0);
    expect(decisionTotal).toBe(31);
  });

  it('decision split: 19 KEEP_EXISTING, 10 EXPERIMENTAL_ONLY, 2 UNSUPPORTED_INPUTS', () => {
    const s = auditSummary();
    expect(s.byDecision['KEEP_EXISTING']).toBe(19);
    expect(s.byDecision['EXPERIMENTAL_ONLY']).toBe(10);
    expect(s.byDecision['UNSUPPORTED_INPUTS']).toBe(2);
  });

  it('paired evidence upgrades estimator statuses per the gates, never to VALIDATED', () => {
    const s = auditSummary({ vdo: 40, vhi: 3 });
    expect(s.byStatus['PRELIMINARY']).toBe(1); // vdo @ 40 pairs
    expect(s.byStatus['EXPLORATORY']).toBe(1);  // vhi @ 3 pairs
    expect(s.byStatus['INSUFFICIENT_DATA']).toBe(17); // remaining 17 estimators
    expect(s.byStatus['UNSUPPORTED_INPUTS']).toBe(2);
    expect(s.byStatus['UNVALIDATED']).toBe(10); // composite layer baseline
    expect(s.empiricallyValidated).toBe(0);
  });
});

describe('Documentation completeness', () => {
  it('every status and decision is documented; hard-rejection taxonomy intact', () => {
    const allStatuses = [
      'UNVALIDATED', 'EXPLORATORY', 'PRELIMINARY', 'VALIDATED',
      'INSUFFICIENT_DATA', 'UNSUPPORTED_INPUTS', 'STALE_MODEL', 'FAILED_VALIDATION',
    ];
    for (const s of allStatuses) {
      const doc = STATUS_DOCUMENTATION[s as keyof typeof STATUS_DOCUMENTATION];
      expect(doc).toBeDefined();
      expect(doc.meaning.length).toBeGreaterThan(10);
      expect(doc.entryCriteria.length).toBeGreaterThan(5);
      expect(doc.exitCriteria.length).toBeGreaterThan(5);
    }
    const allDecisions = [
      'KEEP_EXISTING', 'REPLACE_WITH_VALIDATED_MODEL', 'FORMULA_CORRECTION_REQUIRED',
      'EXPERIMENTAL_ONLY', 'INSUFFICIENT_DATA', 'UNSUPPORTED_INPUTS', 'DISABLE_UNSAFE_ESTIMATE',
    ];
    for (const d of allDecisions) {
      expect(DECISION_DOCUMENTATION[d as keyof typeof DECISION_DOCUMENTATION]).toBeDefined();
    }
    const reasons = HARD_REJECTION_REASONS.map(r => r.key);
    expect(reasons).toContain('DATA_LEAKAGE');
    expect(reasons).toContain('FABRICATED_TARGETS');
    expect(reasons).toContain('INVALID_PROVENANCE');
    expect(reasons).toContain('METRIC_TAMPERING');
  });

  it('category documentation covers all five classes A–E', () => {
    expect(Object.keys(CATEGORY_DOCUMENTATION).sort()).toEqual([
      'A_deterministic_formula',
      'B_empirical_estimation',
      'C_composite_index',
      'D_unsupported_proxy',
      'E_derived_value',
    ].sort());
  });
});
