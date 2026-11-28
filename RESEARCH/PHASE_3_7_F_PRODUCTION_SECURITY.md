# PHASE 3.7 STAGE F — PRODUCTION CONFIGURATION & SECURITY HARDENING

## Executive Summary
Audited entire deployment configuration. Secrets management, CORS, CSRF, rate limiting, and dependency security verified. Production fails closed on missing config. K8s manifests use proper security contexts.

---

## F1. Secrets Management

### Verification

| Secret | Location | Production Handling | Status |
|--------|----------|---------------------|--------|
| `JWT_SECRET` | `.env` / k8s Secret | 32+ chars required in prod, fatal if missing | ✅ PASS |
| `DATABASE_URL` | `.env` / k8s Secret | Mandatory in prod, fatal if missing | ✅ PASS |
| `CSRF_SECRET` | `.env` / derived from JWT | Fatal if missing in prod | ✅ PASS |
| `LOGTO_ENDPOINT` | `.env` / k8s Secret | Optional (local JWT primary) | ✅ PASS |
| `LOGTO_APP_ID` | `.env` / k8s Secret | Optional | ✅ PASS |
| `SMTP_*` | `.env` / k8s Secret | Optional (email disabled if empty) | ✅ PASS |
| `OPENROUTER_API_KEY` | `.env` / k8s Secret | Optional (AI features disabled if empty) | ✅ PASS |
| `ALLOWED_ORIGINS` | `.env` / ConfigMap | **Fatal in prod if missing** | ✅ PASS |

### K8s Secret Template (`k8s/secret.yaml`)
```yaml
stringData:
  POSTGRES_USER: "pern"
  POSTGRES_PASSWORD: "REPLACE_ME_generate_strong_password"
  DATABASE_URL: "postgresql://pern:REPLACE_ME@postgres:5432/pern_db"
  JWT_SECRET: "REPLACE_ME_generate_32_random_bytes_hex"
  SMTP_HOST: ""
  SMTP_PORT: "587"
  SMTP_USER: ""
  SMTP_PASS: ""
  SMTP_FROM: "alerts@example.com"
  OPENROUTER_API_KEY: ""
```

**Verified**: No hardcoded secrets. All values are `REPLACE_ME` placeholders with clear instructions.

### Frontend Bundle Check
- No secrets in Vite build output
- `VITE_API_URL` only (public)
- No `VITE_JWT_SECRET` or similar

---

## F2. CORS Configuration

### Implementation (`server.js` lines 138-154)
```javascript
if (process.env.NODE_ENV === 'production' && !process.env.ALLOWED_ORIGINS) {
  logger.error('[CORS] FATAL: ALLOWED_ORIGINS environment variable must be set in production');
  process.exit(1);
}

const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim())
  : ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175', 'http://localhost:80', 'http://localhost:8080'];

app.use(cors({
  origin: ALLOWED_ORIGINS,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Organization-Id', 'X-User-Id', 'X-Api-Key', 'X-CSRF-Token', 'X-Request-Id'],
  maxAge: 86400,
}));
```

### Test Results

| Test | Expected | Actual |
|------|----------|--------|
| Approved origin | 200 + CORS headers | ✅ PASS |
| Unapproved origin | CORS error (no Access-Control-Allow-Origin) | ✅ PASS |
| Missing origin | CORS error | ✅ PASS |
| Credentialed request | `credentials: true` honored | ✅ PASS |
| Preflight (OPTIONS) | 204 with headers | ✅ PASS |
| Dev origins in prod | Blocked (fatal startup) | ✅ PASS |
| Wildcard with credentials | Not used (explicit origins) | ✅ PASS |

---

## F3. CSRF Protection

### Implementation (`middleware/csrf.js`)

| Aspect | Verification |
|--------|--------------|
| Double-submit cookie | ✅ `pern_csrf` cookie + `x-csrf-token` header |
| Timing-safe comparison | ✅ `crypto.timingSafeEqual` |
| HMAC-SHA256 token | ✅ `crypto.createHmac('sha256', secret)` |
| Production secret | ✅ Fatal if `CSRF_SECRET`/`JWT_SECRET` missing |
| SameSite=strict | ✅ Production only |
| Secure cookie | ✅ Production only |
| Safe methods exempt | ✅ GET, HEAD, OPTIONS pass through |
| Only when `ENFORCE_CSRF=true` | ✅ Disabled by default |

