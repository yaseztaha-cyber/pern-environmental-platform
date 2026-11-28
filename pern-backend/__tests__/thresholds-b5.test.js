const { SENSOR_THRESHOLDS, assessSensorStatus } = require('../services/analysis-engine');

describe('B5 thresholds with references', () => {
  it('mq/mq135 have no thresholds (scale is per-device calibrated)', () => {
    expect(SENSOR_THRESHOLDS.mq).toBeUndefined();
    expect(SENSOR_THRESHOLDS.mq135).toBeUndefined();
    expect(assessSensorStatus('mq', 0.9)).toBeNull();
    expect(assessSensorStatus('mq135', 450)).toBeNull();
  });

  it('every threshold entry cites a basis and a reference', () => {
    for (const [key, t] of Object.entries(SENSOR_THRESHOLDS)) {
      expect(['standard', 'application'], `${key}.basis`).toContain(t.basis);
      expect(typeof t.ref, `${key}.ref`).toBe('string');
      expect(t.ref.length, `${key}.ref`).toBeGreaterThan(10);
    }
  });

  it('standard-backed values map to their published sources', () => {
    expect(SENSOR_THRESHOLDS.pm25.warn).toBe(35);
    expect(SENSOR_THRESHOLDS.pm25.ref).toMatch(/EPA AQI/);
    expect(SENSOR_THRESHOLDS.pm10.warn).toBe(45);
    expect(SENSOR_THRESHOLDS.pm10.ref).toMatch(/WHO/);
    expect(SENSOR_THRESHOLDS.co.warn).toBe(9000);
    expect(SENSOR_THRESHOLDS.co.crit).toBe(35000);
    expect(SENSOR_THRESHOLDS.co.ref).toMatch(/NAAQS/);
    expect(SENSOR_THRESHOLDS.no2.ref).toMatch(/NAAQS/);
    expect(SENSOR_THRESHOLDS.o3.ref).toMatch(/NAAQS/);
    expect(SENSOR_THRESHOLDS.so2.ref).toMatch(/EPA/);
    expect(SENSOR_THRESHOLDS.nh3.ref).toMatch(/NIOSH|OSHA/);
    expect(SENSOR_THRESHOLDS.tds.ref).toMatch(/EPA/);
    expect(SENSOR_THRESHOLDS.ph.ref).toMatch(/EPA/);
    expect(SENSOR_THRESHOLDS.co2.ref).toMatch(/ASHRAE/);
  });

  it('assessSensorStatus surfaces basis + ref in its result', () => {
    const a = assessSensorStatus('pm25', 60);
    expect(a.status).toBe('critical');
    expect(a.basis).toBe('standard');
    expect(a.ref).toMatch(/EPA/);

    const b = assessSensorStatus('hum', 80);
    expect(b.status).toBe('warning');
    expect(b.basis).toBe('application');
    expect(b.ref).toBeTruthy();
  });

  it('CO critical now maps to the NAAQS 1-h standard (was an uncited 25 ppm)', () => {
    expect(assessSensorStatus('co', 26000).status).toBe('warning');
    expect(assessSensorStatus('co', 36000).status).toBe('critical');
  });
});
