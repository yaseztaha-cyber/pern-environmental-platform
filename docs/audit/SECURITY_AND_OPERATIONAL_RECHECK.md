# PERN — Security and Operational Recheck

## Baseline Security Status

### Authentication
- Self-hosted JWT (15-min access + 30-day refresh) — implemented
- bcrypt-12 password hashing — implemented
- speakeasy TOTP 2FA — implemented
- Email verification gate — re-enabled (403 EMAIL_NOT_VERIFIED)
- Demo mode — explicit opt-in, loopback-only, never production

### Authorization
- RBAC (5 roles) — implemented, 44 tests pass
- Tenant isolation (JWT org claim + membership verify) — implemented
- Safe user DTOs (toSafeUser) — implemented, 9 tests pass

### API Protection
- Rate limiting (per-IP sliding window) — implemented
- Input validation (Zod on ~24 routes) — implemented
- Input sanitization (XSS stripping) — implemented
- Query validation (injection/prototype pollution guard) — implemented
- 1MB JSON cap — implemented
- CSRF protection (ENFORCE_CSRF=true) — implemented
- Brute-force protection — implemented

### Security Headers
- CSP, HSTS (2 years), X-Frame-Options (DENY), X-Content-Type-Options (nosniff) — implemented
- Permissions-Policy, CORP/COOP — implemented

### Residual Security Issues

| ID | Issue | Severity | Status |
|----|-------|----------|--------|
| R-SEC-01 | Register mints pre-verification token | P2 | Open |
| R-SEC-02 | No session invalidation on password reset | P2 | Open |
| R-SEC-03 | No refresh token reuse detection | P2 | Open |
| R-SEC-04 | Webhook SSRF surface (admin-gated) | Low | Open (mitigated) |
| R-SEC-05 | Login error oracle (user enumeration) | Low | Open |

### Operational Status

| Component | Status | Issues |
|-----------|--------|--------|
| Docker Compose | Works (8 services) | No .env_file; pern-edge no env/healthcheck |
| K8s | Manifests only | No images; placeholder secrets; no DB/MQTT/Redis/Logto workloads |
| Prometheus | Configured | Frontend no /metrics; exporters removed |
| OpenTelemetry | Gated (OTEL_ENABLED) | Not enabled by default; no collector |
| Data retention | Implemented (hourly) | Raw 90d, aggregated 2y, confidence 30d |
| Support tickets | Persisted to PostgreSQL | Fixed in this session |
