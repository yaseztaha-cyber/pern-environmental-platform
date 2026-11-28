import type { EstimatorInput, EstimatedSensor } from './types';
import { clamp, round, safe, conf, tierLabel } from './types';

// 1. Dew Point (Magnus formula, Alduchov & Eskridge 1996)
export function estimateDewPoint(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.tmp === undefined || readings.hum === undefined) return null;
  const T = readings.tmp, RH = readings.hum;
  const a = 17.27, b = 237.7;
  const ins: EstimatorInput[] = [
    { key: 'Temperature', value: T, weight: 0.7 },
    { key: 'Humidity', value: RH, weight: 0.3 },
  ];
  const gamma = (a * T) / (b + T) + Math.log(RH / 100);
  const dp = (b * gamma) / (a - gamma);
  return {
    id: 'vdp', name: 'Dew Point', unit: '°C', value: round(clamp(dp, -80, 50), 1), inputs: ins,
    formula: 'γ(T,RH) = a·T/(b+T) + ln(RH/100); Td = b·γ/(a−γ)',
    confidence: conf(ins.length / 2, 97, 0.97),
    citation: 'Alduchov & Eskridge (1996), Improved Magnus Form (constants a=17.27, b=237.7)',
    category: dp <= 10 ? 'excellent' : dp <= 18 ? 'good' : dp <= 24 ? 'moderate' : dp <= 29 ? 'poor' : 'critical',
    tier: 1, tierLabel: tierLabel(1),
    realSensor: 'Sensirion SHT31 / SHT4x (humidity + temperature)',
  };
}

// 2. Heat Index (Rothfusz regression, NWS)
// The Rothfusz coefficients are in °F: convert, apply the NWS adjustments,
// convert back. Below 80 °F the regression is out of range and the NWS rule
// is heat index = air temperature.
export function estimateHeatIndex(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.tmp === undefined || readings.hum === undefined) return null;
  const T = readings.tmp, RH = readings.hum;
  if (T < 20) return null;
  const ins: EstimatorInput[] = [
    { key: 'Temperature', value: T, weight: 0.65 },
    { key: 'Humidity', value: RH, weight: 0.35 },
  ];
  const T_F = T * 9 / 5 + 32;
  let HI_F: number;
  if (T_F < 80) {
    // NWS: below 80 °F the heat index equals the air temperature (Steadman
    // simple regime), not null.
    HI_F = T_F;
  } else {
    HI_F = -42.379 + 2.04901523*T_F + 10.14333127*RH
      - 0.22475541*T_F*RH - 0.00683783*T_F*T_F - 0.05481717*RH*RH
      + 0.00122874*T_F*T_F*RH + 0.00085282*T_F*RH*RH - 0.00000199*T_F*T_F*RH*RH;
    if (RH < 13 && T_F >= 80 && T_F <= 112) {
      HI_F -= ((13 - RH) / 4) * Math.sqrt((17 - Math.abs(T_F - 95)) / 17);
    }
    if (RH > 85 && T_F >= 80 && T_F <= 87) {
      HI_F += ((RH - 85) / 10) * ((87 - T_F) / 5);
    }
  }
  const HI_C = (HI_F - 32) * 5 / 9;
  return {
    id: 'vhi', name: 'Heat Index', unit: '°C', value: round(clamp(HI_C, -40, 80), 1), inputs: ins,
    formula: 'Rothfusz (1990) 9-coefficient regression in °F: T_F = 9/5·T + 32; HI_F(T_F, RH); low-RH / high-RH NWS adjustments; HI = T_F when T_F < 80 °F',
    confidence: conf(ins.length / 2, 95, 0.95),
    citation: 'NOAA NWS Rothfusz regression (1990) with NWS adjustments',
    category: HI_C <= 27 ? 'excellent' : HI_C <= 32 ? 'good' : HI_C <= 39 ? 'moderate' : HI_C <= 51 ? 'poor' : 'critical',
    tier: 1, tierLabel: tierLabel(1),
    realSensor: 'Sensirion SHT31/4x + black-globe thermometer',
  };
}

