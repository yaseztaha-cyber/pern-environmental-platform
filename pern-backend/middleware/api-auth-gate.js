/**
 * API auth gate — applies authenticateToken to every /api path EXCEPT an
 * explicit public allowlist (health probes must be reachable unauthenticated
 * when ENFORCE_AUTH=true; the health routes are declared "no auth").
 */

const { authenticateToken } = require('../auth');

function createApiAuthGate(publicPaths = []) {
  const allowed = new Set(publicPaths);
  const prefixes = publicPaths.filter(p => p.endsWith('/*')).map(p => p.slice(0, -1));
  const isAllowed = (path) => allowed.has(path) || prefixes.some(p => path.startsWith(p));
  return (req, res, next) => {
    const path = (req.originalUrl || req.url || '').split('?')[0];
    if (isAllowed(path)) return next();
    return authenticateToken(req, res, next);
  };
}

/**
 * Wrap any /api middleware so the public paths skip it entirely (e.g.
 * resolveTenant would 403 the token-less health probe with ORG_REQUIRED).
 */
function createPublicPathBypass(publicPaths = [], middleware) {
  const allowed = new Set(publicPaths);
  const prefixes = publicPaths.filter(p => p.endsWith('/*')).map(p => p.slice(0, -1));
  const isAllowed = (path) => allowed.has(path) || prefixes.some(p => path.startsWith(p));
  return (req, res, next) => {
    const path = (req.originalUrl || req.url || '').split('?')[0];
    if (isAllowed(path)) return next();
    return middleware(req, res, next);
  };
}

module.exports = { createApiAuthGate, createPublicPathBypass };
