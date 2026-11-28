import { describe, it, expect } from 'vitest';
import {
  calculateAQI,
  calculateWQI,
  calculateBOD,
  computeDynamicVirtualSensors,
  calculateThermalComfort,
  downsampleTelemetryData,
} from '../lib/virtual-sensors';
import {
  ALL_ESTIMATORS,
  ESTIMATOR_METADATA as metadata,
  ESTIMATOR_AUDIT,
  estimateHeatIndex,
  estimateApparentTemperature,
  estimateWBGT,
  estimateNH3,
  estimatepH,
  estimateTurbidity,
} from '../lib/virtual-sensor-estimators';

describe('Virtual Sensor Mathematical Models', () => {
  it('should compute valid Air Quality Index (AQI) from PM2.5 and PM10', () => {
    const readings = { pm25: 15, pm10: 35 };
    const result = calculateAQI(readings);
    expect(result).not.toBeNull();
    expect(result?.id).toBe('aqi');
    expect(result?.value).toBeGreaterThan(0);
    expect(result?.confidence).toBeGreaterThan(0);
  });

  it('should compute valid Water Quality Index (WQI) from TDS, pH, Turbidity, DO', () => {
    const readings = { tds: 150, ph: 7.2, tur: 2.5, dO: 7.8 };
    const result = calculateWQI(readings);
    expect(result).not.toBeNull();
    expect(result?.id).toBe('wqi');
    expect(result?.value).toBeGreaterThanOrEqual(0);
    expect(result?.value).toBeLessThanOrEqual(100);
  });

  it('should compute Biological Oxygen Demand (BOD) accurately', () => {
    const result = calculateBOD({ dO: 6.5, wT: 22, ph: 7.4 });
    expect(result).not.toBeNull();
    expect(result?.id).toBe('bod');
    expect(result?.unit).toBe('mg/L');
  });

  it('should compute all 10 virtual sensors when complete telemetry is passed', () => {
    const fullTelemetry = {
      pm25: 12,
      pm10: 25,
      co2: 450,
      voc: 110,
      tmp: 24,
      hum: 50,
      tds: 180,
      ph: 7.1,
      tur: 1.8,
      dO: 8.0,
      sm: 40,
      mq: 0.15,
      wT: 20,
    };
    const results = computeDynamicVirtualSensors(fullTelemetry);
    expect(results.length).toBe(10);
  });

  it('should downsample large telemetry datasets correctly', () => {
    const largeDataset = Array.from({ length: 200 }, (_, i) => ({ id: i, value: i * 2 }));
    const downsampled = downsampleTelemetryData(largeDataset, 50);
    expect(downsampled.length).toBeLessThanOrEqual(52);
    expect(downsampled[0]).toEqual(largeDataset[0]);
    expect(downsampled[downsampled.length - 1]).toEqual(largeDataset[largeDataset.length - 1]);
  });
});

