# PERN — Production Configuration and Security

## Production Configuration Checklist

| Item | Status | Notes |
|------|--------|-------|
| NODE_ENV=production | Verified | Backend refuses demo mode in production |
| JWT_SECRET | Required | Must be 32+ bytes, not default |
| DATABASE_URL | Required | PostgreSQL connection string |
| ALLOWED_ORIGINS | Required | Comma-separated CORS origins |
| DEMO_MODE | Must be false | Enforced (refuses startup if true in production) |
| ENFORCE_AUTH | Should be true | Auth gate on all /api routes |
| OPENROUTER_API_KEY | Optional | AI features fail without it (honest 503) |
| PERN_AI_URL | Optional | Defaults to http://localhost:8000 |
| SMTP_* | Optional | Email features fail without it |
| TWILIO_* | Optional | SMS features fail without it |
| REDIS_URL | Optional | In-memory fallback if unavailable |

## Security Verification

### Authentication
- JWT with 15-min access + 30-day refresh tokens
- bcrypt-12 password hashing
- TOTP 2FA (speakeasy)
- Email verification gate enforced (403 EMAIL_NOT_VERIFIED)
- Demo mode: explicit opt-in, loopback-only, never production

### Authorization
- RBAC: 5 roles (admin/supervisor/researcher/operator/viewer)
- Tenant isolation via JWT org claim + membership verification
- Safe user DTOs (secret columns never leave server)

### API Protection
- Rate limiting (per-IP sliding window)
- Input validation (Zod on ~24 routes)
- Input sanitization (XSS pattern stripping)
- Query validation (injection/prototype pollution guard)
- 1MB JSON cap
- CSRF protection (ENFORCE_CSRF=true)
- Brute-force protection

### Security Headers
- CSP (restrictive), HSTS (2 years, preload), X-Frame-Options (DENY)
- X-Content-Type-Options (nosniff), Permissions-Policy
- CORP/COOP, Referrer-Policy

### Container Security
- Non-root user (pern, uid 1001)
- Read-only filesystem not enforced (writable /app)
- No privileged containers
- Health checks configured

### Secrets Management
- .env.example has placeholders only
- No .env files tracked in git
- .dockerignore prevents .env bake into images
- K8s secrets are templates (REPLACE_ME)

### Network Exposure
- Backend ports: 3000 (HTTP), 8080 (WS adapter), 8081 (actuator WS)
- PostgreSQL: 5432 (should not be exposed publicly)
- Redis: 6379 (should not be exposed publicly)
- MQTT: 1883, 9001 (should be restricted)
- Frontend: 80 (nginx)

### Remaining Security Risks
1. Register mints pre-verification token (P2)
2. No session invalidation on password reset (P2)
3. No refresh token reuse detection (P2)
4. Webhook SSRF surface (Low, mitigated)
5. Login error oracle (Low)
