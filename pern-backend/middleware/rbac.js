/**
 * Role-Based Access Control Middleware
 *
 * Server-side role semantics (mirrors frontend lib/roles.ts, enforced here):
 *   admin      — full access, user/org management, destructive ops
 *   supervisor — oversight: alerts, reports, compliance, automation, keys
 *   researcher — data science: reads, analytics, EHI writes, research
 *   operator   — fleet ops: devices, firmware, actuators, automation
 *   viewer     — read-only dashboards/maps/reports
 * Reads are open to any authenticated identity unless stated otherwise;
 * every state-changing route must name its roles explicitly.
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

const VALID_ROLES = ['admin', 'supervisor', 'researcher', 'operator', 'viewer'];

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    const user = req.user;
    if (!user) {
      if (_isEnforceAuth()) {
        return sendError(res, Object.assign(new Error('Authentication required'), { code: 'UNAUTHORIZED' }), 401);
      }
      return next();
    }
    const role = user.role || user.roles?.[0] || 'viewer';
    if (allowedRoles.length === 0 || allowedRoles.includes(role)) {
      return next();
    }
    return sendError(res, Object.assign(new Error('Insufficient permissions'), { code: 'FORBIDDEN' }), 403);
  };
}

function requireOrg(req, res, next) {
  if (!req.orgId && _isEnforceAuth()) {
    return sendError(res, Object.assign(new Error('Organization context required'), { code: 'ORG_REQUIRED' }), 403);
  }
  next();
}

function requireOwnership(getOwnerId) {
  return (req, res, next) => {
    if (req.user?.role === 'admin' || req.user?.role === 'supervisor') return next();
    const ownerId = typeof getOwnerId === 'function' ? getOwnerId(req) : (typeof getOwnerId === 'string' ? getOwnerId : req.params.id);
    // JWT identity lives in `sub` (auth.js); `id` is a legacy alias. Either matches.
    const callerId = req.user?.id ?? req.user?.sub;
    if (ownerId && callerId && ownerId === callerId) return next();
    return sendError(res, Object.assign(new Error('Access denied: not resource owner'), { code: 'FORBIDDEN' }), 403);
  };
}

/**
 * Organization membership gate. The caller must belong to the organization
 * identified by req.orgId (resolved server-side by tenant.js), or be admin.
 * Membership is checked against team_members and the users.organization_id
 * column — never against client-supplied values alone.
 */
function requireOrgMembership() {
  return async (req, res, next) => {
    try {
      if (req.user?.role === 'admin') return next();
      // Explicit demo identity (DEMO_MODE + non-production + loopback only).
      // It is synthetic and has no DB membership row, so the membership query
      // can never succeed; allow it to use the scoped org it is granted.
      if (req.user?.demo === true) return next();
      const orgId = req.orgId || req.params.id;
      const callerId = req.user?.id ?? req.user?.sub;
      if (!orgId || !callerId) {
        if (_isEnforceAuth()) {
          return sendError(res, Object.assign(new Error('Organization membership required'), { code: 'FORBIDDEN' }), 403);
        }
        return next();
      }
      const db = require('../db');
      const member = typeof db.isOrganizationMember === 'function'
        ? await db.isOrganizationMember(orgId, callerId)
        : false;
      if (!member) {
        return sendError(res, Object.assign(new Error('Not a member of this organization'), { code: 'FORBIDDEN' }), 403);
      }
      return next();
    } catch (err) {
      return sendError(res, Object.assign(new Error('Membership check failed'), { code: 'INTERNAL_ERROR' }), 500);
    }
  };
}

module.exports = { requireRole, requireOrg, requireOwnership, requireOrgMembership };
