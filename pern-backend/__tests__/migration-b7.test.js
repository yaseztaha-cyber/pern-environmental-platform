const fs = require('fs');
const path = require('path');

/**
 * B7 contract tests: schema initialization must never destroy historical data.
 * Source-inspection style (same approach as system-mount.test.js) because the
 * full initDatabase path requires a live PostgreSQL instance.
 */
describe('B7 non-destructive migrations', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'models', 'connection.js'), 'utf8');

  it('schema init contains no DROP TABLE / TRUNCATE / DELETE FROM statements', () => {
    expect(src).not.toMatch(/DROP\s+TABLE/i);
    expect(src).not.toMatch(/TRUNCATE/i);
    expect(src).not.toMatch(/DELETE\s+FROM/i);
  });

  it('drift repair archives drifted tables via RENAME instead of dropping them', () => {
    expect(src).toMatch(/ALTER TABLE IF EXISTS \$\{check\.table\} RENAME TO \$\{archive\}/);
    expect(src).toMatch(/_legacy_\$\{Date\.now\(\)\}/);
  });

  it('legacy provenance is classified unknown, never rewritten to a claimed origin', () => {
    expect(src).toMatch(/ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS provenance VARCHAR\(20\) DEFAULT 'unknown'/);
    expect(src).toMatch(/ALTER TABLE external_readings ADD COLUMN IF NOT EXISTS provenance VARCHAR\(20\) DEFAULT 'unknown'/);
    expect(src).not.toMatch(/external_readings ADD COLUMN IF NOT EXISTS provenance VARCHAR\(20\) DEFAULT 'external_observation'/);
  });

  it('every provenance ALTER is additive (IF NOT EXISTS)', () => {
    const provenanceAlters = (src.match(/ALTER TABLE \w+ ADD COLUMN[^`\n]*provenance[^`\n]*/g) || []);
    expect(provenanceAlters.length).toBeGreaterThanOrEqual(4);
    for (const a of provenanceAlters) expect(a).toMatch(/ADD COLUMN IF NOT EXISTS/);
  });
});
