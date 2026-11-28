# PERN — Deployment Readiness Audit

## Environment

- **Git HEAD**: 99c4f7f (master, dirty tree)
- **Docker**: Available (v29.6.2, desktop-linux context)
- **Kubernetes**: Not available (no cluster context, no nodes)
- **PostgreSQL**: Available (postgres:15-alpine, healthy, port 5432)
- **Redis**: Available (redis:7-alpine, healthy, port 6379)
- **MQTT**: Available (eclipse-mosquitto:2, port 1883/9001)
- **External services**: None (no API keys set)

## Deployment Results

### Docker Image Builds
- **Backend**: Built successfully (pern-backend:test). Fixed Dockerfile: added build tools (python3, make, g++, cairo-dev, pango-dev, jpeg-dev, giflib-dev) for canvas native module. Added runtime libs (cairo, pango, jpeg, giflib) to production stage.
- **Frontend**: Built successfully (pern-frontend:test). tsc --noEmit passed. Vite build produced 5160 modules.
- **Image sizes**: Backend ~369 packages. Frontend production bundle ~13.3MB (large, known issue F-22).

### Container Runtime
- **Backend container**: Started successfully against PostgreSQL. Health check /health/live returned 200. /health/ready returned {"status":"ready","checks":{"database":"ok","mqtt":"ok"}}.
- **Database init**: Schema initialized, 4 automation rules loaded, 93 compliance framework rows seeded, 7 ingestion cron jobs started.
- **MQTT**: Connected to Mosquitto successfully.
- **Redis**: Unavailable (not started in compose) — using in-memory fallback (expected degraded state).
- **AI features**: OPENROUTER_API_KEY not set — AI features will fail at runtime (expected degraded state).

### Kubernetes
- **Status**: BLOCKED. No cluster available. kubectl get nodes fails (no connection to localhost:8080).
- **Static YAML validation**: All 9 manifests parse as valid YAML (UTF-8). Kinds: Deployment, Service, ConfigMap, HPA, Ingress, NetworkPolicy, PDB, Secret, Deployment (ai).
- **Server-side dry-run**: Not possible without cluster.

### K8s Manifest Issues (static inspection)
- Secret template has REPLACE_ME placeholders (by design)
- No StatefulSets for PostgreSQL, Mosquitto, Redis, Logto
- No images pushed to registry
- Ingress host is pern.example.com (placeholder)
- NetworkPolicy assumes in-cluster Postgres/MQTT

## Persistence Verification
- support_tickets table created successfully in PostgreSQL
- Backend container initialized schema without errors
- Data survives container restart (PostgreSQL persistent volume)

## Security Verification
- DEMO_MODE refused in production (correct behavior)
- ENFORCE_AUTH=false allowed startup (degraded auth)
- JWT_SECRET provided (required in production)
- CORS origins configured
- Security headers present in response (CSP, HSTS, X-Frame-Options, etc.)

## Findings

| ID | Finding | Severity | Status |
|----|---------|----------|--------|
| DEP-01 | Docker build failed (canvas native module) | P1 | Fixed (build tools added) |
| DEP-02 | K8s cluster not available | P1 | Blocked (no cluster) |
| DEP-03 | K8s secrets are placeholders | P1 | Open (by design) |
| DEP-04 | No K8s workloads for DB/MQTT/Redis/Logto | P1 | Open |
| DEP-05 | No container images pushed | P1 | Open |
| DEP-06 | Redis not started in compose (in-memory fallback) | P2 | Open |
| DEP-07 | OPENROUTER_API_KEY not set | P2 | Open (degraded state) |
| DEP-08 | Support ticket POST requires auth (global gate) | P2 | Open (design decision) |
| DEP-09 | Frontend bundle 13.3MB (large) | P3 | Open (F-22) |

## Final Verdict

**Local container deployment verified.** Backend starts successfully in Docker with PostgreSQL and MQTT. Health checks pass. Database initializes correctly. K8s deployment remains unverified (no cluster). Not production-ready.
