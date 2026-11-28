/**
 * Cross-runtime parity — backend side.
 * Locks lib/scientific-ehi.js (server-side EHI derivation port of the
 * frontend composite) to the shared vectors in parity-fixtures/ehi-subindices.json.
 * The frontend locks the same composite calculateScientificEHI against the
 * same file (ehi-subindex-parity.test.ts).
 */

const fs = require('fs');
const path = require('path');
const { calculateScientificEHI, EXPECTED_SENSORS } = require('../lib/scientific-ehi');

const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'parity-fixtures', 'ehi-subindices.json'), 'utf8')
);

describe('Scientific EHI parity (backend ↔ shared fixture)', () => {
  it('matches every locked readings → score/category vector', () => {
    for (const v of fixture.vectors) {
      const result = calculateScientificEHI(v.readings);
      expect(result, `readings ${JSON.stringify(v.readings)}`).not.toBeNull();
      expect(result.score).toBe(v.score);
      expect(result.category).toBe(v.category);
      expect(result.coverage.weightCovered).toBe(v.weightCovered);
      expect(result.coverage.includedSensors).toEqual(v.included);
      expect(result.coverage.missingSensors).toEqual(v.missing);
    }
  });

  it('returns null when no recognized sensor input exists (never a guess)', () => {
    for (const v of fixture.emptyResult) {
      expect(calculateScientificEHI(v.readings)).toBeNull();
    }
  });

  it('declares exactly the seven canonical sensor keys', () => {
    expect(EXPECTED_SENSORS).toEqual(['pm25', 'ph', 'tds', 'dO', 'tmp', 'hum', 'co2']);
  });
});
