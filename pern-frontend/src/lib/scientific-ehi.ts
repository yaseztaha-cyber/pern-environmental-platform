/**
 * PERN Scientific EHI v2.0
 *
 * Composite Environmental Health Index over real sensor inputs.
 *
 * Honesty contract (C3/F-10):
 * - The EHI is a PROJECT-SPECIFIC composite index, not a published standard.
 *   Every sub-index declares `basis`:
 *     'standard'    — math anchored to a published standard/guideline
 *     'application' — project-specific formula (engineering choice)
 *   and a `source` string naming the anchor or explicitly stating there is
 *   none. Weights (30/25/20/15/10) are an engineering choice and are labeled
 *   as such; they do not come from any standard.
 * - The reported `aqi` is the REAL US EPA AQI for PM2.5 (piecewise-linear
 *   breakpoints; 2024 table per 89 FR 16202), NOT a rescaling of the internal
 *   sub-index (the old `500 - value*5` derivation was not an AQI).
 * - `confidence` is a coverage score (how much of the index's weight has
 *   real inputs), not a statistical confidence; the field documents this.
 */

import { epaAQI } from './epa-standards';

export interface SubIndex {
  name: string;
  value: number;
  weight: number;
  source: string;
  basis: 'standard' | 'application';
}

export interface EhiCoverage {
  weightCovered: number;
  includedSensors: string[];
  missingSensors: string[];
}

/**
 * US EPA AQI for PM2.5 (24-h breakpoints: EPA final rule 89 FR 16202, 2024 —
 * canonical table lives in epa-standards.ts). Delegates so exactly one PM2.5
 * table exists in the codebase; locked to the shared vectors in
 * parity-fixtures/ehi-aqi.json.
 */
export function pm25ToAqi(pm25: number): number {
  if (!Number.isFinite(pm25) || pm25 < 0) return 0;
  return epaAQI(pm25) ?? 0;
}

/**
 * Canonical EHI category bands (project labels — EHI is a project composite).
 * Must match pern-backend/lib/ehi-category.js; both are locked to the shared
 * vectors in parity-fixtures/ehi-aqi.json.
 */
export function ehiCategory(score: number): string {
  if (score >= 80) return 'Excellent';
  if (score >= 60) return 'Good';
  if (score >= 40) return 'Moderate';
  if (score >= 20) return 'Poor';
  return 'Critical';
}

/**
 * Air sub-index (0-100, higher = healthier): inversion of EPA AQI PM2.5
 * breakpoints onto a health scale. Breakpoint concentrations follow the EPA
 * 2024 PM2.5 table (89 FR 16202 — first breakpoint 9.0 µg/m³, so the Good
 * band anchor moves from ≤12 to ≤9.0 with the Moderate span recomputed 9→35
 * for continuity); the 0-100 inversion mapping is project-specific.
 */
function calculateAirSubIndex(pm25: number): number {
  if (pm25 <= 9)   return 100 - (pm25 / 9) * 20;         // 80-100 (Good, EPA 2024 first breakpoint 9.0)
  if (pm25 <= 35)  return 80 - ((pm25 - 9) / 26) * 25;   // 55-80  (Moderate, continuous at 9 → 80)
  if (pm25 <= 55)  return 55 - ((pm25 - 35) / 20) * 15;  // 40-55  (USG)
  if (pm25 <= 150) return 40 - ((pm25 - 55) / 95) * 25;  // 15-40  (Unhealthy)
  return Math.max(0, 15 - ((pm25 - 150) / 100) * 15);    // 0-15   (Hazardous)
}

/**
 * Water sub-index: SIMPLIFIED weighted WQI — project-specific formula.
 * Parameter anchors only: EPA secondary pH 6.5-8.5, EPA secondary TDS
 * 500 mg/L, dissolved-oxygen freshwater guidance >= 6 mg/L (WHO/EPA).
 * Penalty coefficients (12 / 0.08 / 10 per unit) are engineering choices.
 */
function calculateWaterSubIndex(ph: number, tds: number, dO: number): number {
  let score = 100;

  const phDeviation = Math.abs(ph - 7.5);
  score -= phDeviation * 12;

  if (tds > 500) score -= (tds - 500) * 0.08;

  if (dO < 6) score -= (6 - dO) * 10;

  return Math.max(10, Math.min(100, score));
}

const EXPECTED_SENSORS = ['pm25', 'ph', 'tds', 'dO', 'tmp', 'hum', 'co2'] as const;

/**
 * Main Scientific EHI Calculation
 *
 * Computes ONLY from real sensor inputs. Sub-indices whose required inputs
 * are missing are excluded and their weight is redistributed. If no real
 * data is present at all, returns null so the UI can show an empty state
 * instead of fabricating a score.
 */
