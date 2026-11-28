/**
 * Derived Virtual Sensor Forecasting Service
 * 
 * Implements formula-derived virtual sensor forecasting by:
 * 1. Loading registered virtual sensor formulas and dependencies
 * 2. Retrieving physical input forecasts
 * 3. Aligning timestamps
 * 4. Applying the actual registered formula
 * 5. Validating outputs
 * 6. Returning with provenance
 */

const logger = require('../utils/logger');

// Virtual sensor registry - mirrors frontend formulas
// Each entry defines: id, name, unit, formula (as JS function), required inputs, output range
const VIRTUAL_SENSOR_REGISTRY = {
  vhi: {
    id: 'vhi',
    name: 'Heat Index',
    unit: 'degC',
    formula: (inputs) => {
      const T = inputs.tmp; // temperature degC
      const RH = inputs.hum; // relative humidity %
      if (T == null || RH == null) return null;
      // Rothfusz regression (NWS)
      const c1 = -8.78469475556;
      const c2 = 1.61139411;
      const c3 = 2.33854883889;
      const c4 = -0.14611605;
      const c5 = -0.012308094;
      const c6 = -0.0164248277778;
      const c7 = 0.002211732;
      const c8 = 0.00072546;
      const c9 = -0.000003582;
      const hi = c1 + c2*T + c3*RH + c4*T*RH + c5*T*T + c6*RH*RH + c7*T*T*RH + c8*T*RH*RH + c9*T*T*RH*RH;
      return hi;
    },
    inputs: ['tmp', 'hum'],
    outputRange: [-50, 80],
    limitations: ['Requires calibrated temperature and humidity sensors', 'Formula valid for T >= 27degC and RH >= 40%'],
    category: 'A',
  },
  vat: {
    id: 'vat',
    name: 'Apparent Temperature',
    unit: 'degC',
    formula: (inputs) => {
      const T = inputs.tmp;
      const RH = inputs.hum;
      const V = inputs.wind || 0;
      if (T == null || RH == null) return null;
      // Steadman apparent temperature
      const e = (RH / 100) * 6.105 * Math.exp(17.27 * T / (237.7 + T));
      const at = T + 0.33 * e - 0.7 * V - 4.0;
      return at;
    },
    inputs: ['tmp', 'hum', 'wind'],
    outputRange: [-50, 80],
    limitations: ['Wind speed optional (defaults to 0)', 'Requires calibrated temperature and humidity'],
    category: 'A',
  },
  vwbgt: {
    id: 'vwbgt',
    name: 'Wet Bulb Globe Temperature',
    unit: 'degC',
    formula: (inputs) => {
      const T = inputs.tmp;
      const RH = inputs.hum;
      const SR = inputs.solar || 0;
      if (T == null || RH == null) return null;
      // Stull WBGT approximation
      const Tw = T * Math.atan(0.151977 * Math.sqrt(RH + 8.313659)) + Math.atan(T + RH) - Math.atan(RH - 1.676331) + 0.00391838 * Math.pow(RH, 1.5) * Math.atan(0.023101 * RH) - 4.686035;
      const Tg = T + 0.0175 * (SR || 0) - 0.2; // simplified globe temp
      const wbgt = 0.7 * Tw + 0.2 * Tg + 0.1 * T;
      return wbgt;
    },
    inputs: ['tmp', 'hum', 'solar'],
    outputRange: [-20, 50],
    limitations: ['Solar radiation optional (defaults to 0)', 'Simplified globe temperature'],
    category: 'A',
  },
  vvpd: {
    id: 'vvpd',
    name: 'Vapor Pressure Deficit',
    unit: 'kPa',
    formula: (inputs) => {
      const T = inputs.tmp;
      const RH = inputs.hum;
      if (T == null || RH == null) return null;
      const es = 0.6108 * Math.exp(17.27 * T / (T + 237.3));
      const ea = es * (RH / 100);
      const vpd = es - ea;
      return vpd;
    },
    inputs: ['tmp', 'hum'],
    outputRange: [0, 10],
    limitations: ['Requires calibrated temperature and humidity sensors'],
    category: 'A',
  },
  vah: {
    id: 'vah',
    name: 'Absolute Humidity',
    unit: 'g/m³',
    formula: (inputs) => {
      const T = inputs.tmp;
      const RH = inputs.hum;
      if (T == null || RH == null) return null;
      const es = 6.112 * Math.exp(17.67 * T / (T + 243.5));
      const e = es * (RH / 100);
      const ah = (e * 2.1674) / (273.15 + T);
      return ah;
    },
    inputs: ['tmp', 'hum'],
    outputRange: [0, 50],
    limitations: ['Requires calibrated temperature and humidity sensors'],
    category: 'A',
  },
};

function getRegistry() {
  return VIRTUAL_SENSOR_REGISTRY;
}

function getVirtualSensor(id) {
  return VIRTUAL_SENSOR_REGISTRY[id] || null;
}

function getEligibleVirtualSensors() {
  return Object.values(VIRTUAL_SENSOR_REGISTRY).filter(s => s.category === 'A');
}

