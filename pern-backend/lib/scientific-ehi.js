/**
 * PERN Scientific EHI v2.0 — backend port of the composite score.
 *
 * Mirrors pern-frontend/src/lib/scientific-ehi.ts `calculateScientificEHI`
 * (same sub-index math, weights 30/25/20/15/10, weight redistribution,
 * 18-96 clamp) so server-side EHI derivation over stored device readings
 * returns byte-identical scores to the client-side computation.
 * Cross-runtime values are locked to parity-fixtures/ehi-subindices.json
 * via __tests__/scientific-ehi-parity.test.js and the matching frontend test.
 *
 * The EHI is a project-specific composite, not a published standard — the
 * honesty basis is documented in the frontend module (this port does not
 * need the aqi/wqi fields, only score/category/coverage).
 */

const { ehiCategory } = require('./ehi-category');

const EXPECTED_SENSORS = Object.freeze(['pm25', 'ph', 'tds', 'dO', 'tmp', 'hum', 'co2']);

function calculateAirSubIndex(pm25) {
  if (pm25 <= 9) return 100 - (pm25 / 9) * 20;
  if (pm25 <= 35) return 80 - ((pm25 - 9) / 26) * 25;
  if (pm25 <= 55) return 55 - ((pm25 - 35) / 20) * 15;
  if (pm25 <= 150) return 40 - ((pm25 - 55) / 95) * 25;
  return Math.max(0, 15 - ((pm25 - 150) / 100) * 15);
}

function calculateWaterSubIndex(ph, tds, dO) {
  let score = 100;
  const phDeviation = Math.abs(ph - 7.5);
  score -= phDeviation * 12;
  if (tds > 500) score -= (tds - 500) * 0.08;
  if (dO < 6) score -= (6 - dO) * 10;
  return Math.max(10, Math.min(100, score));
}

/**
 * Compute the composite EHI from a { [sensorKey]: value } record.
 * Returns null when no recognized sensor input exists (never a guess).
 */
function calculateScientificEHI(readings) {
  if (!readings || typeof readings !== 'object' || Object.keys(readings).length === 0) return null;

  const subIndices = [];

  if (readings.pm25 !== undefined) {
    subIndices.push({ name: 'Air Quality', value: Math.round(calculateAirSubIndex(readings.pm25)), weight: 0.30 });
  }
  if (readings.ph !== undefined && readings.tds !== undefined && readings.dO !== undefined) {
    subIndices.push({ name: 'Water Quality', value: Math.round(calculateWaterSubIndex(readings.ph, readings.tds, readings.dO)), weight: 0.25 });
  }
  if (readings.tmp !== undefined) {
    subIndices.push({ name: 'Human Comfort', value: Math.round(100 - Math.abs(readings.tmp - 26) * 3.2), weight: 0.20 });
  }
  if (readings.hum !== undefined) {
    const humFactor = readings.hum > 35 && readings.hum < 80 ? 60 : 30;
    const tempBonus = readings.tmp !== undefined && readings.tmp >= 18 && readings.tmp <= 30 ? 10 : 0;
    subIndices.push({ name: 'Ecosystem Stress', value: Math.round(humFactor + tempBonus), weight: 0.15 });
  }
  if (readings.co2 !== undefined) {
    subIndices.push({ name: 'Atmospheric Load', value: Math.round(Math.max(30, 100 - ((readings.co2 - 400) / 10))), weight: 0.10 });
  }

  if (subIndices.length === 0) return null;

  const totalWeight = subIndices.reduce((sum, s) => sum + s.weight, 0);
  const score = Math.round(
    subIndices.reduce((sum, s) => sum + s.value * (s.weight / totalWeight), 0)
  );

  const finalScore = Math.max(18, Math.min(96, score));
  const category = ehiCategory(finalScore);

  const coverage = {
    weightCovered: Math.round(totalWeight * 100) / 100,
    includedSensors: EXPECTED_SENSORS.filter((s) => readings[s] !== undefined),
    missingSensors: EXPECTED_SENSORS.filter((s) => readings[s] === undefined),
  };

  return { score: finalScore, category, coverage };
}

module.exports = { calculateScientificEHI, EXPECTED_SENSORS, calculateAirSubIndex, calculateWaterSubIndex };
