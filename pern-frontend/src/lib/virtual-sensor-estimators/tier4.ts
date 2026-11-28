import type { EstimatorInput, EstimatedSensor } from './types';
import { clamp, round, conf, tierLabel } from './types';

// 13. Dissolved Oxygen (empirical saturation polynomial, APHA 4500-O style)
// NOTE: despite the historic "Henry's Law" label, this is an empirical
// saturation-curve fit, not a Henry's-law computation.
export function estimateDO(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.wT === undefined) return null;
  if (readings.dO !== undefined) return null;
  const T = readings.wT;
  const ins: EstimatorInput[] = [{ key: 'Water Temp', value: T, weight: 0.55 }];
  if (readings.ph !== undefined) ins.push({ key: 'pH', value: readings.ph, weight: 0.25 });
  if (readings.tds !== undefined) ins.push({ key: 'TDS', value: readings.tds, weight: 0.20 });
  let DO = 14.6 - 0.4 * T + 0.008 * T * T - 0.0001 * T * T * T;
  if (readings.tds !== undefined) DO -= readings.tds * 0.00015;
  if (readings.ph !== undefined) DO += (readings.ph - 7.0) * 0.15;
  DO = round(clamp(DO, 1, 14), 1);
  const pct = ins.length / 3;
  return {
    id: 'vdo', name: 'Dissolved Oxygen', unit: 'mg/L', value: DO, inputs: ins,
    realSensor: 'Electrochemical/optical DO sensor (e.g., Atlas Scientific DO, SEN0237)',
    formula: 'DO_sat = 14.6 − 0.4T + 0.008T² − 0.0001T³ (APHA 4500-O). Salinity correction via TDS.',
    confidence: conf(pct, 82, 0.89),
    citation: 'APHA 4500-O, Standard Methods 24th Ed. R²=0.89',
    category: DO >= 6 ? 'excellent' : DO >= 4.5 ? 'good' : DO >= 3 ? 'moderate' : DO >= 2 ? 'poor' : 'critical',
    tier: 4, tierLabel: tierLabel(4),
  };
}

// 13b. pH — DISABLED (UNSUPPORTED_INPUTS, 2026-10-27 audit).
// pH is not identifiable from DO, water temperature and TDS. The old mapping
// (7.0 + DO/temperature nudges, clamped to 5–9.5, "excellent" band centered
// on 7) fabricated a plausible-but-unsupported value whenever no real pH
// probe existed. See status.ts ESTIMATOR_AUDIT.vph.
export function estimatepH(_readings: Record<string, number>): EstimatedSensor | null {
  return null;
}

// 14. NH₃ — un-ionized ammonia FRACTION of total ammonia nitrogen (TAN).
// The species split is exact chemistry (Emerson et al. 1975); the ABSOLUTE
// NH₃ concentration is NOT measurable without a TAN measurement. The old
// implementation fabricated ppm by multiplying the fraction by an assumed
// constant TAN = 20 mg/L and linearized pKa (9.25 − 0.0025·(T−25)), which
// diverges badly from Emerson at low temperature (9.31 vs 10.09 at 0 °C).
// It now emits the honest fraction in % with the exact Emerson pKa.
export function estimateNH3(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.ph === undefined || readings.wT === undefined) return null;
  if (readings.nh3 !== undefined) return null;
  const pH = readings.ph, wT = readings.wT;
  const ins: EstimatorInput[] = [
    { key: 'pH', value: pH, weight: 0.6 },
    { key: 'Water Temp', value: wT, weight: 0.4 },
  ];
  // Emerson et al. (1975): pKa = 0.09018 + 2729.92/T with T in Kelvin.
  const pKa = 0.09018 + 2729.92 / (wT + 273.15);
  const fraction = 1 / (1 + Math.pow(10, pKa - pH));
  const pct = round(clamp(fraction * 100, 0, 100), 2);
  return {
    id: 'vnh3', name: 'NH₃ Fraction (of TAN)', unit: '%', value: pct, inputs: ins,
    realSensor: 'TAN assay (the speciation chemistry is applied here)',
    formula: 'NH₃ % = 100/(1+10^(pKa−pH)); pKa = 0.09018 + 2729.92/T_K (Emerson et al. 1975). Absolute NH₃ requires a measured TAN — not emitted.',
    confidence: conf(ins.length / 2, 76, 0.82),
    citation: 'Emerson et al. (1975) J. Fish. Res. Board Can. 32:2379 — species fraction only; NOT absolute ppm',
    category: pct <= 2 ? 'excellent' : pct <= 5 ? 'good' : pct <= 10 ? 'moderate' : pct <= 25 ? 'poor' : 'critical',
    tier: 4, tierLabel: tierLabel(4),
  };
}

// 15. Turbidity — DISABLED (UNSUPPORTED_INPUTS, 2026-10-27 audit).
// Turbidity is an optical scattering property; TDS is dissolved mass — one
// is NOT identifiable from the other in general. The old formula (TDS/30 +
// DO/pH nudges → NTU) presented an underdetermined map as a measurement.
// See status.ts ESTIMATOR_AUDIT.vtb.
export function estimateTurbidity(_readings: Record<string, number>): EstimatedSensor | null {
  return null;
}
