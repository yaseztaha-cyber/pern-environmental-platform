/**
 * Cross-runtime parity (E3.2) — backend side.
 * Locks lib/ehi-category.js to the shared vectors in
 * parity-fixtures/ehi-aqi.json. The frontend locks the same EHI bands plus
 * the EPA AQI table against the same file (ehi-aqi-parity.test.ts).
 */

const fs = require('fs');
const path = require('path');
const { ehiCategory } = require('../lib/ehi-category');

const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'parity-fixtures', 'ehi-aqi.json'), 'utf8')
);

describe('EHI category parity (backend ↔ shared fixture)', () => {
  it('matches every locked score→category band', () => {
    for (const { score, category } of fixture.ehiCategory) {
      expect(ehiCategory(score), `score ${score}`).toBe(category);
    }
  });

  it('returns null for missing or invalid scores (never guesses a band)', () => {
    expect(ehiCategory(undefined)).toBeNull();
    expect(ehiCategory(null)).toBeNull();
    expect(ehiCategory(NaN)).toBeNull();
    expect(ehiCategory('80')).toBeNull();
  });
});
