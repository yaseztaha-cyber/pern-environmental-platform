/**
 * Authentication Middleware
 * Supports local JWT (primary) and Logto OIDC (fallback)
 * Production requires explicit configuration.
 */

const jwt = require('jsonwebtoken');
const logger = require('./utils/logger');
const { sendError } = require('./middleware/error-handler');

const crypto = require('crypto');

// Production validation: JWT_SECRET must be set in production
const _JWT_SECRET = (() => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      logger.error('[Auth] FATAL: JWT_SECRET required in production');
      process.exit(1);
    }
    return crypto.randomBytes(32).toString('hex');
  }
  if (secret.length < 32) {
    if (process.env.NODE_ENV === 'production') {
      logger.error('[Auth] FATAL: JWT_SECRET must be at least 32 characters in production');
      process.exit(1);
    }
    logger.warn('[Auth] JWT_SECRET should be at least 32 characters');
  }
  return secret;
})();

const isEnforceAuth = () => {
  const val = process.env.ENFORCE_AUTH;
  // Production MUST have ENFORCE_AUTH=true explicitly
  if (process.env.NODE_ENV === 'production') {
    if (val !== 'true') {
      logger.error('[Auth] FATAL: ENFORCE_AUTH must be explicitly set to "true" in production');
      process.exit(1);
    }
    return true;
  }
  // Development/test: default false unless explicitly true
  return val === 'true';
};
const ENFORCE_AUTH = isEnforceAuth;

/**
 * Explicit demo mode (F-01 remediation).
 *
 * Demo access is granted ONLY when ALL of the following hold:
 *   1. DEMO_MODE === 'true' (explicit opt-in via server environment — never
 *      inferred from a client constant, header, query param, or payload), AND
 *   2. NODE_ENV !== 'production', AND
 *   3. the request originates from loopback (verified local environment).
 *
 * The demo identity always carries `demo: true` so UIs must label it.
 */
const DEMO_USER = Object.freeze({ sub: 'demo-user', role: 'supervisor', demo: true });

function isDemoMode() {
  return process.env.DEMO_MODE === 'true' && process.env.NODE_ENV !== 'production';
}

/**
 * Fail-closed guard for process startup. Throws when demo mode is requested
 * in production. server.js converts this into a fatal exit; tests assert
 * the throw directly without exiting the test runner.
 */
function assertDemoConfigValid(env = process.env) {
  if (env.DEMO_MODE === 'true' && env.NODE_ENV === 'production') {
    throw new Error('[Demo] FATAL: DEMO_MODE must not be enabled in production');
  }
}

function isLoopbackIp(ip) {
  if (!ip || typeof ip !== 'string') return false;
  const normalized = ip.trim().toLowerCase();
  return normalized === '127.0.0.1'
    || normalized === '::1'
    || normalized === '::ffff:127.0.0.1'
    || normalized === 'localhost';
}

/**
 * Remote address straight from the socket. Deliberately NOT req.ip: with
 * `trust proxy` enabled req.ip follows X-Forwarded-For, which is
 * client-spoofable and must never gate demo access.
 */
function getRemoteAddress(req) {
  return (req && req.socket && req.socket.remoteAddress) || (req && req.ip) || '';
}

/**
 * Returns the demo identity when this request is eligible for demo access,
 * otherwise null. Eligibility is server-side only.
 */
function grantDemoIdentity(req) {
  if (!isDemoMode()) return null;
  if (!isLoopbackIp(getRemoteAddress(req))) return null;
  return { ...DEMO_USER };
}

/**
 * Express middleware for verifying JWT tokens.
 * Supports local self-hosted JWT and Logto OIDC tokens.
 * Never accepts an arbitrary token without cryptographic verification.
 */
async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1] : null;

  if (!token) {
    if (isEnforceAuth()) {
      return sendError(res, Object.assign(new Error('Unauthorized: Access token is missing'), { code: 'UNAUTHORIZED' }), 401);
    }
    const demo = grantDemoIdentity(req);
    if (demo) {
      req.user = demo;
      req.userId = demo.sub;
      return next();
    }
    return sendError(res, Object.assign(new Error('Unauthorized: Access token is missing'), { code: 'UNAUTHORIZED' }), 401);
  }

  // Try local JWT first (primary authentication method)
  try {
    const decoded = jwt.verify(token, _JWT_SECRET, {
      algorithms: ['HS256'], // Explicitly allow only HS256
      clockTolerance: 30, // 30 seconds clock skew tolerance
    });
    req.user = decoded;
    req.userId = req.user?.sub || 'anonymous';
    return next();
  } catch (localErr) {
    // If local JWT fails and Logto is properly configured, try Logto JWKS
    const logtoEndpoint = process.env.LOGTO_ENDPOINT;
    const logtoAppId = process.env.LOGTO_APP_ID;
    
    // Only attempt Logto if BOTH endpoint and app ID are configured and not using placeholder values
    const logtoConfigured = logtoEndpoint && 
                           logtoAppId && 
                           logtoEndpoint !== 'http://localhost:3001' &&
                           logtoEndpoint !== 'https://your-tenant.logto.app' &&
                           logtoAppId !== 'your-logto-app-id';
    
    if (logtoConfigured) {
      try {
        const { createRemoteJWKSet, jwtVerify } = require('jose');
        const jwks = createRemoteJWKSet(new URL(`${logtoEndpoint}/oidc/jwks`));
        const { payload } = await jwtVerify(token, jwks, {
          issuer: `${logtoEndpoint}/oidc`,
          audience: logtoAppId,
          algorithms: ['RS256'], // Logto uses RS256
          clockTolerance: 30,
        });
        req.user = payload;
        req.userId = req.user?.sub || 'anonymous';
        logger.info('[Auth] Logto OIDC token verified', { sub: req.userId });
        return next();
      } catch (logtoErr) {
        logger.warn('[Auth] Logto token verification failed', { error: logtoErr.message });
        // Fall through to error handling
      }
    }

    // If we reach here, token is invalid for both local and Logto
    // A token was provided but invalid — do not fall through to demo identity.
    // Demo identity is only a fallback when no token was presented at all.
    return sendError(res, Object.assign(new Error('Unauthorized: Invalid token'), { code: 'UNAUTHORIZED' }), 401);
  }
}

module.exports = {
  authenticateToken,
  ENFORCE_AUTH,
  isEnforceAuth,
  _JWT_SECRET,
  DEMO_USER,
  isDemoMode,
  assertDemoConfigValid,
  isLoopbackIp,
  getRemoteAddress,
  grantDemoIdentity,
};
