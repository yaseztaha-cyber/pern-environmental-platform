const { sanitizeSensors, MAX_SENSOR_KEYS } = require('../lib/sensor-validation');

describe('sanitizeSensors (B3 fabricated-value rejection)', () => {
  it('accepts finite numeric values unchanged', () => {
    const r = sanitizeSensors({ pm25: 12.5, tmp: -20, ph: 7.2 });
    expect(r.rejected).toEqual({});
    expect(r.accepted).toEqual({ pm25: 12.5, tmp: -20, ph: 7.2 });
    expect(r.reason).toBeUndefined();
  });

  it('converts numeric strings (JSON bridges often quote values)', () => {
    const r = sanitizeSensors({ pm25: '12.5' });
    expect(r.accepted.pm25).toBe(12.5);
    expect(r.rejected).toEqual({});
  });

  it('rejects null instead of coercing it to 0 (firmware sensor-error marker)', () => {
    const r = sanitizeSensors({ tmp: 24, pm25: null });
    expect(r.accepted).toEqual({ tmp: 24 });
    expect(r.rejected.pm25).toMatch(/not a finite number/);
  });

  it('rejects booleans', () => {
    const r = sanitizeSensors({ co2: true });
    expect(r.accepted).toEqual({});
    expect(r.rejected.co2).toMatch(/not a finite number/);
    expect(r.reason).toBe('no valid sensor values');
  });

  it('rejects NaN and Infinity', () => {
    const r = sanitizeSensors({ a: Number.NaN, b: Infinity, c: -Infinity });
    expect(Object.keys(r.accepted)).toHaveLength(0);
    expect(r.rejected.a).toMatch(/not a finite number/);
    expect(r.rejected.b).toMatch(/not a finite number/);
    expect(r.rejected.c).toMatch(/not a finite number/);
  });

  it('rejects empty and whitespace-only strings', () => {
    const r = sanitizeSensors({ pm25: '', co2: '   ' });
    expect(r.rejected.pm25).toBe('empty string');
    expect(r.rejected.co2).toBe('empty string');
  });

  it('rejects negative values for non-negative parameters', () => {
    expect(sanitizeSensors({ pm25: -5 }).rejected.pm25).toMatch(/range|negative/);
    expect(sanitizeSensors({ co2: -400 }).rejected.co2).toMatch(/range|negative/);
    expect(sanitizeSensors({ hum: -1 }).rejected.hum).toMatch(/range|negative/);
    expect(sanitizeSensors({ mq135: -0.1 }).rejected.mq135).toMatch(/negative/);
    expect(sanitizeSensors({ light: -3 }).rejected.light).toMatch(/negative/);
  });

  it('enforces physical upper bounds (pm, co2, hum, pressure, wind)', () => {
    expect(sanitizeSensors({ pm25: 10001 }).rejected.pm25).toMatch(/range/);
    expect(sanitizeSensors({ co2: 100001 }).rejected.co2).toMatch(/range/);
    expect(sanitizeSensors({ hum: 101 }).rejected.hum).toMatch(/range/);
    expect(sanitizeSensors({ pressure: 5 }).rejected.pressure).toMatch(/range/);
    expect(sanitizeSensors({ wind_speed: 150 }).rejected.wind_speed).toMatch(/range/);
  });

  it('enforces ph 0-14 and accepts the full legitimate range', () => {
    expect(sanitizeSensors({ ph: 14.5 }).rejected.ph).toMatch(/range/);
    expect(sanitizeSensors({ ph: -0.1 }).rejected.ph).toMatch(/range/);
    expect(sanitizeSensors({ ph: 0 }).accepted.ph).toBe(0);
    expect(sanitizeSensors({ ph: 14 }).accepted.ph).toBe(14);
    expect(sanitizeSensors({ ph: 7.2 }).accepted.ph).toBe(7.2);
  });

  it('accepts negative temperatures within physical range', () => {
    expect(sanitizeSensors({ tmp: -20 }).accepted.tmp).toBe(-20);
    expect(sanitizeSensors({ tmp: -91 }).rejected.tmp).toMatch(/range/);
  });

  it('accepts unknown parameters with finite values (no invented limits)', () => {
    const r = sanitizeSensors({ custom_metric: 42.5 });
    expect(r.accepted.custom_metric).toBe(42.5);
    expect(r.rejected).toEqual({});
  });

  it('rejects invalid keys (charset and length)', () => {
    expect(sanitizeSensors({ 'bad key!': 1 }).rejected['bad key!']).toBe('invalid sensor key');
    expect(sanitizeSensors({ '1starts_with_digit': 1 }).rejected['1starts_with_digit']).toBe('invalid sensor key');
    const longKey = 'k' + 'x'.repeat(41);
    expect(sanitizeSensors({ [longKey]: 1 }).rejected[longKey]).toBe('invalid sensor key');
  });

  it(`caps payloads at ${MAX_SENSOR_KEYS} keys`, () => {
    const sensors = {};
    for (let i = 0; i < MAX_SENSOR_KEYS + 1; i++) sensors[`k${i}`] = i;
    const r = sanitizeSensors(sensors);
    expect(Object.keys(r.accepted)).toHaveLength(MAX_SENSOR_KEYS);
    expect(r.rejected[`k${MAX_SENSOR_KEYS}`]).toMatch(/exceeds/);
  });

  it('reports mixed payloads per-key without dropping valid values', () => {
    const r = sanitizeSensors({ tmp: 24, pm25: null, ph: 99, co2: '410' });
    expect(r.accepted).toEqual({ tmp: 24, co2: 410 });
    expect(Object.keys(r.rejected).sort()).toEqual(['ph', 'pm25']);
    expect(r.reason).toBeUndefined();
  });

  it('rejects non-object sensors with a reason', () => {
    expect(sanitizeSensors(null).reason).toBe('sensors must be an object');
    expect(sanitizeSensors([1, 2]).reason).toBe('sensors must be an object');
    expect(sanitizeSensors('123').reason).toBe('sensors must be an object');
  });

  it('rejects empty sensor objects with a reason', () => {
    const r = sanitizeSensors({});
    expect(r.reason).toBe('sensors is empty');
    expect(r.accepted).toEqual({});
  });
});
