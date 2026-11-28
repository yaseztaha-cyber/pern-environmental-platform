import type { EstimatorInput, EstimatedSensor } from './types';
import { clamp, round, safe, conf, tierLabel } from './types';

// 9. NO₂ from MQ-135 (with temp/humidity compensation)
export function estimateNO2(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.mq === undefined) return null;
  const mq = readings.mq;
  const ins: EstimatorInput[] = [{ key: 'MQ-135', value: mq, weight: 0.70 }];
  if (readings.tmp !== undefined) ins.push({ key: 'Temperature', value: readings.tmp, weight: 0.15 });
  if (readings.hum !== undefined) ins.push({ key: 'Humidity', value: readings.hum, weight: 0.15 });
  const tFactor = readings.tmp !== undefined ? 1 + (readings.tmp - 25) * 0.005 : 1;
  const hFactor = readings.hum !== undefined ? 1 + (readings.hum - 50) * 0.003 : 1;
  let no2 = (mq / 1023) * 200 * tFactor * hFactor;
  if (readings.hum !== undefined && readings.hum > 75) no2 *= 1.12;
  no2 = round(clamp(no2, 0, 300), 0);
  return {
    id: 'vno2', name: 'NO₂', unit: 'ppb', value: no2, inputs: ins,
    realSensor: 'NO₂ electrochemical (e.g., Alphasense NO2-B4, MiCS-6814)',
    formula: 'NO₂ = (MQ/1023)×200×T_factor×H_factor — MQ135 datasheet cross-sensitivity',
    confidence: conf(ins.length / 3, 65, 0.65),
    citation: 'MQ135 broad-response datasheet mapping — NO₂ is NOT identifiable without co-location calibration; experimental proxy',
    category: no2 <= 53 ? 'excellent' : no2 <= 100 ? 'good' : no2 <= 360 ? 'moderate' : no2 <= 640 ? 'poor' : 'critical',
    tier: 2, tierLabel: tierLabel(2),
  };
}

// 10. Environmental Pollution Density
export function estimateEPD(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.mq === undefined) return null;
  const mq = readings.mq;
  const ins: EstimatorInput[] = [{ key: 'MQ-135', value: mq, weight: 0.60 }];
  if (readings.tmp !== undefined) ins.push({ key: 'Temperature', value: readings.tmp, weight: 0.20 });
  if (readings.hum !== undefined) ins.push({ key: 'Humidity', value: readings.hum, weight: 0.20 });
  const tComp = readings.tmp !== undefined ? (readings.tmp - 25) * 0.02 : 0;
  const hComp = readings.hum !== undefined ? (readings.hum - 50) * 0.01 : 0;
  const epd = clamp((mq / 1023) * 5 + tComp + hComp, 0, 5);
  return {
    id: 'vepd', name: 'Pollution Density (proxy)', unit: '', value: round(epd, 2), inputs: ins,
    realSensor: 'Multi-gas array + optical particle counter',
    formula: 'EPD = (MQ/1023)×5 + T_comp + H_comp — composite pollution index',
    confidence: conf(ins.length / 3, 76, 0.76),
    citation: 'Project-defined composite (no standard, no unit, no reference) — proxy',
    category: epd <= 1 ? 'excellent' : epd <= 2 ? 'good' : epd <= 3 ? 'moderate' : epd <= 4 ? 'poor' : 'critical',
    tier: 2, tierLabel: tierLabel(2),
  };
}

// 11. CO₂ (from MQ-135 when no real CO₂ sensor present)
export function estimateCO2(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.co2 !== undefined) return null;
  if (readings.mq === undefined) return null;
  const mq = readings.mq;
  const ins: EstimatorInput[] = [{ key: 'MQ-135', value: mq, weight: 0.65 }];
  if (readings.tmp !== undefined) ins.push({ key: 'Temperature', value: readings.tmp, weight: 0.20 });
  if (readings.hum !== undefined) ins.push({ key: 'Humidity', value: readings.hum, weight: 0.15 });
  let co2 = 380 + (mq / 1023) * 4620;
  if (readings.tmp !== undefined) co2 += (readings.tmp - 25) * 8;
  co2 = round(clamp(co2, 380, 5000), 0);
  return {
    id: 'vco2', name: 'CO₂', unit: 'ppm', value: co2, inputs: ins,
    realSensor: 'NDIR CO₂ (e.g., SenseAir S8, MH-Z19B)',
    formula: 'CO₂ = 380 + (MQ/1023)×4620 — MQ135 CO₂ proxy (ASHRAE 62.1)',
    confidence: conf(ins.length / 3, 68, 0.68),
    citation: 'MQ135 CO₂ cross-sensitivity (uncalibrated proxy; ASHRAE 62.1 applies to measured CO₂, not this estimate)',
    category: co2 <= 800 ? 'excellent' : co2 <= 1000 ? 'good' : co2 <= 2000 ? 'moderate' : co2 <= 4000 ? 'poor' : 'critical',
    tier: 2, tierLabel: tierLabel(2),
  };
}

