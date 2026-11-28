import type { EstimatorInput, EstimatedSensor } from './types';
import { clamp, round, safe, conf, tierLabel } from './types';

// 11d. UV Index from Light
export function estimateUVIndex(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.light === undefined) return null;
  const lux = readings.light;
  const ins: EstimatorInput[] = [{ key: 'Light', value: lux, weight: 0.80 }];
  if (readings.tmp !== undefined) ins.push({ key: 'Air Temp', value: readings.tmp, weight: 0.20 });
  const uv = round(clamp(lux * 0.005, 0, 20), 1);
  const pct = ins.length / 2;
  return {
    id: 'vuv', name: 'UV Index (est.)', unit: '', value: uv, inputs: ins,
    realSensor: 'UV sensor (e.g., VEML6075, GUVA-S12SD)',
    formula: 'UV = Lux × 0.005 — application-defined linear proxy (not a validated standard)',
    confidence: conf(pct, 74, 0.74),
    citation: 'project-defined linear proxy (lux*0.005), not a validated standard; category bands follow the WHO UV Index scale',
    category: uv <= 2 ? 'excellent' : uv <= 5 ? 'good' : uv <= 7 ? 'moderate' : uv <= 10 ? 'poor' : 'critical',
    tier: 3, tierLabel: tierLabel(3),
  };
}

// 12. Solar Radiation from Light
export function estimateSolarRadiation(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.light === undefined) return null;
  const lux = readings.light;
  const ins: EstimatorInput[] = [{ key: 'Light', value: lux, weight: 0.80 }];
  if (readings.tmp !== undefined) ins.push({ key: 'Air Temp', value: readings.tmp, weight: 0.20 });
  const Wm2 = round(clamp(lux * 0.0079, 0, 1400), 0);
  const pct = ins.length / 2;
  return {
    id: 'vsolar', name: 'Solar Radiation', unit: 'W/m²', value: Wm2, inputs: ins,
    realSensor: 'Pyranometer (e.g., KippCMP6, Apogee SP-510)',
    formula: 'W/m² = Lux × 0.0079 — luminous efficacy at 550nm (CIE 085:1989)',
    confidence: conf(pct, 88, 0.88),
    citation: 'CIE 085:1989 anchor: daylight luminous efficacy 119 lm/W — actual efficacy varies 90–120+ lm/W with spectrum/geometry (±20 %+ systematic uncertainty)',
    category: Wm2 <= 300 ? 'excellent' : Wm2 <= 600 ? 'good' : Wm2 <= 900 ? 'moderate' : Wm2 <= 1200 ? 'poor' : 'critical',
    tier: 3, tierLabel: tierLabel(3),
  };
}

// 12b. Reference Evapotranspiration (Hargreaves FAO-56)
export function estimateET(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.light === undefined || readings.tmp === undefined) return null;
  const lux = readings.light, T = readings.tmp;
  const ins: EstimatorInput[] = [
    { key: 'Light', value: lux, weight: 0.45 },
    { key: 'Air Temp', value: T, weight: 0.40 },
  ];
  if (readings.hum !== undefined) ins.push({ key: 'Humidity', value: readings.hum, weight: 0.15 });
  const Ra = lux * 0.0079 * 0.035;
  const Tmean = T;
  const et = round(clamp(0.0023 * Ra * Math.sqrt(Tmean + 17.8) * 0.408, 0, 15), 2);
  const pct = ins.length / 3;
  return {
    id: 'vet', name: 'Evapotranspiration', unit: 'mm/day', value: et, inputs: ins,
    realSensor: 'Tipping-bucket rain gauge + lysimeter',
    formula: 'ET₀ = 0.0023·Ra·√(Tmean+17.8)·0.408 (Hargreaves, FAO-56); Ra = lux × 0.0079 × 0.035 — application-defined/experimental Ra proxy',
    confidence: conf(pct, 85, 0.85),
    citation: 'basis: application-defined/experimental (FAO-56-inspired); Ra estimated from lux, not measured irradiance',
    category: et <= 2 ? 'excellent' : et <= 5 ? 'good' : et <= 7 ? 'moderate' : et <= 9 ? 'poor' : 'critical',
    tier: 3, tierLabel: tierLabel(3),
  };
}

// 12c. Photosynthetic Photon Flux Density (PPFD) from Light
export function estimatePPFD(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.light === undefined) return null;
  const lux = readings.light;
  const ins: EstimatorInput[] = [{ key: 'Light', value: lux, weight: 0.80 }];
  if (readings.tmp !== undefined) ins.push({ key: 'Air Temp', value: readings.tmp, weight: 0.20 });
  const ppfd = round(clamp(lux * 0.0185, 0, 2600), 0);
  const pct = ins.length / 2;
  return {
    id: 'vppfd', name: 'PPFD', unit: 'µmol/m²/s', value: ppfd, inputs: ins,
    realSensor: 'PAR sensor (e.g., Apogee SQ-420, Licor LI-190R)',
    formula: 'PPFD = Lux × 0.0185 (sunlight conversion factor, 1 W/m² ≈ 4.6 µmol/m²/s at 550 nm, luminous efficacy 119 lm/W)',
    confidence: conf(pct, 76, 0.80),
    citation: 'Daylight conversion ≈ 0.0185 µmol/(m²·s·lux) from 119 lm/W × ~2.0 µmol/J PAR (CIE 085:1989; Inada 1976) — spectrum-dependent (LED spectra invalidate it)',
    category: ppfd <= 200 ? 'excellent' : ppfd <= 500 ? 'good' : ppfd <= 1000 ? 'moderate' : ppfd <= 1500 ? 'poor' : 'critical',
    tier: 3, tierLabel: tierLabel(3),
  };
}
