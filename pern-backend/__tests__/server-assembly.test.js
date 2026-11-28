/**
 * Server assembly invariants (E3.1/E3.3 regression lock):
 * - no apiCache mount for paths that have no route (/api/ehi-summary)
 * - Helmet is the single Content-Security-Policy source (the manual prod CSP
 *   used to override it with a weaker policy)
 * - obsolete X-XSS-Protection header is not re-introduced
 */

const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

describe('server.js assembly', () => {
  it('has no dead apiCache mount for paths without routes', () => {
    expect(src).not.toContain("'/api/ehi-summary'");
  });

  it('does not set Content-Security-Policy manually (Helmet owns CSP)', () => {
    expect(src).not.toMatch(/setHeader\(\s*['"]Content-Security-Policy['"]/);
  });

  it('does not set the obsolete X-XSS-Protection header', () => {
    expect(src).not.toContain('X-XSS-Protection');
  });
});
