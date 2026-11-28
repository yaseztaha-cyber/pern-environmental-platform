/**
 * Tenant-context middleware — resolves organization AFTER auth.
 * Reads the org from the JWT claim (whatever auth.js puts on req.user),
 * falling back to the X-Organization-Id header. Sets req.orgId.
 * In non-enforcing (dev) mode defaults to 'default' so local dev keeps
 * working; when auth is enforced a missing org is a 403.
 */

const { sendError } = require('./error-handler');

function _isEnforceAuth() {
  try {
    const { isEnforceAuth } = require('../auth');
    if (typeof isEnforceAuth === 'function') return isEnforceAuth();
  } catch { /* fallback below */ }
  const val = process.env.ENFORCE_AUTH;
  if (val === undefined || val === '') return process.env.NODE_ENV === 'production';
  return val === 'true';
}

function resolveTenant(req, res, next) {
  const user = req.user || {};
  const orgId =
    user.organizationId ||
    user.organization_id ||
    user.orgId ||
    user.org_id ||
    req.headers['x-organization-id'] ||
    req.headers['x-org-id'] ||
    null;

  if (orgId) {
    req.orgId = orgId;
    return next();
  }

  // Dev convenience: default org when auth is not enforced.
  if (!_isEnforceAuth()) {
    req.orgId = 'default';
    return next();
  }

  return sendError(
    res,
    Object.assign(new Error('Organization context required'), { code: 'ORG_REQUIRED' }),
    403
  );
}

module.exports = { resolveTenant };
module.exports.resolveTenant = resolveTenant;
