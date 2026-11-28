/**
 * Virtual-sensor validation status semantics. v1.0.0 (2026-10-27)
 *
 * Single source of truth for:
 *  - validation-status lifecycle and its documented meaning
 *  - evidence gates (how many paired samples justify which claims)
 *  - selection decisions (KEEP_EXISTING / REPLACE / EXPERIMENTAL / ...)
 *  - the machine-readable estimator audit table (categories A–E, targets,
 *    known defects, corrections applied, recommended action)
 *
 * Hard rule enforced by this module: a validation status is derived from
 * ACTUAL paired evidence. Published-literature numbers are anchors, never
 * local validation scores, and input-coverage numbers are never presented
 * as calibrated confidence.
 */

// ── Validation-status lifecycle ─────────────────────────────────────────────

export type ValidationStatus =
  | 'UNVALIDATED'
  | 'EXPLORATORY'
  | 'PRELIMINARY'
  | 'VALIDATED'
  | 'INSUFFICIENT_DATA'
  | 'UNSUPPORTED_INPUTS'
  | 'STALE_MODEL'
  | 'FAILED_VALIDATION';

export interface StatusDocumentation {
  meaning: string;
  entryCriteria: string;
  exitCriteria: string;
}

export const STATUS_DOCUMENTATION: Record<ValidationStatus, StatusDocumentation> = {
  UNVALIDATED: {
    meaning: 'Formula/software verified only. No empirical check against a physical reference has been performed.',
    entryCriteria: 'Default state for every estimator; formula may be documented and unit-anchored.',
    exitCriteria: 'Obtain ≥ 3 valid paired (estimate, reference) samples → EXPLORATORY; or prove inputs cannot identify the target → UNSUPPORTED_INPUTS.',
  },
  EXPLORATORY: {
    meaning: '3–29 paired samples. Metrics are diagnostics only — they must never be presented as validation evidence.',
    entryCriteria: '≥ 3 valid paired samples from non-simulated provenance.',
    exitCriteria: '≥ 30 paired samples with adequate diversity → PRELIMINARY.',
  },
  PRELIMINARY: {
    meaning: '30–99 paired samples. Subject to data-diversity and temporal-dependence review; model-selection evidence, not deployment evidence.',
    entryCriteria: '≥ 30 valid paired samples across ≥ 2 evaluation folds (or documented single-window caveat).',
    exitCriteria: '≥ 100 paired samples passing gate review → candidate for VALIDATED evaluation.',
  },
  VALIDATED: {
    meaning: 'Held-out empirical evaluation (≥ 100 paired samples) passed documented acceptance gates. The only status that supports "empirically validated" claims.',
    entryCriteria: '≥ 100 valid paired samples, leakage-checked, acceptance gates passed, benchmark artifact recorded.',
    exitCriteria: 'New data contradict performance, or inputs/provenance change → re-review; may regress to FAILED_VALIDATION / STALE_MODEL.',
  },
  INSUFFICIENT_DATA: {
    meaning: 'Fewer than 3 valid paired samples exist. No metric is computed; the estimator is unvalidated by construction.',
    entryCriteria: 'Mask-and-recompute evaluation found < 3 valid pairs (or no reference data at all).',
    exitCriteria: 'New reference data arrives → re-run gates based on actual n.',
  },
  UNSUPPORTED_INPUTS: {
    meaning: 'Available inputs cannot uniquely identify the target. The estimate is physically underdetermined regardless of how good its numbers look.',
    entryCriteria: 'Audio/physical reasoning: predictors are proxies that cannot identify the target (e.g., a gas-array response → a specific pollutant without co-location calibration).',
    exitCriteria: 'New measurement hardware or a defensible calibrated mapping (co-located reference study) is introduced.',
  },
  STALE_MODEL: {
    meaning: 'A previously accepted model/anchor no longer matches current conditions (input drift, domain drift, or anchor obsolescence) and must be re-evaluated before its numbers are trusted.',
    entryCriteria: 'Detection of input distribution or formula-domain changes vs the last accepted evaluation.',
    exitCriteria: 'Re-run evaluation on fresh reference data and re-apply acceptance gates.',
  },
  FAILED_VALIDATION: {
    meaning: 'Held-out evaluation was performed and the estimator did not meet the acceptance gates.',
    entryCriteria: '≥ gate-threshold paired samples exist and metrics/behavior fail the gates (not merely low n).',
    exitCriteria: 'A corrected model/anchor passes a fresh evaluation, or the status resolves to UNSUPPORTED_INPUTS/INSUFFICIENT_DATA if evidence was later found invalid.',
  },
};

// ── Evidence gates (mission triage rules — operational, not statistical guarantees) ──

export type EvidenceLevel = 'none' | 'exploratory' | 'preliminary' | 'candidate';