// 3. Vapor Pressure Deficit (FAO Penman-Monteith)
export function estimateVPD(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.tmp === undefined || readings.hum === undefined) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins: EstimatorInput[] = [
    { key: 'Temperature', value: T, weight: 0.6 },
    { key: 'Humidity', value: RH, weight: 0.4 },
  ];
  const es = 0.6108 * Math.exp((17.27 * T) / (T + 237.3));
  const ea = es * (RH / 100);
  const vpd = es - ea;
  return {
    id: 'vvpd', name: 'Vapor Pressure Deficit', unit: 'kPa', value: round(clamp(vpd, 0, 10), 2), inputs: ins,
    formula: 'es = 0.6108·exp(17.27T/(T+237.3)); VPD = es·(1−RH/100)',
    confidence: conf(ins.length / 2, 93, 0.93),
    citation: 'FAO 56 (Allen et al. 1998), Annex 3 saturation-vapor-pressure equation',
    category: vpd <= 1 ? 'excellent' : vpd <= 2 ? 'good' : vpd <= 3.5 ? 'moderate' : vpd <= 5 ? 'poor' : 'critical',
    tier: 1, tierLabel: tierLabel(1),
    realSensor: 'Vaisala HMP110 + leaf wetness sensor',
  };
}

// 4. WBGT estimate — shade/indoor simplified WBGT (sWBGT)
// Attribution fix (2026-10-27): the coefficients 0.567·Ta + 0.393·e_a + 3.94
// belong to the Bureau of Meteorology (Australia) simplified WBGT, NOT to
// Stull (2011) — Stull provides wet-bulb temperature only. This formula has
// NO globe term: it supports shade/indoor WBGT approximation only. An
// ISO 7243 WBGT (sun-exposed) requires a globe thermometer and a natural
// wet-bulb sensor — this estimator does not replace either.
export function estimateWBGT(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.tmp === undefined || readings.hum === undefined) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins: EstimatorInput[] = [
    { key: 'Temperature', value: T, weight: 0.5 },
    { key: 'Humidity', value: RH, weight: 0.5 },
  ];
  const wbgt = 0.567 * T + 0.393 * (RH / 100 * 6.105 * Math.exp(17.27 * T / (237.7 + T))) + 3.94;
  return {
    id: 'vwbgt', name: 'WBGT (shade, est.)', unit: '°C', value: round(clamp(wbgt, -5, 45), 1), inputs: ins,
    formula: 'sWBGT = 0.567·Ta + 0.393·e_a + 3.94 (BOM simplified WBGT; NO globe term — shade/indoor approximation only)',
    confidence: conf(ins.length / 2, 92, 0.92),
    citation: 'Bureau of Meteorology (Australia) simplified WBGT approximation; NOT Stull 2011 (wet-bulb). ISO 7243 sun-exposed WBGT requires globe + natural wet bulb',
    category: wbgt <= 18 ? 'excellent' : wbgt <= 23 ? 'good' : wbgt <= 29 ? 'moderate' : wbgt <= 39 ? 'poor' : 'critical',
    tier: 1, tierLabel: tierLabel(1),
    realSensor: 'Kestrel 5400 Heat Stress WBGT meter (globe + wet bulb)',
  };
}

// 5. Absolute Humidity (g/m³)
export function estimateAbsoluteHumidity(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.tmp === undefined || readings.hum === undefined) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins: EstimatorInput[] = [
    { key: 'Temperature', value: T, weight: 0.6 },
    { key: 'Humidity', value: RH, weight: 0.4 },
  ];
  const ah = (6.112 * Math.exp((17.67 * T) / (T + 243.5)) * RH * 2.1674) / (273.15 + T);
  return {
    id: 'vah', name: 'Absolute Humidity', unit: 'g/m³', value: round(clamp(ah, 0, 120), 1), inputs: ins,
    formula: 'ρw = (2.1674·e_a)/(273.15+T) — ideal-gas psychrometrics',
    confidence: conf(ins.length / 2, 96, 0.96),
    citation: 'Vaisala; ASHRAE Fundamentals Ch.6 psychrometrics (ρw = 2.1674·e_a/(273.15+T))',
    category: ah <= 10 ? 'excellent' : ah <= 17 ? 'good' : ah <= 25 ? 'moderate' : ah <= 35 ? 'poor' : 'critical',
    tier: 1, tierLabel: tierLabel(1),
    realSensor: 'Vaisala HMP110 / HMP60',
  };
}

