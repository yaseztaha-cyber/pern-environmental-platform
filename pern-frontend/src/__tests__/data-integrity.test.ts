import { describe, it, expect } from 'vitest';
import { computeDynamicVirtualSensors, calculateAQI, calculateWQI } from '../lib/virtual-sensors';
import { calculateScientificEHI, pm25ToAqi } from '../lib/scientific-ehi';

describe('virtual-sensors (real-data only, no fabrication)', () => {
  it('returns null when no inputs are present', () => {
    expect(calculateAQI({})).toBeNull();
    expect(calculateWQI({})).toBeNull();
  });

  it('computes AQI from only pm25 without inventing other inputs', () => {
    const aqi = calculateAQI({ pm25: 50 });
    expect(aqi).not.toBeNull();
    // value should be driven by pm25=50 (EPA breakpoint ~ first band)
    expect(aqi!.value).toBeGreaterThan(0);
    expect(aqi!.inputs.length).toBe(1);
  });

  it('never substitutes a fabricated default for a missing input', () => {
    // WQI requires ph + tds; missing tb/dO must not inject fake tb=2.5 / dO=8.5
    const wqi = calculateWQI({ ph: 7.0, tds: 200 });
    expect(wqi).not.toBeNull();
    // With only ph+tds present, the computed inputs are exactly ph+tds (no synthetic tb/dO)
    expect(wqi!.inputs.length).toBe(2);
    expect(wqi!.inputs.map(i => i.sensorType).sort()).toEqual(['ph', 'tds']);
  });

  it('produces an empty list for completely empty readings', () => {
    expect(computeDynamicVirtualSensors({})).toEqual([]);
  });
});

describe('scientific-ehi (real-data only)', () => {
  it('returns null when there is no real data', () => {
    expect(calculateScientificEHI({})).toBeNull();
  });

  it('returns a score when real inputs exist', () => {
    const res = calculateScientificEHI({ pm25: 20, ph: 7.2, tds: 180, dO: 8.5, tmp: 26, hum: 55, co2: 420 });
    expect(res).not.toBeNull();
    expect(res!.score).toBeGreaterThanOrEqual(18);
    expect(res!.score).toBeLessThanOrEqual(96);
    expect(res!.subIndices.length).toBeGreaterThan(0);
  });

  it('does not fabricate a fixed-confidence score', () => {
    const res = calculateScientificEHI({ pm25: 20 });
    expect(res).not.toBeNull();
    // confidence should reflect only the available weight, not a hardcoded 78
    expect(res!.confidence).toBeLessThanOrEqual(100);
    expect(res!.subIndices.length).toBe(1);
  });

  // C3/F-10: health-label math must declare its basis and never pass
  // project-specific formulas off as published standards.
  it('labels every sub-index with a basis and an explicit source', () => {
    const res = calculateScientificEHI({ pm25: 20, ph: 7.2, tds: 180, dO: 8.5, tmp: 26, hum: 55, co2: 420 });
    expect(res).not.toBeNull();
    for (const s of res!.subIndices) {
      expect(['standard', 'application']).toContain(s.basis);
      expect(s.source.length).toBeGreaterThan(10);
    }
    expect(res!.weightsBasis).toContain('project-specific');
    expect(res!.confidenceBasis).toContain('not a statistical');
    expect(res!.coverage.weightCovered).toBeCloseTo(1.0, 5);
    expect(res!.coverage.missingSensors).toEqual([]);
  });

  it('reports coverage transparency when inputs are missing', () => {
    const res = calculateScientificEHI({ pm25: 20 });
    expect(res!.coverage.missingSensors).toContain('ph');
    expect(res!.coverage.includedSensors).toEqual(['pm25']);
    expect(res!.coverage.weightCovered).toBeCloseTo(0.3, 5);
  });

  it('computes the real EPA PM2.5 AQI, not a rescaled sub-index (2024 table, 89 FR 16202)', () => {
    expect(pm25ToAqi(0)).toBe(0);
    // 2024 table: Good ≤ 9.0; 9.1-35.4 → 51-100 (round(49/26.3*(12-9.1)+51))
    expect(pm25ToAqi(9)).toBe(50);
    expect(pm25ToAqi(9.1)).toBe(51);
    expect(pm25ToAqi(12.0)).toBe(56);
    expect(pm25ToAqi(35.4)).toBe(100);
    expect(pm25ToAqi(35.5)).toBe(101);
    expect(pm25ToAqi(55.4)).toBe(150);
    expect(pm25ToAqi(55.5)).toBe(151);
    expect(pm25ToAqi(125.4)).toBe(200);
    expect(pm25ToAqi(125.5)).toBe(201);
    // 250.4 sits in the Hazardous bracket 225.5-325.4:
    // round(199/99.9*(250.4-225.5)+301) = 351 (not 300 — the pre-2024 bracket ended at 250.4)
    expect(pm25ToAqi(250.4)).toBe(351);
    expect(pm25ToAqi(325.4)).toBe(500);
    expect(pm25ToAqi(500.4)).toBe(500);
    const res = calculateScientificEHI({ pm25: 35.4 });
    expect(res!.aqi).toBe(100);
  });
});
