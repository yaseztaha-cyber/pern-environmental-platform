/**
 * Cross-runtime parity (E3.2) — frontend side.
 * Locks the canonical EHI category bands (scientific-ehi.ts) and the EPA
 * PM2.5 AQI table (epa-standards.ts) to the shared vectors in
 * parity-fixtures/ehi-aqi.json. The backend locks the same EHI bands via
 * pern-backend/__tests__/ehi-aqi-parity.test.js.
 *
 * The vectors are additionally re-derived by an INDEPENDENT oracle below —
 * a straight piecewise-interpolation implementation of the official EPA
 * formula (89 FR 16202, 2024 PM2.5 table) with NO import of epa-standards —
 * so the locked table cannot silently drift from the published rule.
 */

import { describe, it, expect } from 'vitest';
import { epaAQI, epaAQIMulti } from '../lib/epa-standards';
import { ehiCategory, pm25ToAqi } from '../lib/scientific-ehi';
import fixture from '../../../parity-fixtures/ehi-aqi.json';

// ── Independent oracle (do NOT import epa-standards here) ──────────────────
// 2024 PM2.5 24-h breakpoints, µg/m³ (cLow, cHigh, iLow, iHigh).
const ORACLE_BP: Array<[number, number, number, number]> = [
  [0.0, 9.0, 0, 50],
  [9.1, 35.4, 51, 100],
  [35.5, 55.4, 101, 150],
  [55.5, 125.4, 151, 200],
  [125.5, 225.4, 201, 300],
  [225.5, 325.4, 301, 500],
];

function oracleAqi(c: number | null | undefined): number | null {
  if (c === null || c === undefined || !Number.isFinite(c) || c < 0) return null;
  // Official convention: PM2.5 is truncated to the 0.1 µg/m³ reporting
  // precision before lookup (89 FR 16202) — with 1-dp brackets this makes
  // the open gaps (9.0, 9.1) unreachable.
  const t = Math.floor(c * 10) / 10;
  for (const [cl, ch, il, ih] of ORACLE_BP) {
    if (t >= cl && t <= ch) return Math.round(((ih - il) / (ch - cl)) * (t - cl) + il);
  }
  const lastHigh = ORACLE_BP[ORACLE_BP.length - 1][1];
  return t > lastHigh ? 500 : 0;
}

describe('EHI/AQI parity (frontend ↔ shared fixture)', () => {
  it('EPA PM2.5 AQI vectors match the locked table', () => {
    for (const { pm25, aqi } of fixture.aqiPm25) {
      expect(epaAQI(pm25), `pm25 ${pm25}`).toBe(aqi);
    }
  });

  it('locked vectors equal the independent 2024-rule oracle', () => {
    for (const { pm25, aqi } of fixture.aqiPm25) {
      expect(oracleAqi(pm25), `pm25 ${pm25}`).toBe(aqi);
      expect(epaAQI(pm25), `pm25 ${pm25}`).toBe(oracleAqi(pm25));
    }
  });

  it('epaAQI agrees with the oracle on interior probes and boundaries', () => {
    const probes: number[] = [
      0, 1, 4.5, 8.99, 9, 9.09, 12, 20, 35.4, 35.5, 45, 55.39, 55.5, 80,
      125.39, 125.5, 175, 225.39, 225.5, 260, 325.39, 325.5, 400, 600,
    ];
    for (const c of probes) {
      expect(epaAQI(c), `probe ${c}`).toBe(oracleAqi(c));
    }
  });

  it('PM2.5 readings truncate to the 0.1 µg/m³ reporting precision (89 FR 16202)', () => {
    // 9.09 → 9.0 → Good band (interpolation 50/9×9.0 = 50), never the
    // open-gap Moderate side.
    expect(epaAQI(9.09)).toBe(50);
    expect(oracleAqi(9.09)).toBe(50);
  });

  it('epaAQI is null-safe (never fabricates AQI 0)', () => {
    expect(epaAQI(null)).toBeNull();
    expect(epaAQI(undefined)).toBeNull();
    expect(epaAQI(NaN)).toBeNull();
    expect(epaAQI(-1)).toBeNull();
    expect(epaAQI(9)).toBe(50);
  });

  it('epaAQIMulti returns null when no pollutant is available', () => {
    expect(epaAQIMulti({})).toBeNull();
    expect(epaAQIMulti({ pm25: null, o3: undefined, so2: NaN as unknown as number })).toBeNull();
    expect(epaAQIMulti({ pm25: 12 })).toBe(56);
  });

  it('pm25ToAqi delegates to the canonical EPA table (no second table)', () => {
    for (const { pm25 } of fixture.aqiPm25) {
      expect(pm25ToAqi(pm25), `pm25 ${pm25}`).toBe(epaAQI(pm25) as number);
    }
  });

  it('EHI category bands match the locked bands', () => {
    for (const { score, category } of fixture.ehiCategory) {
      expect(ehiCategory(score), `score ${score}`).toBe(category);
    }
  });
});
