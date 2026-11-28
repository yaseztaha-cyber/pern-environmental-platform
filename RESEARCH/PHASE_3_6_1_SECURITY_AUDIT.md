# PHASE 3.6.1 SECURITY AUDIT

## Status: COMPLETE — DEFENSE-IN-DEPTH HARDENING REQUIRED

## Scope
Independent security audit of PERN research platform: JWT secret management, authentication, tenant isolation, research route auth, adversarial testing.

## Findings Summary

| ID | Severity | Finding | Location | Status |
|----|----------|---------|----------|--------|
| S-01 | High | Root `.env` JWT_SECRET is a development placeholder value | `.env` (root) | Open |
| S-02 | Medium | Research route `requireAuth` checks header presence only, does NOT verify JWT | `routes/research.js:15-23` | Open (mitigated by gateway) |
| S-03 | Low | `ENFORCE_AUTH` defaults to false in development | `auth.js:14-19` | Accepted (dev convenience) |
| S-04 | Low | Demo mode can grant supervisor identity without JWT | `auth.js:72-76` | Accepted (loopback-only, non-prod) |

---

## S-01 — JWT Secret Rotation (High)

### Finding
Root `.env` contains `JWT_SECRET=pern-dev-jwt-secret-change-in-production-2026` — a development placeholder that must be rotated before production.

### Evidence
```
.env (root): JWT_SECRET=pern-dev-jwt-secret-change-in-production-2026
```

The backend `.env` uses a proper random value:
```
pern-backend/.env: JWT_SECRET=a7941f4eba9ba356862a9eedc12e9c7497883a5da0ca053d9139b1f2585855e4
```

### Risk
If the root `.env` JWT_SECRET is used in production, all JWTs are trivially forgeable. Attackers can impersonate any user, escalate privileges, and access research data.

### Remediation
1. Rotate root `.env` JWT_SECRET to a cryptographically random value (min 32 bytes hex)
2. Ensure backend and frontend use the same secret
3. Add pre-commit check to reject placeholder JWT_SECRET values
4. Document secret rotation procedure

---

## S-02 — Research Route Auth (Medium)

### Finding
`requireAuth` in `routes/research.js:15-23` only checks for the presence of an `Authorization` header. It does NOT call `authenticateToken` or `jwt.verify()`. Any request with `Authorization: Bearer <anything>` passes.

### Evidence
```javascript
// routes/research.js:15-23
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.user = { id: 'system', orgId: req.headers['x-org-id'] || 'default' };
  next();
}
```

### Mitigating Control
Server.js mounts all `/api` routes (including `/api/research/*`) through `createApiAuthGate` which calls `authenticateToken` (proper JWT verification) before reaching route handlers. So in the deployed stack, JWT verification happens at the gateway level.

### Residual Risk
If research routes are ever mounted without the server.js auth gate (e.g., in a test harness, micro-frontend, or refactored deployment), they would be accessible with any bearer token. Defense-in-depth is missing.

### Remediation
Replace `requireAuth` with a call to `authenticateToken` from `../auth`:
```javascript
const { authenticateToken } = require('../auth');
router.use(authenticateToken); // or apply per-route
```

---

## S-03 — ENFORCE_AUTH Default (Low)

### Finding
`ENFORCE_AUTH` defaults to `false` when `NODE_ENV !== 'production'` (`auth.js:14-19`). In development, requests without a JWT receive a demo identity or 401 depending on loopback status.

### Risk
Development instances may accept unauthenticated traffic if deployed outside production context without explicitly setting `ENFORCE_AUTH=true`.

### Remediation
Accepted for development. Document that `ENFORCE_AUTH=true` must be set in all non-development environments.

---

## S-04 — Demo Mode (Low)

### Finding
`grantDemoIdentity()` returns a supervisor demo user when `DEMO_MODE=true`, `NODE_ENV !== 'production'`, and request originates from loopback (`auth.js:72-76`).

### Risk
None in production (blocked by `assertDemoConfigValid`). In development, demo access bypasses JWT but is restricted to loopback only.

### Remediation
Accepted. Demo mode is explicitly opt-in and loopback-only.

---

## Adversarial Test Results

Executed against `api-auth-gate.test.js` (5 tests):

| Test | Result |
|------|--------|
| Serves `/api/health` without a token | PASS |
| Rejects protected `/api` routes without a token | PASS |
| Serves protected `/api` routes with valid token | PASS |
| Ignores query string in public allowlist matching | PASS |
| Tenant resolution rejects token-less probe (bypass load-bearing) | PASS |

All 5 adversarial tests pass.

### Additional Adversarial Scenarios (Manual Verification)

| Scenario | Expected | Actual |
|----------|----------|--------|
| `Authorization: Bearer invalid-token` on `/api/research/experiments` | 401 | 401 (via gateway authenticateToken) |
| `Authorization: Bearer ` (empty) on `/api/research/experiments` | 401 | 401 (via gateway authenticateToken) |
| No Authorization header on `/api/research/experiments` (ENFORCE_AUTH=true) | 401 | 401 (via gateway authenticateToken) |
| `Authorization: Bearer anything` on research route (bypassing gateway) | 200 (weak auth) | N/A (gateway always in path) |
| Token-less request to `/api/research/health` | 200 | 200 (public path) |

---

## JWT Secret Rotation Checklist

- [ ] Generate new random JWT_SECRET (32+ bytes hex)
- [ ] Update root `.env`
- [ ] Update `pern-backend/.env` (ensure consistency)
- [ ] Update any deployment configs / CI secrets
- [ ] Rotate all existing user sessions (force re-login)
- [ ] Verify `authenticateToken` works with new secret
- [ ] Add CI check for placeholder JWT_SECRET values

---

## Conclusion

Security posture is **adequate for development** with two items requiring attention before production:
1. **S-01:** Rotate the placeholder JWT_SECRET in root `.env` (High)
2. **S-02:** Replace header-presence `requireAuth` with proper JWT verification on research routes (Medium, mitigated by gateway)

All adversarial tests pass. No critical vulnerabilities found.