describe('Virtual sensor estimators — public-domain formula anchors', () => {
  // Independent NWS/Rothfusz implementation (written directly in °F, no
  // import of the estimator) — the system-under-test must agree within 0.2°C.
  function independentHeatIndexF(T_F: number, RH: number): number {
    let hi = -42.379 + 2.04901523 * T_F + 10.14333127 * RH - 0.22475541 * T_F * RH
      - 0.00683783 * T_F * T_F - 0.05481717 * RH * RH
      + 0.00122874 * T_F * T_F * RH + 0.00085282 * T_F * RH * RH
      - 0.00000199 * T_F * T_F * RH * RH;
    if (RH < 13 && T_F >= 80 && T_F <= 112) {
      hi -= ((13 - RH) / 4) * Math.sqrt((17 - Math.abs(T_F - 95)) / 17);
    }
    if (RH > 85 && T_F >= 80 && T_F <= 87) {
      hi += ((RH - 85) / 10) * ((87 - T_F) / 5);
    }
    return hi;
  }

  function independentApparentTemperature(T: number, RH: number): number {
    // BOM/Steadman: AT = Ta + 0.33·e_a − 0.70·ws − 4.00; no wind input → ws term 0
    const ea = (RH / 100) * 6.105 * Math.exp(17.27 * T / (237.7 + T));
    return T + 0.33 * ea - 4.0;
  }

  it('heat index at 30°C / 70% RH matches the published 86°F/70% anchor', () => {
    // Published NWS table: 86°F @ 70% → 95°F. Check the °F space first.
    const hiF = independentHeatIndexF(86, 70);
    expect(hiF, 'raw Rothfusz at NWS anchor').toBeGreaterThan(94.5);
    expect(hiF, 'raw Rothfusz at NWS anchor').toBeLessThan(95.5);
    // Converter check: 86°F is exactly 30°C.
    expect(30 * 9 / 5 + 32).toBe(86);

    const est = estimateHeatIndex({ tmp: 30, hum: 70 });
    expect(est).not.toBeNull();
    const expectedC = ((hiF - 32) * 5) / 9;
    expect(Math.abs(est!.value - expectedC), '30/70 vs independent Rothfusz').toBeLessThan(0.06);
  });

  it('heat index at 26°C / 40% RH equals air temperature (below 80°F NWS regime)', () => {
    // 26°C = 78.8°F < 80°F → NWS: heat index = air temperature.
    const est = estimateHeatIndex({ tmp: 26, hum: 40 });
    expect(est).not.toBeNull();
    expect(est!.value).toBeCloseTo(26, 5);
  });

  it('heat index at 33°C / 50% and 35°C / 85% match the independent Rothfusz impl', () => {
    for (const [tC, rh] of [[33, 50], [35, 85]] as const) {
      const est = estimateHeatIndex({ tmp: tC, hum: rh });
      expect(est).not.toBeNull();
      const expectedC = ((independentHeatIndexF(tC * 9 / 5 + 32, rh) - 32) * 5) / 9;
      expect(Math.abs(est!.value - expectedC), `${tC}°C/${rh}%`).toBeLessThan(0.2);
    }
  });

  it('heat index returns null below 20°C air temperature (out-of-range gate)', () => {
    expect(estimateHeatIndex({ tmp: 18, hum: 60 })).toBeNull();
    expect(estimateHeatIndex({ tmp: 30 })).toBeNull(); // missing humidity
    expect(estimateHeatIndex({ hum: 60 })).toBeNull(); // missing temperature
  });

  it('apparent temperature at 25°C / 60% matches the independent BOM formula', () => {
    const at = independentApparentTemperature(25, 60);
    // ≈ 27.26°C — e_a ≈ 18.96 hPa (rounded helper value)
    expect(at, 'independent BOM AT at 25/60').toBeGreaterThan(27.24);
    expect(at, 'independent BOM AT at 25/60').toBeLessThan(27.28);

    const est = estimateApparentTemperature({ tmp: 25, hum: 60 });
    expect(est).not.toBeNull();
    expect(Math.abs(est!.value - at), 'value is independent AT rounded to 1 dp').toBeLessThan(0.06);
  });

  it('apparent temperature returns null on missing inputs', () => {
    expect(estimateApparentTemperature({ tmp: 25 })).toBeNull();
    expect(estimateApparentTemperature({ hum: 60 })).toBeNull();
  });

  it('thermal comfort confidence is computed from coverage, not a hardcoded 92', () => {
    const est = calculateThermalComfort({ tmp: 24, hum: 50 });
    expect(est).not.toBeNull();
    // Full coverage (2/2 required inputs) with the shared helper → 85, not 92.
    expect(est!.confidence).toBe(85);
    expect(est!.confidence).not.toBe(92);
  });

  it('AQI returns null without usable EPA pollutants and converts CO ppb→ppm', () => {
    // CO alone IS a valid EPA pollutant — but only once converted from the
    // ppb-canonical stream (lib/units.ts) to the ppm CO table. The old bug
    // fed 9000 ppb straight into the ppm table → clamped to a fake 500
    // "Hazardous". With the conversion: 9000 ppb = 9 ppm → CO AQI 96.
    expect(calculateAQI({ co: 9000 })?.value).toBe(96);
    // MQ135 radio signal alone cannot conjure an EPA AQI.
    expect(calculateAQI({ mq: 0.2 })).toBeNull();
    expect(calculateAQI({})).toBeNull();
    // A single real pollutant still produces an AQI (9.1-35.4 → 51-100).
    expect(calculateAQI({ pm25: 12 })?.value).toBe(56);
  });
});