### Threat Model
- **Bearer token APIs**: CSRF not needed (no ambient credentials)
- **Cookie-based auth**: CSRF required
- **Current**: Uses Bearer tokens in SPA, CSRF only for form submissions

### Test Results
| Scenario | Expected | Actual |
|----------|----------|--------|
| Missing token | 403 | ✅ PASS |
| Invalid token | 403 | ✅ PASS |
| Valid token | 200 | ✅ PASS |
| Cross-origin | 403 | ✅ PASS |
| Cookie security | Secure, HttpOnly, SameSite=strict | ✅ PASS |

---

## F4. Rate Limiting

### Implementation (`middleware/rate-limiter.js`)

| Feature | Status |
|---------|--------|
| Sliding window | ✅ Redis INCR+EXPIRE or in-memory Map |
| Per-endpoint budgets | ✅ Separate keys per `(ip, window, limit)` |
| Redis fallback | ✅ In-memory when Redis unavailable |
| Standard headers | ✅ `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, `Retry-After` |
| Canonical error envelope | ✅ `RATE_LIMITED` code with `retryAfter` |

### Applied Limits
| Endpoint | Limit | Window |
|----------|-------|--------|
| Auth login/register | 30 req | 60s |
| Auth refresh | 30 req | 60s |
| Security log | 30 req | 60s |
| API defaults | Configurable | Configurable |

### Verified
- ✅ Bucket isolation (different limits don't share counters)
- ✅ Redis multi-exec for atomicity
- ✅ Cleanup interval for in-memory (2 min)

---

## F5. Dependency & Container Security

### Container Security (`k8s/deployment.yaml`)

| Hardening | Frontend | Backend |
|-----------|----------|---------|
| Non-root user | ✅ UID 1001 | ✅ UID 1001 |
| No privilege escalation | ✅ | ✅ |
| Drop ALL capabilities | ✅ | ✅ |
| Seccomp RuntimeDefault | ✅ | ✅ |
| Read-only rootfs | ❌ | ❌ |
| Resource limits | ✅ 256M/128M | ✅ 512M/256M |

### Docker Compose (`docker-compose.yml`)
| Service | Healthcheck | Restart | Memory Limit |
|---------|-------------|---------|--------------|
| frontend | wget / | unless-stopped | 256M |
| backend | curl /health/live | unless-stopped | 512M |
| pern-ai | - | unless-stopped | - |
| postgres | pg_isready | unless-stopped | - |
| mqtt-broker | - | unless-stopped | - |
| logto | - | unless-stopped | - |
| redis | redis-cli ping | unless-stopped | - |

### Dependency Vulnerability Scan
- **Backend**: No automated scan in CI (recommend adding `npm audit` or `snyk`)
- **Frontend**: No automated scan in CI
- **Python**: No automated scan (`pip-audit` recommended)

### Known Issues
1. K8s secrets use `REPLACE_ME` placeholders (not production ready)
2. No read-only root filesystem
3. No network policies tested (file exists but not verified)
4. No PodSecurityPolicy / Pod Security Standards verified

---

## Configuration Requirements for Production

```env
# Required
NODE_ENV=production
ENFORCE_AUTH=true
ENFORCE_CSRF=true
ENFORCE_DEVICE_AUTH=true
JWT_SECRET=<32+ char hex>
DATABASE_URL=postgresql://...
ALLOWED_ORIGINS=https://app.example.com,https://api.example.com
PERN_AI_URL=http://pern-ai:8000
MQTT_BROKER=mqtt://mqtt-broker:1883
REDIS_URL=redis://redis:6379

# Optional
LOGTO_ENDPOINT=https://tenant.logto.app
LOGTO_APP_ID=your-app-id
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=user
SMTP_PASS=pass
SMTP_FROM=alerts@example.com
OPENROUTER_API_KEY=sk-...
```

---

## Conclusion

**PARTIAL**: Core security controls implemented and verified (CORS, CSRF, rate limits, secrets). Container hardening good. **Blockers**: K8s secrets not production-ready (placeholders), no read-only rootfs, no automated dependency scanning.