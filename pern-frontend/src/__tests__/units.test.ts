import { describe, it, expect } from 'vitest';
import { ppbToMicrograms, microgramsToPpb, msToKmh, kmhToMs } from '../lib/units';
import { whoCompliance, WHO_GUIDELINES } from '../lib/epa-standards';

describe('frontend units mirror (canonical contract)', () => {
  it('converts ppb ↔ µg/m³ at 25 °C with molar masses', () => {
    expect(ppbToMicrograms(1000, 'co')).toBeCloseTo(1145.6, 0);
    expect(microgramsToPpb(40, 'no2')).toBeCloseTo(21.26, 1);
  });

  it('returns null for gases without a known molar mass', () => {
    expect(ppbToMicrograms(10, 'pm25')).toBeNull();
    expect(microgramsToPpb(10, 'voc')).toBeNull();
  });

  it('converts m/s ↔ km/h', () => {
    expect(msToKmh(10)).toBeCloseTo(36, 5);
    expect(kmhToMs(36)).toBeCloseTo(10, 5);
  });
});

describe('whoCompliance converts before comparing', () => {
  it('does not flag clean air', () => {
    expect(whoCompliance({ pm25: 10, no2: 10, o3: 40, so2: 5, co: 500 })).toEqual([]);
  });

  it('flags PM against the µg/m³ guideline directly', () => {
    expect(whoCompliance({ pm25: 20 })).toHaveLength(1);
  });

  it('treats NO₂ ppb correctly: 60 ppb (~112 µg/m³) exceeds the 25 µg/m³ guideline', () => {
    // 60 ppb → 60 × 46.0055 / 24.45 ≈ 112.9 µg/m³
    const flagged = whoCompliance({ no2: 60 });
    expect(flagged).toHaveLength(1);
    expect(flagged[0]).toContain('NO₂');
  });

  it('does not flag NO₂ below the guideline: 10 ppb ≈ 18.8 µg/m³ < 25', () => {
    expect(whoCompliance({ no2: 10 })).toEqual([]);
  });

  it('treats CO ppb against the 4 mg/m³ guideline (≈3492 ppb)', () => {
    expect(whoCompliance({ co: 3000 })).toEqual([]);
    const flagged = whoCompliance({ co: 4000 });
    expect(flagged).toHaveLength(1);
    expect(flagged[0]).toContain('CO');
  });

  it('guideline values carry their units', () => {
    expect(WHO_GUIDELINES.no2.unit).toBe('µg/m³');
    expect(WHO_GUIDELINES.co.unit).toBe('mg/m³');
  });
});
