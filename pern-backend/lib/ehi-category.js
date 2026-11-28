/**
 * Canonical EHI category mapping (project metric).
 *
 * Single source for backend surfaces (AI prompt context, chatbot replies).
 * The frontend mapping (pern-frontend/src/lib/scientific-ehi.ts `ehiCategory`)
 * uses the same five bands. Both runtimes are locked to the shared vectors in
 * `parity-fixtures/ehi-aqi.json` by `__tests__/ehi-aqi-parity.test.js`
 * (backend) and `src/__tests__/ehi-aqi-parity.test.ts` (frontend).
 *
 * The EHI is a project-specific composite — these band labels are project
 * labels, not a published standard's categories.
 */

const EHI_BANDS = [
  { min: 80, label: 'Excellent' },
  { min: 60, label: 'Good' },
  { min: 40, label: 'Moderate' },
  { min: 20, label: 'Poor' },
];

/**
 * Map a 0–100 EHI score to its category label.
 * Returns null for missing/invalid scores (never guesses a band).
 */
function ehiCategory(score) {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  for (const band of EHI_BANDS) {
    if (score >= band.min) return band.label;
  }
  return 'Critical';
}

module.exports = { ehiCategory, EHI_BANDS };
