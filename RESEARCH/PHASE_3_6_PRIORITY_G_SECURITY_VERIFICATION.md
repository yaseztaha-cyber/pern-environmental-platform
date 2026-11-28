# PHASE 3.6 PRIORITY G — SECURITY VERIFICATION

## Status: COMPLETE

## Findings

### 1. Secrets Management — PASS

| Item | Status | Details |
|------|--------|---------|
| `.env` excluded from git | PASS | `.gitignore` (root and pern-backend) both exclude `.env` |
| OPENAQ_API_KEY in `.env` | PASS | Set in root `.env`, not hardcoded in source |
| JWT_SECRET in `.env` | PASS | Set in root `.env` (dev value), not hardcoded |
| No hardcoded API keys | PASS | All keys use `process.env.X` pattern |
| `.env.example` has no real values | PASS | Template only, no real secrets |

### 2. Authentication — PARTIAL

| Item | Status | Details |
|------|--------|---------|
| JWT verification in `authenticateToken` | PASS | `pern-backend/auth.js` verifies JWT with `_JWT_SECRET`, falls back to Logto JWKS |
| `ENFORCE_AUTH` default | PARTIAL | Defaults to `false` in development, `true` in production |
| Research route `requireAuth` | WEAK | `pern-backend/routes/research.js:15-23` only checks Authorization header **presence**, does not verify JWT token |
| Demo mode guard | PASS | `DEMO_MODE` requires loopback IP + non-production + explicit opt-in |

### 3. Authorization — PASS

| Item | Status | Details |
|------|--------|---------|
| Tenant isolation | PASS | `orgId` extracted from `x-org-id` header, scoped to org |
| Public path bypass | PASS | `/api/health`, `/api/research/health` skip auth |
| Admin routes | PASS | Protected by auth gate |

### 4. Input Validation — PARTIAL

| Item | Status | Details |
|------|--------|---------|
| Sensor ingestion | PASS | `pern-backend/lib/sensor-validation.js` rejects NaN/Infinity/booleans/nulls/physically-impossible values |
| Research benchmarks | PARTIAL | Benchmark endpoints accept `dataset_id` and `split_ratio` without range validation |
| Model promotion | PARTIAL | Evidence checks exist but MAE threshold was universal (fixed in Priority F) |

### 5. CORS — PASS

| Item | Status | Details |
|------|--------|---------|
| `ALLOWED_ORIGINS` | PASS | Configured in `.env`, default `http://localhost:5173` |

## Recommendations

1. **Rotate JWT_SECRET** — The dev value `pern-dev-jwt-secret-change-in-production-2026` must be replaced before production deployment.
2. **Strengthen research route auth** — Replace header-presence-only `requireAuth` in `pern-backend/routes/research.js` with proper JWT verification via `authenticateToken`.
3. **Add range validation** — Validate `split_ratio` (0-1) and `horizons` (positive integers) on benchmark endpoints.

## Files Reviewed

- `pern-backend/auth.js` — JWT authentication middleware
- `pern-backend/middleware/api-auth-gate.js` — API auth gate
- `pern-backend/routes/research.js` — Research API routes
- `pern-backend/.env.example` — Environment template
- Root `.gitignore` — Secret exclusion
- `pern-backend/.gitignore` — Secret exclusion