function resolveDependencies(sensorId, visited = new Set()) {
  const sensor = getVirtualSensor(sensorId);
  if (!sensor) return { error: 'unknown_sensor', sensorId };
  
  if (visited.has(sensorId)) {
    return { error: 'circular_dependency', sensorId, cycle: [...visited, sensorId] };
  }
  
  visited.add(sensorId);
  const deps = [];
  for (const input of sensor.inputs) {
    if (VIRTUAL_SENSOR_REGISTRY[input]) {
      const subDeps = resolveDependencies(input, new Set(visited));
      if (subDeps.error) return subDeps;
      deps.push({ input, type: 'virtual', sensor: subDeps });
    } else {
      deps.push({ input, type: 'physical' });
    }
  }
  
  return { sensor, dependencies: deps };
}

function validateInput(value, sensorId) {
  if (value == null || !Number.isFinite(value)) return { valid: false, reason: 'invalid_value' };
  return { valid: true };
}

function applyFormula(sensorId, inputs) {
  const sensor = getVirtualSensor(sensorId);
  if (!sensor) return { error: 'unknown_sensor' };
  
  // Validate all required inputs
  for (const input of sensor.inputs) {
    if (!(input in inputs)) {
      return { error: 'missing_input', input };
    }
    const v = inputs[input];
    if (v == null || !Number.isFinite(v)) {
      return { error: 'invalid_value', input };
    }
    const validation = validateInput(v, sensorId);
    if (!validation.valid) {
      return { error: validation.reason, input };
    }
  }
  
  try {
    const result = sensor.formula(inputs);
    if (result == null || !Number.isFinite(result)) {
      return { error: 'formula_returned_invalid' };
    }
    if (result < sensor.outputRange[0] || result > sensor.outputRange[1]) {
      return { error: 'output_out_of_range', value: result, range: sensor.outputRange };
    }
    return { value: result, unit: sensor.unit };
  } catch (err) {
    return { error: 'formula_execution_error', message: err.message };
  }
}

async function generateDerivedForecast(sensorId, options = {}) {
  const sensor = getVirtualSensor(sensorId);
  if (!sensor) {
    return { eligible: false, reason: 'unknown_sensor', sensorId };
  }
  
  const depResolution = resolveDependencies(sensorId);
  if (depResolution.error) {
    return { eligible: false, reason: depResolution.error, details: depResolution };
  }
  
  const horizon = options.horizon || 1;
  const forecastOrigin = options.forecastOrigin || new Date().toISOString();
  
  // For now, we need input forecasts. Since the physical forecast service
  // only supports temperature, we'll handle the case where inputs are provided
  // directly (for testing/evaluation) or return eligibility status.
  
  const inputForecasts = options.inputForecasts || null;
  
  if (!inputForecasts) {
    // No input forecasts provided - return eligibility status
    const physicalInputs = sensor.inputs.filter(i => !VIRTUAL_SENSOR_REGISTRY[i]);
    const virtualInputs = sensor.inputs.filter(i => VIRTUAL_SENSOR_REGISTRY[i]);
    
    return {
      eligible: true,
      sensorId,
      name: sensor.name,
      unit: sensor.unit,
      category: 'A',
      requiredInputs: sensor.inputs,
      physicalInputs,
      virtualInputs,
      dependencies: depResolution.dependencies,
      supportedHorizons: [1, 7, 30],
      limitations: sensor.limitations,
      forecastMethod: 'derived_input_forecast',
      message: 'Derived forecasting requires input forecasts for: ' + sensor.inputs.join(', '),
      forecastOrigin,
      horizon,
    };
  }
  
  // Align timestamps and apply formula
  const results = [];
  // Get timestamps from the first input that has forecasts
  const firstInput = sensor.inputs.find(i => inputForecasts[i]);
  const timestamps = firstInput ? Object.keys(inputForecasts[firstInput]).sort() : [];
  
  for (const ts of timestamps) {
    const inputs = {};
    let allInputsAvailable = true;
    const inputProvenance = {};
    
    for (const input of sensor.inputs) {
      if (inputForecasts[input] && inputForecasts[input][ts] != null && Number.isFinite(inputForecasts[input][ts])) {
        inputs[input] = inputForecasts[input][ts];
        inputProvenance[input] = { forecasted: true, timestamp: ts };
      } else {
        allInputsAvailable = false;
        break;
      }
    }
    
    if (!allInputsAvailable) continue;
    
    const formulaResult = applyFormula(sensorId, inputs);
    if (formulaResult.error) {
      results.push({ timestamp: ts, error: formulaResult.error, inputs });
      continue;
    }
    
    results.push({
      timestamp: ts,
      value: formulaResult.value,
      unit: formulaResult.unit,
      inputs,
      inputProvenance,
    });
  }
  
  return {
    eligible: true,
    sensorId,
    name: sensor.name,
    unit: sensor.unit,
    forecastOrigin,
    horizon,
    formulaVersion: '1.0',
    provenance: {
      formulaId: sensorId,
      inputs: sensor.inputs,
      dependencyGraph: depResolution.dependencies,
    },
    predictions: results,
    limitations: sensor.limitations,
  };
}

module.exports = {
  getRegistry,
  getVirtualSensor,
  getEligibleVirtualSensors,
  resolveDependencies,
  applyFormula,
  generateDerivedForecast,
  VIRTUAL_SENSOR_REGISTRY,
};