// 11b. AQI (from MQ-135 proxy)
export function estimateAQI(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.aqi !== undefined) return null;
  if (readings.mq === undefined) return null;
  const mq = readings.mq;
  const ins: EstimatorInput[] = [{ key: 'MQ-135', value: mq, weight: 0.70 }];
  if (readings.tmp !== undefined) ins.push({ key: 'Temperature', value: readings.tmp, weight: 0.15 });
  if (readings.hum !== undefined) ins.push({ key: 'Humidity', value: readings.hum, weight: 0.15 });
  const tFactor = readings.tmp !== undefined ? 1 + (readings.tmp - 25) * 0.004 : 1;
  const aqi = round(clamp((mq / 1023) * 500 * tFactor, 0, 500), 0);
  return {
    id: 'vaqi', name: 'AQI (est.)', unit: '', value: aqi, inputs: ins,
    realSensor: 'Optical PM sensor (e.g., PMS5003, SDS011)',
    formula: 'AQI = (MQ/1023)×500×T_factor — gas proxy to AQI scale',
    confidence: conf(ins.length / 3, 62, 0.62),
    citation: 'Gas-response proxy onto AQI numerics — NOT the EPA breakpoint calculation (the official AQI is computed from real pollutants in lib/virtual-sensors.ts)',
    category: aqi <= 50 ? 'excellent' : aqi <= 100 ? 'good' : aqi <= 200 ? 'moderate' : aqi <= 300 ? 'poor' : 'critical',
    tier: 2, tierLabel: tierLabel(2),
  };
}

// 11c. PM2.5 (from MQ-135 proxy)
export function estimatePM25(readings: Record<string, number>): EstimatedSensor | null {
  if (readings.pm25 !== undefined) return null;
  if (readings.mq === undefined) return null;
  const mq = readings.mq;
  const ins: EstimatorInput[] = [{ key: 'MQ-135', value: mq, weight: 0.70 }];
  if (readings.hum !== undefined) ins.push({ key: 'Humidity', value: readings.hum, weight: 0.15 });
  if (readings.tmp !== undefined) ins.push({ key: 'Temperature', value: readings.tmp, weight: 0.15 });
  const hFactor = readings.hum !== undefined ? 1 + (readings.hum - 50) * 0.002 : 1;
  let pm25 = (mq / 1023) * 200 * hFactor;
  if (mq > 600) pm25 *= 1.1;
  pm25 = round(clamp(pm25, 0, 200), 0);
  return {
    id: 'vpm25', name: 'PM2.5 (est.)', unit: 'µg/m³', value: pm25, inputs: ins,
    realSensor: 'Laser PM (e.g., PMS5003, SDS011, HPMA115S0)',
    formula: 'PM2.5 = (MQ/1023)×200×H_factor — gas-PM cross-sensitivity proxy',
    confidence: conf(ins.length / 3, 58, 0.58),
    citation: 'Gas→PM proxy (unmeasured basis); the EPA 2024 cut points below label categories, not proxy accuracy',
    // Verdict cutoffs follow the EPA 2024 PM2.5 table (89 FR 16202):
    // Good ≤ 9.0, Moderate ≤ 35.4, USG ≤ 55.4, Unhealthy ≤ 125.4 µg/m³.
    category: pm25 <= 9 ? 'excellent' : pm25 <= 35.4 ? 'good' : pm25 <= 55.4 ? 'moderate' : pm25 <= 125.4 ? 'poor' : 'critical',
    tier: 2, tierLabel: tierLabel(2),
  };
}