describe('2026-10-27 estimator audit — correction anchors', () => {
  it('vnh3 emits the Emerson (1975) un-ionized NH₃ FRACTION in %, not ppm-at-assumed-TAN', () => {
    // Anchor 1: at T = pKa, the fraction is exactly 50 % by
    // 1/(1+10^(pKa−pH)). Emerson pKa at wT 25 °C:
    // 0.09018 + 2729.92/298.15 = 9.2464.
    const est50 = estimateNH3({ ph: 9.2464, wT: 25 });
    expect(est50).not.toBeNull();
    expect(est50!.id).toBe('vnh3');
    expect(est50!.unit).toBe('%');
    expect(Math.abs(est50!.value - 50)).toBeLessThan(0.1);

    // Anchor 2: pH 8.5, wT 20 °C → pKa ≈ 9.4026 → 1/(1+10^0.9026) ≈ 11.12 %.
    const est1 = estimateNH3({ ph: 8.5, wT: 20 });
    expect(Math.abs(est1!.value - 11.12)).toBeLessThan(0.05);

    // Anchor 3 (low temperature — where the OLD linearized pKa diverged badly):
    // pH 7.5, wT 10 °C → pKa ≈ 9.7314 → 1/(1+10^2.2314) ≈ 0.58 %.
    const est2 = estimateNH3({ ph: 7.5, wT: 10 });
    expect(Math.abs(est2!.value - 0.58)).toBeLessThan(0.05);

    // Exact-vs-linearized contrast at 0 °C: Emerson pKa ≈ 10.084 → 0.82 % at
    // pH 8; the old linearization (9.25 − 0.0025·(T−25)) would give ≈ 4.64 %.
    const cold = estimateNH3({ ph: 8, wT: 0 });
    expect(cold!.value).toBeGreaterThan(0.5);
    expect(cold!.value).toBeLessThan(1.2); // locks OUT the old linearized value (~4.6)
  });

  it('vnh3 never fabricates an absolute concentration', () => {
    const est = estimateNH3({ ph: 8.5, wT: 20 });
    expect(est!.unit).toBe('%');
    expect(est!.value).toBeLessThanOrEqual(100);
    expect(est!.citation).toMatch(/species fraction only|NOT absolute ppm/i);
    expect(est!.realSensor).toMatch(/TAN/i);
    // A real NH₃ reading suppresses the estimate (real sensor wins).
    expect(estimateNH3({ ph: 8.5, wT: 20, nh3: 0.05 })).toBeNull();
    expect(estimateNH3({ ph: 8.5 })).toBeNull();
    expect(estimateNH3({ wT: 20 })).toBeNull();
  });

  it('vph is DISABLED (UNSUPPORTED_INPUTS): returns null for any inputs', () => {
    expect(estimatepH({ dO: 9, wT: 20, tds: 200 })).toBeNull();
    expect(estimatepH({})).toBeNull();
  });

  it('vtb is DISABLED (UNSUPPORTED_INPUTS): returns null for any inputs', () => {
    expect(estimateTurbidity({ tds: 200, dO: 9, ph: 7.2, wT: 20 })).toBeNull();
    expect(estimateTurbidity({})).toBeNull();
  });

  it('vwbgt is re-attributed to the BOM sWBGT approximation, renamed and disclaimed', () => {
    const est = estimateWBGT({ tmp: 35, hum: 80 });
    expect(est).not.toBeNull();
    expect(est!.name).toBe('WBGT (shade, est.)');
    // sWBGT = 0.567·Ta + 0.393·e_a + 3.94; at 35 °C/80 % → ≈ 41.4 °C
    // (e_a ≈ 44.8 hPa via the same Magnus constants).
    expect(Math.abs(est!.value - 41.4)).toBeLessThan(0.1);
    // Attribution: NOT Stull 2011 (Stull is wet-bulb temperature); no globe term.
    expect(est!.citation).toMatch(/NOT Stull 2011/);
    expect(est!.formula).toMatch(/sWBGT/);
    expect(metadata.find(m => m.id === 'vwbgt')!.citation).toMatch(/sWBGT|BOM/);
  });

  it('vepd is renamed to make its proxy nature explicit', () => {
    const meta = metadata.find(m => m.id === 'vepd')!;
    expect(meta.name).toBe('Pollution Density (proxy)');
    expect(meta.citation).toMatch(/project-defined|experimental/i);
  });

  it('21 registry entries; vph + vtb never emit; tier-4 unlock = vdo + vnh3', () => {
    expect(ALL_ESTIMATORS.length).toBe(21);
    expect(metadata.length).toBe(21);
    const ids = new Set(metadata.map(m => m.id));
    expect(ids.size).toBe(21);
    expect(metadata.map(m => m.id).sort()).toEqual(Object.keys(ESTIMATOR_AUDIT).sort());
    // Full estimator-input set → 19 emitted (no disabled/no suppressed estimates).
    const readings = { tmp: 25, hum: 50, mq: 0.3, light: 20000, wT: 20, ph: 7.2, tds: 200 };
    const emitted = ALL_ESTIMATORS.map(e => e(readings)?.id).filter(Boolean);
    expect(emitted.length).toBe(19);
    expect(emitted).toContain('vdo');
    expect(emitted).toContain('vnh3');
    const tier4 = ALL_ESTIMATORS.map(e => e(readings)).filter(
      (r): r is NonNullable<typeof r> => r !== null && r.tier === 4,
    );
    expect(tier4.map(r => r.id).sort()).toEqual(['vdo', 'vnh3']);
  });
});
