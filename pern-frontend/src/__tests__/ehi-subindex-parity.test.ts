/**
 * Cross-runtime parity — frontend side.
 * Locks src/lib/scientific-ehi.ts calculateScientificEHI (the composite the
 * dashboard computes in Live Mode) to the shared vectors in
 * parity-fixtures/ehi-subindices.json. The backend locks its derivation
 * port against the same file (scientific-ehi-parity.test.js).
 */

import { describe, it, expect } from 'vitest';
import { calculateScientificEHI } from '../lib/scientific-ehi';
import fixture from '../../../parity-fixtures/ehi-subindices.json';

describe('Scientific EHI parity (frontend ↔ shared fixture)', () => {
  it('matches every locked readings → score/category vector', () => {
    for (const v of fixture.vectors) {
      const result = calculateScientificEHI(v.readings);
      expect(result, `readings ${JSON.stringify(v.readings)}`).not.toBeNull();
      expect(result!.score).toBe(v.score);
      expect(result!.category).toBe(v.category);
      expect(result!.coverage.weightCovered).toBe(v.weightCovered);
      expect(result!.coverage.includedSensors).toEqual(v.included);
      expect(result!.coverage.missingSensors).toEqual(v.missing);
    }
  });

  it('returns null when no recognized sensor input exists (never a guess)', () => {
    for (const v of fixture.emptyResult) {
      expect(calculateScientificEHI(v.readings)).toBeNull();
    }
  });
});
