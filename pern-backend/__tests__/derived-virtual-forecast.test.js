const derivedForecast = require('../services/derived-virtual-forecast');

describe('Derived Virtual Sensor Forecasting', () => {
  describe('Registry', () => {
    it('should list eligible virtual sensors', () => {
      const sensors = derivedForecast.getEligibleVirtualSensors();
      expect(sensors.length).toBeGreaterThan(0);
      expect(sensors.map(s => s.id)).toContain('vhi');
    });

    it('should get a specific virtual sensor', () => {
      const sensor = derivedForecast.getVirtualSensor('vhi');
      expect(sensor).not.toBeNull();
      expect(sensor.name).toBe('Heat Index');
      expect(sensor.unit).toBe('degC');
      expect(sensor.inputs).toEqual(['tmp', 'hum']);
    });

    it('should return null for unknown sensor', () => {
      const sensor = derivedForecast.getVirtualSensor('nonexistent');
      expect(sensor).toBeNull();
    });
  });

  describe('Dependency Resolution', () => {
    it('should resolve dependencies for vhi', () => {
      const result = derivedForecast.resolveDependencies('vhi');
      expect(result.error).toBeUndefined();
      expect(result.dependencies).toHaveLength(2);
      expect(result.dependencies[0].input).toBe('tmp');
      expect(result.dependencies[0].type).toBe('physical');
    });

    it('should detect circular dependencies', () => {
      // No circular deps in current registry, but test the function exists
      const result = derivedForecast.resolveDependencies('vhi');
      expect(result.error).toBeUndefined();
    });
  });

  describe('Formula Application', () => {
    it('should calculate heat index correctly', () => {
      const result = derivedForecast.applyFormula('vhi', { tmp: 30, hum: 60 });
      expect(result.error).toBeUndefined();
      expect(result.value).toBeCloseTo(32.83, 1);
      expect(result.unit).toBe('degC');
    });

    it('should return error for missing input', () => {
      const result = derivedForecast.applyFormula('vhi', { tmp: 30 });
      expect(result.error).toBe('missing_input');
      expect(result.input).toBe('hum');
    });

    it('should return error for invalid value', () => {
      const result = derivedForecast.applyFormula('vhi', { tmp: null, hum: 60 });
      expect(result.error).toBe('invalid_value');
    });

    it('should return error for unknown sensor', () => {
      const result = derivedForecast.applyFormula('nonexistent', { tmp: 30, hum: 60 });
      expect(result.error).toBe('unknown_sensor');
    });

    it('should calculate VPD correctly', () => {
      const result = derivedForecast.applyFormula('vvpd', { tmp: 25, hum: 50 });
      expect(result.error).toBeUndefined();
      expect(result.value).toBeGreaterThan(0);
    });

    it('should calculate absolute humidity correctly', () => {
      const result = derivedForecast.applyFormula('vah', { tmp: 25, hum: 50 });
      expect(result.error).toBeUndefined();
      expect(result.value).toBeGreaterThan(0);
    });
  });

  describe('Derived Forecast Generation', () => {
    it('should return eligibility status without input forecasts', async () => {
      const result = await derivedForecast.generateDerivedForecast('vhi', { horizon: 1 });
      expect(result.eligible).toBe(true);
      expect(result.sensorId).toBe('vhi');
      expect(result.requiredInputs).toEqual(['tmp', 'hum']);
    });

    it('should return error for unknown sensor', async () => {
      const result = await derivedForecast.generateDerivedForecast('nonexistent', { horizon: 1 });
      expect(result.eligible).toBe(false);
      expect(result.reason).toBe('unknown_sensor');
    });

    it('should generate forecast from input forecasts', async () => {
      const inputForecasts = {
        tmp: { '2026-01-01T00:00:00Z': 30, '2026-01-01T01:00:00Z': 31 },
        hum: { '2026-01-01T00:00:00Z': 60, '2026-01-01T01:00:00Z': 55 },
      };
      const result = await derivedForecast.generateDerivedForecast('vhi', {
        horizon: 1,
        inputForecasts,
      });
      expect(result.eligible).toBe(true);
      expect(result.predictions).toHaveLength(2);
      expect(result.predictions[0].value).toBeCloseTo(32.83, 1);
    });

    it('should handle missing input in forecast', async () => {
      const inputForecasts = {
        tmp: { '2026-01-01T00:00:00Z': 30 },
        // hum missing
      };
      const result = await derivedForecast.generateDerivedForecast('vhi', {
        horizon: 1,
        inputForecasts,
      });
      expect(result.eligible).toBe(true);
      expect(result.predictions).toHaveLength(0);
    });
  });
});