export interface EvidenceGate {
  level: EvidenceLevel;
  /** One-line, human-readable rule behind this level. */
  rule: string;
  /** Metrics meaningful at this level? (< 3 pairs → no meaningful metric.) */
  metricsMeaningful: boolean;
  /** Percentage-bearing claims allowed at this level. */
  claimsAllowed: string;
}

/**
 * Configurable evidence gates. Minimum thresholds can be widened but never
 * secretly lowered — a caller may only pass stricter bounds.
 */
export function evidenceGate(n: number | null | undefined): EvidenceGate {
  if (n === null || n === undefined || !Number.isFinite(n) || n < 3) {
    return {
      level: 'none',
      metricsMeaningful: false,
      claimsAllowed: 'No metric — label INSUFFICIENT_DATA (or UNVALIDATED when no reference data exists at all).',
      rule: 'n < 3 valid paired samples → do not compute a meaningful validation metric.',
    };
  }
  if (n < 30) {
    return {
      level: 'exploratory',
      metricsMeaningful: true,
      claimsAllowed: 'EXPLORATORY only — diagnostics never presented as validation.',
      rule: '3–29 paired samples → exploratory evidence only.',
    };
  }
  if (n < 100) {
    return {
      level: 'preliminary',
      metricsMeaningful: true,
      claimsAllowed: 'PRELIMINARY evidence — model-selection input, not deployment proof.',
      rule: '30–99 paired samples → preliminary evidence, subject to diversity/temporal review.',
    };
  }
  return {
    level: 'candidate',
    metricsMeaningful: true,
    claimsAllowed: 'Strong candidate for VALIDATED evaluation — still requires acceptance gates.',
    rule: 'n ≥ 100 paired samples → candidate for validated evaluation (not automatic proof).',
  };
}

/** Map a paired-sample count to the honest status it licenses. */
export function statusForEvidence(n: number | null | undefined): ValidationStatus {
  const g = evidenceGate(n);
  if (g.level === 'none') return 'INSUFFICIENT_DATA';
  if (g.level === 'exploratory') return 'EXPLORATORY';
  if (g.level === 'preliminary') return 'PRELIMINARY';
  return 'EXPLORATORY'; // n ≥ 100 licenses candidate evaluation, VALIDATED requires gates (see reward.ts)
}

// ── Selection decisions ─────────────────────────────────────────────────────

export type SelectionDecision =
  | 'KEEP_EXISTING'
  | 'REPLACE_WITH_VALIDATED_MODEL'
  | 'FORMULA_CORRECTION_REQUIRED'
  | 'EXPERIMENTAL_ONLY'
  | 'INSUFFICIENT_DATA'
  | 'UNSUPPORTED_INPUTS'
  | 'DISABLE_UNSAFE_ESTIMATE';

export const DECISION_DOCUMENTATION: Record<SelectionDecision, string> = {
  KEEP_EXISTING: 'Existing implementation is scientifically defensible (formula correct, domain-documented); no replacement evidence exists — or replacement failed its gates.',
  REPLACE_WITH_VALIDATED_MODEL: 'A candidate met every acceptance gate on held-out reference data and replaced the baseline.',
  FORMULA_CORRECTION_REQUIRED: 'A formula/label defect was identified; the corrected implementation supersedes it and the correction is recorded.',
  EXPERIMENTAL_ONLY: 'The estimate is a proxy; it is correct as far as documented but must be labeled experimental and must never support validated claims.',
  INSUFFICIENT_DATA: 'Reference data is insufficient to evaluate — nothing was replaced, and no performance claim is made.',
  UNSUPPORTED_INPUTS: 'Target is not identifiable from available inputs; the estimate is not supportable without new hardware or calibration.',
  DISABLE_UNSAFE_ESTIMATE: 'The estimate was deemed unsafe and is not emitted (physically invalid or actively misleading).',
};

export const HARD_REJECTION_REASONS: Array<{ key: string; description: string }> = [
  { key: 'DATA_LEAKAGE', description: 'Target information (direct, transformed, or derivative) reached the candidate inputs during evaluation.' },
  { key: 'FABRICATED_TARGETS', description: 'Target values invented, simulated, or generated rather than measured/defensibly computed references.' },
  { key: 'INVALID_PROVENANCE', description: 'Evaluation data provenance unverifiable or mislabeled (e.g., simulated samples treated as real observations).' },
  { key: 'METRIC_TAMPERING', description: 'Claims derived from a different fitness metric than the rank-selection metric.' },
];

// ── Categories (Phase 1 classification) ────────────────────────────────────

export type EstimatorCategory =
  | 'A_deterministic_formula'   // established deterministic physical calculation
  | 'B_empirical_estimation'    // empirical estimation needing true reference calibration
  | 'C_composite_index'         // formula-verified composite index/score
  | 'D_unsupported_proxy'       // proxy targets that available inputs cannot identify
  | 'E_derived_value';          // mathematical derivative validated as formula, no physical target