export function calculateScientificEHI(readings: Record<string, number>): ScientificEHIResult | null {
  const hasData = Object.keys(readings).length > 0;
  if (!hasData) return null;

  const subIndices: SubIndex[] = [];

  if (readings.pm25 !== undefined) {
    subIndices.push({
      name: 'Air Quality',
      value: Math.round(calculateAirSubIndex(readings.pm25)),
      weight: 0.30,
      source: 'Concentration breakpoints: US EPA AQI PM2.5, 2024 table (89 FR 16202; first breakpoint 9.0 µg/m³); 0-100 inversion mapping is project-specific',
      basis: 'standard'
    });
  }
  if (readings.ph !== undefined && readings.tds !== undefined && readings.dO !== undefined) {
    subIndices.push({
      name: 'Water Quality',
      value: Math.round(calculateWaterSubIndex(readings.ph, readings.tds, readings.dO)),
      weight: 0.25,
      source: 'Project-specific weighted WQI; anchors: EPA secondary pH 6.5-8.5, EPA secondary TDS 500 mg/L, DO >= 6 mg/L freshwater guidance',
      basis: 'application'
    });
  }
  if (readings.tmp !== undefined) {
    subIndices.push({
      name: 'Human Comfort',
      value: Math.round(100 - Math.abs(readings.tmp - 26) * 3.2),
      weight: 0.20,
      source: 'Project-specific comfort curve anchored to the ASHRAE 55 comfort range (~20-26 °C); the linear penalty is not an ASHRAE formula',
      basis: 'application'
    });
  }
  if (readings.hum !== undefined) {
    const humFactor = readings.hum > 35 && readings.hum < 80 ? 60 : 30;
    const tempBonus = readings.tmp !== undefined && readings.tmp >= 18 && readings.tmp <= 30 ? 10 : 0;
    subIndices.push({
      name: 'Ecosystem Stress',
      value: Math.round(humFactor + tempBonus),
      weight: 0.15,
      source: 'Project-specific humidity/temperature band heuristic — no published standard basis',
      basis: 'application'
    });
  }
  if (readings.co2 !== undefined) {
    subIndices.push({
      name: 'Atmospheric Load',
      value: Math.round(Math.max(30, 100 - ((readings.co2 - 400) / 10))),
      weight: 0.10,
      source: 'Project-specific CO2 load curve anchored to the ASHRAE 62.1 ~1000 ppm ventilation reference; formula is an engineering choice',
      basis: 'application'
    });
  }

  if (subIndices.length === 0) return null;

  // Redistribute weight across available sub-indices
  const totalWeight = subIndices.reduce((sum, s) => sum + s.weight, 0);
  const score = Math.round(
    subIndices.reduce((sum, s) => sum + s.value * (s.weight / totalWeight), 0)
  );

  // Project-specific clamp: avoids absolute 0/100 claims from a composite
  // whose weights are engineering choices.
  const finalScore = Math.max(18, Math.min(96, score));

  const category = ehiCategory(finalScore);

  // Coverage score (project-specific): how much of the index's declared
  // weight has real inputs, plus how many sub-indices are present. This is
  // NOT a statistical confidence interval and must not be presented as one.
  const maxPossibleWeight = 1.0;
  const coverageRatio = totalWeight / maxPossibleWeight;
  const indexCount = subIndices.length;
  const maxIndices = 5;
  const coverageScore = Math.round(coverageRatio * 60 + (indexCount / maxIndices) * 40);
  const confidence = Math.min(98, Math.max(30, coverageScore));

  const coverage: EhiCoverage = {
    weightCovered: Math.round(totalWeight * 100) / 100,
    includedSensors: EXPECTED_SENSORS.filter(s => readings[s] !== undefined),
    missingSensors: EXPECTED_SENSORS.filter(s => readings[s] === undefined),
  };

  const aqi = readings.pm25 !== undefined ? pm25ToAqi(readings.pm25) : undefined;
  const waterIndex = subIndices.find(s => s.name === 'Water Quality');
  const wqi = waterIndex?.value;

  return {
    score: finalScore,
    category,
    subIndices,
    confidence,
    confidenceBasis: 'coverage-based (project-specific) — not a statistical confidence',
    method: 'Project-specific weighted composite of sub-indices (weights 30/25/20/15/10 — engineering choice). Sub-index math partially anchored to EPA/WHO/ASHRAE references (see per-sub-index source/basis). Not a published index.',
    weightsBasis: 'project-specific (30/25/20/15/10); no standard weights exist for this composite',
    coverage,
    aqi,
    wqi,
  };
}

export interface ScientificEHIResult {
  score: number;
  category: string;
  subIndices: SubIndex[];
  confidence: number;
  confidenceBasis: string;
  method: string;
  weightsBasis: string;
  coverage: EhiCoverage;
  aqi?: number;
  wqi?: number;
}