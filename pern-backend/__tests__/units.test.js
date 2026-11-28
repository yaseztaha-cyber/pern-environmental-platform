/**
 * Canonical unit contract tests (F-07 / B1).
 */
const {
  CANONICAL_UNITS,
  normalizeUnit,
  unitFor,
  convertValue,
  toCanonical,
} = require('../lib/units');

describe('normalizeUnit', () => {
  it('normalizes µg/m³ spellings', () => {
    expect(normalizeUnit('µg/m³')).toBe('ug/m3');
    expect(normalizeUnit('UG/M3')).toBe('ug/m3');
    expect(normalizeUnit(' μg/m3 ')).toBe('ug/m3');
    expect(normalizeUnit('microgram/m3')).toBe('ug/m3');
  });

  it('normalizes gas and speed spellings', () => {
    expect(normalizeUnit('PPB')).toBe('ppb');
    expect(normalizeUnit('ppm')).toBe('ppm');
    expect(normalizeUnit('KMH')).toBe('km/h');
    expect(normalizeUnit('m/s')).toBe('m/s');
    expect(normalizeUnit('°C')).toBe('C');
  });

  it('maps dimensionless spellings to the unitless token', () => {
    expect(normalizeUnit('ratio')).toBe('');
    expect(normalizeUnit('unitless')).toBe('');
    expect(normalizeUnit('iaqi')).toBe('iaqi');
  });

  it('returns null only when no unit is declared', () => {
    expect(normalizeUnit(null)).toBeNull();
    expect(normalizeUnit(undefined)).toBeNull();
    expect(normalizeUnit('')).toBeNull();
  });

  it('preserves unrecognized spellings verbatim (never guessed)', () => {
    expect(normalizeUnit('furlongs')).toBe('furlongs');
  });
});

describe('convertValue', () => {
  it('converts ppb ↔ ug/m3 using molar mass at 25 °C', () => {
    // CO: 1 ppb → 28.01 / 24.45 = 1.1456 ug/m3
    expect(convertValue(1, 'ppb', 'ug/m3', 'co')).toBeCloseTo(1.1456, 3);
    // NO2: 40 ug/m3 → 40 × 24.45 / 46.0055 = 21.26 ppb
    expect(convertValue(40, 'ug/m3', 'ppb', 'no2')).toBeCloseTo(21.26, 1);
  });

  it('converts ppm ↔ ppb', () => {
    expect(convertValue(9, 'ppm', 'ppb', 'co')).toBe(9000);
    expect(convertValue(9000, 'ppb', 'ppm', 'co')).toBe(9);
  });

  it('converts m/s ↔ km/h', () => {
    expect(convertValue(10, 'm/s', 'km/h', 'wind_speed')).toBeCloseTo(36, 5);
    expect(convertValue(36, 'km/h', 'm/s', 'wind_speed')).toBeCloseTo(10, 5);
  });

  it('returns null when no validated conversion exists', () => {
    expect(convertValue(5, 'iaqi', 'ug/m3', 'pm25')).toBeNull();
    expect(convertValue(5, 'ppb', 'ug/m3', 'pm25')).toBeNull();
    expect(convertValue(5, 'furlongs', 'm/s', 'wind_speed')).toBeNull();
    expect(convertValue(5, 'ug/m3', 'NTU', 'tb')).toBeNull();
  });
});

describe('unitFor', () => {
  it('resolves aliases to canonical units', () => {
    expect(unitFor('tmp')).toBe('C');
    expect(unitFor('hum')).toBe('%');
    expect(unitFor('wt')).toBe('C');
    expect(unitFor('do')).toBe('mg/L');
  });

  it('returns null for unknown parameters', () => {
    expect(unitFor('unobtainium')).toBeNull();
  });

  it('covers every key the adapters and firmware emit', () => {
    for (const key of ['pm25', 'pm10', 'co', 'no2', 'so2', 'o3', 'ch4', 'hcho',
      'co2', 'temperature', 'humidity', 'wind', 'wind_speed', 'pressure',
      'frp', 'brightness', 'aqi', 'aerosol_index', 'ph', 'tds', 'dO', 'tb', 'sm', 'wT', 'mq']) {
      expect(CANONICAL_UNITS).toHaveProperty(key);
    }
  });
});

describe('toCanonical', () => {
  it('converts a declared µg/m³ gas value to canonical ppb and keeps the source unit', () => {
    const r = toCanonical('no2', 40, 'µg/m³');
    expect(r.unit).toBe('ppb');
    expect(r.value).toBeCloseTo(21.26, 1);
    expect(r.unit_source).toBe('declared');
    expect(r.source_unit).toBe('ug/m3');
  });

  it('keeps IAQI values as indices — never converts to a concentration', () => {
    const r = toCanonical('pm25', 62, 'iaqi');
    expect(r.value).toBe(62);
    expect(r.unit).toBe('iaqi');
  });

  it('applies documented assumptions to bare numbers', () => {
    const r = toCanonical('pm25', 12, null);
    expect(r.unit).toBe('ug/m3');
    expect(r.unit_source).toBe('assumed');
  });

  it('labels undeclared unknown parameters honestly', () => {
    const r = toCanonical('mystery', 7, null);
    expect(r.unit).toBe('');
    expect(r.unit_source).toBe('unknown');
    expect(r.source_unit).toBeNull();
  });

  it('keeps unrecognized declared units verbatim', () => {
    const r = toCanonical('pm25', 7, 'furlongs');
    expect(r.value).toBe(7);
    expect(r.unit).toBe('furlongs');
    expect(r.unit_source).toBe('declared');
  });

  it('passes through values already in canonical units', () => {
    const r = toCanonical('co', 300, 'ppb');
    expect(r.value).toBe(300);
    expect(r.unit).toBe('ppb');
  });

  it('converts km/h to canonical m/s for wind', () => {
    const r = toCanonical('wind_speed', 36, 'km/h');
    expect(r.value).toBeCloseTo(10, 5);
    expect(r.unit).toBe('m/s');
    expect(r.source_unit).toBe('km/h');
  });
});