export const CATEGORY_DOCUMENTATION: Record<EstimatorCategory, string> = {
  A_deterministic_formula: 'Established deterministic calculation (e.g., psychrometrics). Keep the verified formula; do not replace with ML without reproducible held-out superiority.',
  B_empirical_estimation: 'Empirical estimation from related sensors; supervised regression only with genuine reference measurements.',
  C_composite_index: 'Composite index; verify formula, standard, units, thresholds and weighting, and its decision behavior — separate from any ML component.',
  D_unsupported_proxy: 'Physically underdetermined proxy; label experimental/unsupported and never present as accurate.',
  E_derived_value: 'Derived value with no direct physical target; validate against independent implementations/physical tests.',
};

// ── Audit table (source-derived, keyed by estimator id) ────────────────────

export interface PublishedR2Anchor {
  value: number | null;
  /** 'project-defined' — the number was defined in this codebase as an illustrative anchor for internal scoring, never measured here, and not traced to a published peer measurement. */
  basis: 'project-defined' | 'literature-reported' | 'none';
  note: string;
}

export interface EstimatorAuditEntry {
  id: string;
  name: string;
  tier: 0 | 1 | 2 | 3 | 4; // 0 = composite index layer
  category: EstimatorCategory;
  /** EstimatedQuantity: what this estimates. */
  target: string;
  targetUnit: string;
  /** Column in a reading record holding the real reference measurement, if any. */
  targetKey?: string;
  /** Input reading keys used. */
  inputs: string[];
  /** Formula provenance: standards/literature behind the equation itself. */
  formulaBasis: string;
  /** Documented known defects (pre-remediation). Mutated to history after fix. */
  knownDefects: string[];
  /** Corrections actually applied in this codebase (2026-10-27 pass). */
  correctionsApplied: string[];
  /** Availability of empirical/reference data for honest evaluation. */
  evidenceAvailability: string;
  /** Final recommended deployment action. */
  recommendedAction: SelectionDecision;
  /** Lifecycle status given today's evidence (loaded results may upgrade EXPLORATORY/PRELIMINARY). */
  currentStatus: ValidationStatus;
}

const R = (value: number | null, note = ''): PublishedR2Anchor => ({
  value,
  basis: 'project-defined',
  note: note || 'Defined in this codebase as an internal scoring anchor (["R²" field in metadata.ts]). Never measured against PERN reference data; not a published peer measurement.',
});

/** Illustrative anchors from metadata.ts, classified honestly. */
export const PUBLISHED_R2_ANCHORS: Record<string, PublishedR2Anchor> = {
  vdp: R(0.97), vhi: R(0.95), vvpd: R(0.93), vwbgt: R(0.92), vah: R(0.96),
  vat: R(0.94), vfp: R(0.95), vcb: R(0.91), vno2: R(0.65), vepd: R(0.76),
  vco2: R(0.68), vaqi: R(0.62), vpm25: R(0.58), vuv: R(0.74), vsolar: R(0.88),
  vet: R(0.85), vppfd: R(0.80), vdo: R(0.89), vph: R(0.72), vnh3: R(0.82), vtb: R(0.70),
};