// 6. Apparent Temperature (Steadman 1994 / BOM)
// BOM: AT = Ta + 0.33·e_a − 0.70·ws − 4.00. Wind speed is not an input here,
// so the wind term is 0 and must NOT be charged against RH (the old
// −0.7·RHfrac was a misreading of the formula).
export function estimateApparentTemperature(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.tmp === undefined || readings.hum === undefined) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins: EstimatorInput[] = [
    { key: 'Temperature', value: T, weight: 0.6 },
    { key: 'Humidity', value: RH, weight: 0.4 },
  ];
  const ea = RH / 100 * 6.105 * Math.exp(17.27 * T / (237.7 + T));
  const at = T + 0.33 * ea - 4.0;
  return {
    id: 'vat', name: 'Apparent Temp', unit: '°C', value: round(clamp(at, -30, 60), 1), inputs: ins,
    formula: 'AT = Ta + 0.33·e_a − 4.0 (BOM/Steadman; e_a = RH/100·6.105·exp(17.27T/(T+237.7)) hPa)',
    confidence: conf(ins.length / 2, 94, 0.94),
    citation: 'Steadman 1994 / BOM AT; wind term omitted — no wind input; under-estimates cooling in wind',
    category: at <= 18 ? 'excellent' : at <= 26 ? 'good' : at <= 32 ? 'moderate' : at <= 40 ? 'poor' : 'critical',
    tier: 1, tierLabel: tierLabel(1),
    realSensor: 'Sensirion SHT31 + anemometer (wind)',
  };
}

// 7. Frost Point (Magnus inversion for ice)
export function estimateFrostPoint(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.tmp === undefined || readings.hum === undefined) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins: EstimatorInput[] = [
    { key: 'Temperature', value: T, weight: 0.65 },
    { key: 'Humidity', value: RH, weight: 0.35 },
  ];
  const a = 21.874, b = 265.5;
  const gamma = (a * T) / (b + T) + Math.log(RH / 100);
  const fp = (b * gamma) / (a - gamma);
  return {
    id: 'vfp', name: 'Frost Point', unit: '°C', value: round(clamp(fp, -100, 50), 1), inputs: ins,
    formula: 'γ(T,RH) = a·T/(b+T) + ln(RH/100); Tf = b·γ/(a−γ)',
    confidence: conf(ins.length / 2, 95, 0.95),
    citation: 'Ice-phase Magnus constants (a=21.874, b=265.5 — Vaisala humidity-formula family); output meaningful in the T ≤ 0 °C domain',
    category: fp <= 0 ? 'excellent' : fp <= 10 ? 'good' : fp <= 20 ? 'moderate' : fp <= 30 ? 'poor' : 'critical',
    tier: 1, tierLabel: tierLabel(1),
    realSensor: 'Dewpoint hygrometer (e.g., Michell S4000)',
  };
}

// 8. Cloud Base (ICAO lapse rate)
export function estimateCloudBase(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.tmp === undefined || readings.hum === undefined) return null;
  const T = readings.tmp, RH = readings.hum;
  const ins: EstimatorInput[] = [
    { key: 'Temperature', value: T, weight: 0.5 },
    { key: 'Humidity', value: RH, weight: 0.5 },
  ];
  const dp = (() => {
    const a = 17.27, b = 237.7;
    const g = (a * T) / (b + T) + Math.log(RH / 100);
    return (b * g) / (a - g);
  })();
  const cb = Math.max(0, (T - dp) * 125);
  return {
    id: 'vcb', name: 'Cloud Base', unit: 'm', value: round(clamp(cb, 0, 6000), 0), inputs: ins,
    formula: 'Zb = 125·(T − Td) — ICAO standard lapse 6.5°C/km',
    confidence: conf(ins.length / 2, 91, 0.91),
    citation: 'ICAO Doc 7488 dry-adiabat approximation via dew-point depression (well-mixed convective layers only; not a measured ceiling)',
    category: cb >= 2000 ? 'excellent' : cb >= 1000 ? 'good' : cb >= 500 ? 'moderate' : cb >= 200 ? 'poor' : 'critical',
    tier: 1, tierLabel: tierLabel(1),
    realSensor: 'Ceilometer (e.g., Vaisala CL31)',
  };
}