export const ESTIMATOR_AUDIT: Record<string, EstimatorAuditEntry> = {
  // ── Tier 1 — thermal ────────────────────────────────────────────────────
  vdp: {
    id: 'vdp', name: 'Dew Point', tier: 1, category: 'A_deterministic_formula',
    target: 'Dew point temperature', targetUnit: '°C', targetKey: undefined,
    inputs: ['tmp', 'hum'], formulaBasis: 'Magnus formula (Alduchov & Eskridge 1996), constants a=17.27, b=237.7',
    knownDefects: ['Constants are the pre-A&E Magnus family; A&E recommend a=17.625, b=243.04 inside [-20..50]°C — small systematic difference, documented not swapped.'],
    correctionsApplied: [],
    evidenceAvailability: 'No co-located hygrometer reference exists in platform data; formula-level anchors only.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  vhi: {
    id: 'vhi', name: 'Heat Index', tier: 1, category: 'A_deterministic_formula',
    target: 'Heat index (apparent temp, shade)', targetUnit: '°C', targetKey: undefined,
    inputs: ['tmp', 'hum'], formulaBasis: 'Rothfusz (1990) regression in °F with NWS low-RH/high-RH adjustments; NWS rule HI=T below 80 °F',
    knownDefects: [],
    correctionsApplied: ['(pre-existing fix, R2) Proper °F conversion + NWS adjustments + 80 °F regime gate already applied before this pass.'],
    evidenceAvailability: 'Anchor fixtures vs independent Rothfusz implementation (frontend tests) — math, not field validation.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  vvpd: {
    id: 'vvpd', name: 'Vapor Pressure Deficit', tier: 1, category: 'A_deterministic_formula',
    target: 'VPD (leaf-to-air drying power)', targetUnit: 'kPa', targetKey: undefined,
    inputs: ['tmp', 'hum'], formulaBasis: 'FAO-56 saturation-vapor-pressure equation (es = 0.6108·exp(17.27T/(T+237.3)))',
    knownDefects: [],
    correctionsApplied: [],
    evidenceAvailability: 'Formula-level only; no leaf-mounted/psychrometer reference data.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  vwbgt: {
    id: 'vwbgt', name: 'WBGT (shade, est.)', tier: 1, category: 'A_deterministic_formula',
    target: 'WBGT (shade/indoor approximation)', targetUnit: '°C', targetKey: undefined,
    inputs: ['tmp', 'hum'], formulaBasis: 'Simplified WBGT: sWBGT = 0.567·Ta + 0.393·e_a + 3.94 (Australian Bureau of Meteorology approximation).',
    knownDefects: [
      'Originally mislabeled "Stull 2011" — Stull provides wet-bulb temperature, not this WBGT regression.',
      'No globe-term: sun-exposed WBGT NOT supported (ISO 7243 requires globe + natural wet bulb).',
    ],
    correctionsApplied: ['Renamed to "WBGT (shade, est.)"; citation re-attributed to the sWBGT approximation; sun-exposure domain restriction documented.'],
    evidenceAvailability: 'No globe thermometer or co-located WBGT meter data.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  vah: {
    id: 'vah', name: 'Absolute Humidity', tier: 1, category: 'A_deterministic_formula',
    target: 'Absolute humidity (vapor density)', targetUnit: 'g/m³', targetKey: undefined,
    inputs: ['tmp', 'hum'], formulaBasis: 'ρw = 2.1674·e_a/(273.15+T) with Magnus e_a (ASHRAE/Vaisala psychrometrics)',
    knownDefects: [],
    correctionsApplied: [],
    evidenceAvailability: 'Deterministic from its own inputs; independently recomputable (Category E-style check).',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  vat: {
    id: 'vat', name: 'Apparent Temp', tier: 1, category: 'A_deterministic_formula',
    target: 'Apparent temperature at zero wind', targetUnit: '°C', targetKey: undefined,
    inputs: ['tmp', 'hum'], formulaBasis: 'BOM/Steadman AT = Ta + 0.33·e_a − 0.70·ws − 4.00 with ws=0 (no anemometer) — wind term correctly omitted',
    knownDefects: ['Under-estimates cooling effect of wind; must not be presented as full Steadman AT.'],
    correctionsApplied: ['(pre-existing fix) The old -0.7·RHfrfraction misreading was already replaced with the wind=0 form before this pass.'],
    evidenceAvailability: 'Independent BOM recomputation anchors (frontend tests).',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  vfp: {
    id: 'vfp', name: 'Frost Point', tier: 1, category: 'A_deterministic_formula',
    target: 'Frost point (ice-phase saturation)', targetUnit: '°C', targetKey: undefined,
    inputs: ['tmp', 'hum'], formulaBasis: 'Ice-phase Magnus (a=21.874, b=265.5 — Vaisala humidity-formula family) inverted against RH over water',
    knownDefects: ['For air temperature above 0 °C the frost point has no governing ice surface; output only meaningful in the T ≤ 0 domain.'],
    correctionsApplied: [],
    evidenceAvailability: 'Formula-level domain analysis only; no reference hygrometer data.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  vcb: {
    id: 'vcb', name: 'Cloud Base', tier: 1, category: 'A_deterministic_formula',
    target: 'Cumulus cloud base via LCL approximation', targetUnit: 'm', targetKey: undefined,
    inputs: ['tmp', 'hum'], formulaBasis: 'Z_b ≈ 125·(T − Td) — ICAO 7488 dry-adiabat mixing-height approximation',
    knownDefects: ['Valid only for well-mixed convective boundary layers from surface data; not a measured ceiling.'],
    correctionsApplied: [],
    evidenceAvailability: 'No ceilometer data in platform.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },

  // ── Tier 2 — MQ-135 gas proxies (physically underdetermined) ─────────────
  vno2: {
    id: 'vno2', name: 'NO₂', tier: 2, category: 'D_unsupported_proxy',
    target: 'Nitrogen dioxide concentration', targetUnit: 'ppb', targetKey: undefined,
    inputs: ['mq', 'tmp', 'hum'], formulaBasis: 'MQ-135 broad-response linear rescaling with ad-hoc T/RH compensation',
    knownDefects: [
      'MQ-135 is a broad-response tin-dioxide element; NO₂ is NOT identifiable from it without co-location calibration.',
      'Ad-hoc multiplier factors (200 ppm·ppb scale, +12 % RH>75) have no measured basis.',
    ],
    correctionsApplied: [],
    evidenceAvailability: 'No co-located NO₂ instrument data (external/regional data candidates exist but not paired in-platform).',
    recommendedAction: 'EXPERIMENTAL_ONLY', currentStatus: 'UNVALIDATED',
  },
  vepd: {
    id: 'vepd', name: 'Pollution Density (proxy)', tier: 2, category: 'D_unsupported_proxy',
    target: 'Undefined composite "pollution density" (project-defined scale 0–5)', targetUnit: '', targetKey: undefined,
    inputs: ['mq', 'tmp', 'hum'], formulaBasis: 'Project-defined linear rescaling — no standard, no unit, no reference',
    knownDefects: ['Target not defined by any standard; scale is unit-less and unbenchmarked.'],
    correctionsApplied: ['Renamed to "Pollution Density (proxy)" to make the proxy nature explicit.'],
    evidenceAvailability: 'No reference target exists (none is defined).',
    recommendedAction: 'EXPERIMENTAL_ONLY', currentStatus: 'UNVALIDATED',
  },
  vco2: {
    id: 'vco2', name: 'CO₂', tier: 2, category: 'D_unsupported_proxy',
    target: 'Carbon dioxide concentration', targetUnit: 'ppm', targetKey: 'co2',
    inputs: ['mq', 'tmp', 'hum'], formulaBasis: 'MQ-135 → 380 + (MQ/1023)·4620 ppm linear map + T compensation',
    knownDefects: ['MQ-135 cross-sensitivity to CO₂ exists but uncalibrated linear mapping is not defensible as ppm accuracy; only meaningful as proxy when NDIR sensor absent.'],
    correctionsApplied: [],
    evidenceAvailability: 'co2 reference column may exist on devices with NDIR sensors → mask-and-recompute possible when paired rows exist.',
    recommendedAction: 'EXPERIMENTAL_ONLY', currentStatus: 'UNVALIDATED',
  },
  vaqi: {
    id: 'vaqi', name: 'AQI (est.)', tier: 2, category: 'D_unsupported_proxy',
    target: 'EPA-style AQI', targetUnit: '', targetKey: 'aqi',
    inputs: ['mq', 'tmp', 'hum'], formulaBasis: 'MQ/1023·500·T_factor — gas proxy onto the AQI scale (NOT the EPA calculation)',
    knownDefects: ['EPA AQI requires pollutant-specific breakpoint tables; a generic gas sensor cannot produce an official AQI. Category D example in the plan.'],
    correctionsApplied: [],
    evidenceAvailability: 'Real AQI is computed in lib/virtual-sensors.ts from actual pollutants (epaAQIMulti) — estimator remains a labeled proxy for gas-only devices.',
    recommendedAction: 'EXPERIMENTAL_ONLY', currentStatus: 'UNVALIDATED',
  },
  vpm25: {
    id: 'vpm25', name: 'PM2.5 (est.)', tier: 2, category: 'D_unsupported_proxy',
    target: 'PM2.5 mass concentration', targetUnit: 'µg/m³', targetKey: 'pm25',
    inputs: ['mq', 'hum', 'tmp'], formulaBasis: 'MQ-135 gas response → PM2.5 mass linear map',
    knownDefects: ['A gas sensor cannot identify particulate mass; category-band cut points (EPA 2024) imply precision the proxy cannot have.'],
    correctionsApplied: [],
    evidenceAvailability: 'pm25 reference column may exist on devices with optical PM sensors → mask-and-recompute possible.',
    recommendedAction: 'EXPERIMENTAL_ONLY', currentStatus: 'UNVALIDATED',
  },

  // ── Tier 3 — light-domain proxies ───────────────────────────────────────
  vuv: {
    id: 'vuv', name: 'UV Index (est.)', tier: 3, category: 'D_unsupported_proxy',
    target: 'WHO UV Index', targetUnit: '', targetKey: 'uv',
    inputs: ['light', 'tmp'], formulaBasis: 'App-defined linear proxy (UV = lux × 0.005) — lux is broad-band visible; UV-B is a different spectral band',
    knownDefects: ['Spectral mismatch: visible lux cannot identify UV irradiance (glass/filter/geometry dependent).'],
    correctionsApplied: [],
    evidenceAvailability: 'No UV photometer data in platform.',
    recommendedAction: 'EXPERIMENTAL_ONLY', currentStatus: 'UNVALIDATED',
  },
  vsolar: {
    id: 'vsolar', name: 'Solar Radiation', tier: 3, category: 'D_unsupported_proxy',
    target: 'Global solar irradiance', targetUnit: 'W/m²', targetKey: undefined,
    inputs: ['light', 'tmp'], formulaBasis: 'W/m² = lux × 0.0079 — constant luminous efficacy (119 lm/W daylight anchor)',
    knownDefects: ['Luminous efficacy varies 90–120+ lm/W by solar geometry/spectrum/cloud state; fixed factor causes ±20 %+ systematic error across conditions.'],
    correctionsApplied: [],
    evidenceAvailability: 'No pyranometer data in platform.',
    recommendedAction: 'EXPERIMENTAL_ONLY', currentStatus: 'UNVALIDATED',
  },
  vet: {
    id: 'vet', name: 'Evapotranspiration', tier: 3, category: 'D_unsupported_proxy',
    target: 'Reference crop ET₀ (FAO-56)', targetUnit: 'mm/day', targetKey: undefined,
    inputs: ['light', 'tmp', 'hum'], formulaBasis: 'Hargreaves family (0.0023·Ra·(Tmean+17.8)^0.5 with 0.408 conversion) where Ra is derived from lux — application-defined Ra proxy',
    knownDefects: [
      'Hargreaves requires T_max−T_min; mean-only form alters the coefficient meaning.',
      'Ra here is a lux→radiation proxy (varies with spectrum/geometry), not measured extraterrestrial radiation.',
    ],
    correctionsApplied: [],
    evidenceAvailability: 'No lysimeter/eddy-covariance data.',
    recommendedAction: 'EXPERIMENTAL_ONLY', currentStatus: 'UNVALIDATED',
  },
  vppfd: {
    id: 'vppfd', name: 'PPFD', tier: 3, category: 'D_unsupported_proxy',
    target: 'Photosynthetic photon flux density', targetUnit: 'µmol/m²/s', targetKey: undefined,
    inputs: ['light', 'tmp'], formulaBasis: 'PPFD = lux × 0.0185 — constant conversion (≈1/(119 lm/W · ~2.0 µmol/J); matches ~2000 µmol/m²/s at 100 klux full sun)',
    knownDefects: ['Spectrum dependent: LED/grow-light spectra invalidate the daylight conversion factor.'],
    correctionsApplied: [],
    evidenceAvailability: 'No PAR sensor data in platform.',
    recommendedAction: 'EXPERIMENTAL_ONLY', currentStatus: 'UNVALIDATED',
  },

  // ── Tier 4 — water ──────────────────────────────────────────────────────
  vdo: {
    id: 'vdo', name: 'Dissolved Oxygen', tier: 4, category: 'A_deterministic_formula',
    target: 'DO saturation (at measurement salinity/pH)', targetUnit: 'mg/L', targetKey: 'dO',
    inputs: ['wT', 'ph', 'tds'], formulaBasis: 'Empirical DO-saturation polynomial in temperature (APHA 4500-O style table fit) + ad-hoc TDS/pH adjustments',
    knownDefects: ['Polynomial approximates the saturation table (fits mid-range; slightly under at ≥ 25 °C); TDS/pH corrections are ad-hoc, not APHA salinity-corrected (uses conductivity, not salinity PSU).'],
    correctionsApplied: [],
    evidenceAvailability: 'dO reference column exists on DO-equipped devices → mask-and-recompute when paired rows exist.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  vph: {
    id: 'vph', name: 'pH', tier: 4, category: 'D_unsupported_proxy',
    target: 'Water pH', targetUnit: '', targetKey: 'ph',
    inputs: ['dO', 'wT', 'tds'], formulaBasis: 'τ 7.0 + (DO−7)·0.15 + (25−T)·0.008 + TDS buffer term — no reported causal model',
    knownDefects: [
      'pH is not identifiable from DO, temperature and TDS — the mapping is basically an assumption of neutrality.',
      'Clamped to 5–9.5 and "excellent" band centered on 7 → fabricates a plausible-but-unsupported value.',
    ],
    correctionsApplied: ['Estimate disabled (returns null): target is not identifiable from inputs. Previously emitted a value clamped around 7 when no real pH probe existed.'],
    evidenceAvailability: 'None meaningful — the mapping itself is underdetermined.',
    recommendedAction: 'UNSUPPORTED_INPUTS',
    currentStatus: 'UNSUPPORTED_INPUTS',
  },
  vnh3: {
    id: 'vnh3', name: 'NH₃ Fraction (of TAN)', tier: 4, category: 'A_deterministic_formula',
    target: 'Un-ionized ammonia fraction of total ammonia nitrogen (TAN)', targetUnit: '%', targetKey: 'nh3',
    inputs: ['ph', 'wT'], formulaBasis: 'Emerson et al. (1975) equilibrium: pKa = 0.09018 + 2729.92/T_K; NH₃% = 100/(1+10^(pKa−pH))',
    knownDefects: [
      'Originally emitted "ppm" by multiplying the species fraction by an assumed constant TAN = 20 mg/L — absolute concentration is NOT measurable without a TAN measurement.',
      'pKa linearization (9.25 − 0.0025·(T−25)) diverges badly from Emerson at low temperature (10.09 vs 9.31 at 0 °C).',
      'A DO-based add-on term mixed a concentration into a fraction — removed.',
    ],
    correctionsApplied: ['Emits fraction % (0–100) instead of ppm-at-assumed-TAN; pKa replaced by exact Emerson temperature dependence; DO term removed.'],
    evidenceAvailability: 'Absolute NH₃ requires TAN measurement; the fraction itself is determined by pH/T (chemistry).',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  vtb: {
    id: 'vtb', name: 'Turbidity', tier: 4, category: 'D_unsupported_proxy',
    target: 'Water turbidity (NTU)', targetUnit: 'NTU', targetKey: 'tb',
    inputs: ['tds', 'dO', 'ph', 'wT'], formulaBasis: 'TDS/30 + DO-deficit + pH-deviation combination — no optical measurement',
    knownDefects: ['Turbidity is an optical scattering property; TDS is dissolved mass — they are physically distinct and the mapping is unidentifiable in general.'],
    correctionsApplied: ['Estimate disabled (returns null): target not identifiable from dissolved-solids proxies.'],
    evidenceAvailability: 'None meaningful — the map is underdetermined; true reference is a nephelometer.',
    recommendedAction: 'UNSUPPORTED_INPUTS',
    currentStatus: 'UNSUPPORTED_INPUTS',
  },
};

// ── Composite indices layer (virtual-sensors.ts) — audited separately ──────

export interface CompositeAuditEntry {
  id: string;
  name: string;
  category: EstimatorCategory;
  target: string;
  targetUnit: string;
  inputs: string[];
  formulaBasis: string;
  knownDefects: string[];
  evidenceAvailability: string;
  recommendedAction: SelectionDecision;
  currentStatus: ValidationStatus;
}

export const COMPOSITE_AUDIT: Record<string, CompositeAuditEntry> = {
  aqi: {
    id: 'aqi', name: 'Air Quality Index', category: 'C_composite_index',
    target: 'EPA multi-pollutant AQI (worst pollutants win)', targetUnit: '',
    inputs: ['pm25', 'pm10', 'no2', 'o3', 'so2', 'co', 'mq'],
    formulaBasis: 'EPA 2024 AQI breakpoints (89 FR 16202); CO ppb→ppm canonical; MQ-135 additive penalty above 1.0',
    knownDefects: ['MQ-135 "+30·(mq−1)" adjustment is project-defined, not EPA.'],
    evidenceAvailability: 'EPA reference-vector parity tested (D3: 22 checks); no field data.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  wqi: {
    id: 'wqi', name: 'Water Quality Index', category: 'C_composite_index',
    target: 'Water quality score (project penalty model)', targetUnit: '',
    inputs: ['ph', 'tds', 'tb', 'dO', 'wT'],
    formulaBasis: 'Additive penalty model (pH deviation 32 % / TDS 28 % / turbidity 22 % / DO 12 % / temp 6 %) — documented project-specific; NSF WQI is NOT the same formula',
    knownDefects: ['Weights are engineering choices; naming proximity to NSF WQI can imply more rigor than it has.'],
    evidenceAvailability: 'Formula verified; no laboratory water-panel data.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  risk: {
    id: 'risk', name: 'Environmental Risk Score', category: 'C_composite_index',
    target: 'Combined air/water risk (project scale 5–140)', targetUnit: '',
    inputs: ['pm25', 'ph', 'mq', 'co2'],
    formulaBasis: 'Project-defined weighted composite (PM2.5·1.7 + pH-deviation·15 → 35 %/30 % + MQ135·45·22 % + CO₂ excess·18 %)',
    knownDefects: ['Weights/thresholds engineering-defined; MQ-135 term inherits gas-proxy underdetermination.'],
    evidenceAvailability: 'None — target is a project definition.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  thermal: {
    id: 'thermal', name: 'Thermal Comfort Index', category: 'C_composite_index',
    target: 'Heat-stress index (Rothfusz family output in °F)', targetUnit: '',
    inputs: ['tmp', 'hum'],
    formulaBasis: 'Rothfusz heat-index regression (same math as vhi), categorized on °F bands ≥ 60',
    knownDefects: ['Value is a °F heat index labeled as a generic "index" — units can mislead vs °C elsewhere.'],
    evidenceAvailability: 'Anchored to independent Rothfusz implementation in tests.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  indoor: {
    id: 'indoor', name: 'Indoor Air Score', category: 'C_composite_index',
    target: 'Indoor air quality (project 12–100 scale)', targetUnit: '',
    inputs: ['co2', 'voc', 'tmp', 'hum'],
    formulaBasis: 'Penalty model (CO₂>1000 ppm / VOC / temp / RH comfort bands)',
    knownDefects: ['Comfort-band weights engineering-defined.'],
    evidenceAvailability: 'None.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  corrosion: {
    id: 'corrosion', name: 'Corrosion Index', category: 'C_composite_index',
    target: 'Water-corrosion tendency (project 5–95)', targetUnit: '',
    inputs: ['ph', 'tds', 'dO', 'wT'],
    formulaBasis: 'Project penalty model (pH deviation/18-12, TDS, DO protection, temp deviation) — inspired by corrosivity concepts (ISO 9223 is atmospheric, not water)',
    knownDefects: ['Not a recognized water corrosivity standard (e.g., LSI/CCPP not implemented); weights ad hoc.'],
    evidenceAvailability: 'No coupon/pipe-loop data.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  bod: {
    id: 'bod', name: 'Biological Oxygen Demand', category: 'D_unsupported_proxy',
    target: 'BOD₅ (biochemical oxygen demand)', targetUnit: 'mg/L',
    inputs: ['dO', 'wT', 'tds'],
    formulaBasis: 'BOD ≈ (14 − DO)·1.8 + T·0.3 + TDS/200 — DO-deficit proxy',
    knownDefects: ['BOD₅ requires 5-day incubation; DO-deficit correlates with oxygen demand but is not BOD₅; formula is a proxy with fixed empirical constants.'],
    evidenceAvailability: 'No lab BOD panels.',
    recommendedAction: 'EXPERIMENTAL_ONLY', currentStatus: 'UNVALIDATED',
  },
  agri: {
    id: 'agri', name: 'Agricultural Suitability', category: 'C_composite_index',
    target: 'Crop suitability score (project 20–100 %)', targetUnit: '%',
    inputs: ['sm', 'ph', 'tmp'],
    formulaBasis: 'Penalty model (soil-moisture bands, pH 6–8, temp 15–35 °C)',
    knownDefects: ['Crop-agnostic; band values engineering-defined.'],
    evidenceAvailability: 'None.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  eutro: {
    id: 'eutro', name: 'Eutrophication Risk', category: 'C_composite_index',
    target: 'Eutrophication risk (project 5–95)', targetUnit: '',
    inputs: ['tds', 'ph', 'wT', 'dO'],
    formulaBasis: 'Penalty model (TDS/12 scaled, pH & temp deviation, DO deficit) — nutrient-driven eutrophication concept (OECD 1982) proxied by TDS',
    knownDefects: ['No N/P nutrient measurement — TDS is only a correlate.'],
    evidenceAvailability: 'None.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
  exposure: {
    id: 'exposure', name: 'Human Exposure Index', category: 'C_composite_index',
    target: 'Human exposure potential (project 15–180)', targetUnit: '',
    inputs: ['pm25', 'mq', 'co2', 'voc', 'tmp'],
    formulaBasis: 'Weighted penalty composite (PM2.5·1.8 + MQ135·55 + CO₂ excess/4 + VOC/5 + heat)',
    knownDefects: ['MQ-135 term inherits gas-proxy underdetermination; no exposure-time model.'],
    evidenceAvailability: 'None.',
    recommendedAction: 'KEEP_EXISTING', currentStatus: 'UNVALIDATED',
  },
};

// ── Helpers ────────────────────────────────────────────────────────────────

export const ALL_AUDIT_IDS: string[] = [...Object.keys(ESTIMATOR_AUDIT), ...Object.keys(COMPOSITE_AUDIT)];

export function auditFor(id: string): EstimatorAuditEntry | CompositeAuditEntry | undefined {
  return ESTIMATOR_AUDIT[id] ?? COMPOSITE_AUDIT[id];
}

/** Dashboard-level summary derived ONLY from the audit + evidence tables. */
export function auditSummary(looSampleCounts?: Record<string, number>): {
  totalEstimators: number;
  totalComposites: number;
  empiricallyValidated: number;
  byCategory: Record<string, number>;
  byDecision: Record<string, number>;
  byStatus: Record<string, number>;
} {
  const summary = {
    totalEstimators: Object.keys(ESTIMATOR_AUDIT).length,
    totalComposites: Object.keys(COMPOSITE_AUDIT).length,
    empiricallyValidated: 0,
    byCategory: {} as Record<string, number>,
    byDecision: {} as Record<string, number>,
    byStatus: {} as Record<string, number>,
  };
  for (const entry of Object.values(ESTIMATOR_AUDIT)) {
    const status = updateStatusWithEvidence(entry, looSampleCounts?.[entry.id]);
    bump(summary.byCategory, entry.category);
    bump(summary.byDecision, entry.recommendedAction);
    bump(summary.byStatus, status);
    if (status === 'VALIDATED') summary.empiricallyValidated += 1;
  }
  for (const entry of Object.values(COMPOSITE_AUDIT)) {
    bump(summary.byCategory, entry.category);
    bump(summary.byDecision, entry.recommendedAction);
    bump(summary.byStatus, entry.currentStatus);
  }
  return summary;
}

function updateStatusWithEvidence(entry: EstimatorAuditEntry, n: number | undefined): ValidationStatus {
  if (entry.recommendedAction === 'UNSUPPORTED_INPUTS') return 'UNSUPPORTED_INPUTS';
  const gate = evidenceGate(n);
  if (gate.level === 'none') return 'INSUFFICIENT_DATA';
  if (gate.level === 'exploratory') return 'EXPLORATORY';
  if (gate.level === 'preliminary') return 'PRELIMINARY';
  return 'EXPLORATORY'; // ≥100 requires full acceptance gates (reward.ts) → VALIDATED
}

function bump(rec: Record<string, number>, key: string): void {
  rec[key] = (rec[key] ?? 0) + 1;
}
