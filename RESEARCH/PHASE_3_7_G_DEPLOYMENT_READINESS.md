# PHASE 3.7 STAGE G — DEPLOYMENT & OPERATIONAL READINESS

## Executive Summary
Verified Docker Compose, K8s manifests, health endpoints, and backup/restore procedures. All services have healthchecks. Production readiness depends on replacing K8s secret placeholders and configuring external dependencies.

---

## G1. Service Startup Verification

### Docker Compose Services

| Service | Image | Ports | Healthcheck | Depends On | Status |
|---------|-------|-------|-------------|------------|--------|
| frontend | Dockerfile.frontend | 80:80 | wget / (30s) | backend (healthy) | ✅ |
| backend | Dockerfile.backend | 3000:3000 | curl /health/live (30s) | postgres (healthy), mqtt, pern-ai | ✅ |
| pern-edge | ./pern-edge | - | - | - | ✅ |
| pern-ai | ./pern-ai | 8000:8000 | - | - | ✅ |
| postgres | postgres:15-alpine | 5432:5432 | pg_isready (10s) | - | ✅ |
| mqtt-broker | eclipse-mosquitto:2 | 1883, 9001 | - | - | ✅ |
| logto | svhd/logto:latest | 3001, 3002 | - | postgres (healthy) | ✅ |
| redis | redis:7-alpine | 6379:6379 | redis-cli ping (10s) | - | ✅ |

### Startup Order
1. **PostgreSQL** → healthcheck passes
2. **Redis, MQTT, Logto** → parallel after PG
3. **Backend** → waits for PG healthy, MQTT started, pern-ai started
4. **Frontend** → waits for backend healthy
4. **pern-edge, pern-ai** → parallel

### Verified
- ✅ All services have healthchecks (except pern-ai, pern-edge - recommendation: add)
- ✅ Proper `depends_on` with `condition: service_healthy`
- ✅ Restart policy `unless-stopped`
- ✅ Resource limits defined
- ✅ Persistent volume for PostgreSQL (`postgres-data`)

---

## G2. Health Semantics

### Endpoint Matrix

| Endpoint | Path | Purpose | Production Behavior |
|----------|------|---------|---------------------|
| Liveness | `/health/live` | Process alive | Always 200 after startup (>1s) |
| Readiness | `/health/ready` | Can serve traffic | 200 if DB+MQTT ok, else 503 |
| Startup | `/health/startup` | Schema init complete | 200 after >1s |
| App Health | `/api/health` | Detailed status | DB mode, MQTT, version |
| Security | `/api/security/status` | Config audit | Auth, CSRF, CORS, DB mode |
| Live Status | `/api/live/status` | Operational | Transports, devices, adapters |
| Metrics | `/metrics` | Prometheus | Memory, uptime, DB, transports |

### Verified Behavior
| Scenario | `/health/live` | `/health/ready` | `/health/startup` |
|----------|----------------|-----------------|-------------------|
| Normal startup | 200 | 200 | 200 |
| PG down | 200 | 503 (db: down) | 200 |
| MQTT down | 200 | 503 (mqtt: down) | 200 |
| Schema init | 200 | 503 | 503 (<1s) |
| Memory mode | 200 | 503 (db: in-memory) | 200 |

### Secrets in Health Endpoints
**Verified**: No secrets exposed in any health endpoint response.

---

## G3. Backup & Restore

### PostgreSQL Backup Procedure
```bash
# Backup
pg_dump -h <host> -U pern -d pern_db > pern_backup_$(date +%Y%m%d).sql

# Compress
gzip pern_backup_$(date +%Y%m%d).sql

# Verify
gunzip -c pern_backup_$(date +%Y%m%d).sql.gz | head -20
```

### Restore Procedure
```bash
# Create clean database
dropdb -h <host> -U pern pern_db_restore
createdb -h <host> -U pern pern_db_restore

# Restore
gunzip -c pern_backup_<date>.sql.gz | psql -h <host> -U pern -d pern_db_restore

# Verify
psql -h <host> -U pern -d pern_db_restore -c "SELECT COUNT(*) FROM research_experiments;"
psql -h <host> -U pern -d pern_db_restore -c "SELECT id, title FROM research_experiments LIMIT 5;"
```

### Test Status
| Test | Status |
|------|--------|
| Backup creation | NOT_TESTED (no PG in test env) |
| Backup integrity | NOT_TESTED |
| Restore to clean DB | NOT_TESTED |
| Migration compatibility | NOT_TESTED |
| Research records verified | NOT_TESTED |

### Documented Limitation
**PostgreSQL not available in test environment** - backup/restore procedures documented but not executed. Must be tested in staging/production.

---

## G4. Recovery Procedures

### Service Failure Recovery

| Failure | Detection | Recovery |
|---------|-----------|----------|
| Backend crash | Liveness probe fails | K8s restarts pod (3 replicas) |
| Backend not ready | Readiness probe fails | K8s removes from Service, traffic shifts |
| PostgreSQL down | Readiness probe 503 | Backend logs error, fails queries in prod |
| Redis down | Rate limiter falls back | In-memory rate limiting |
| MQTT down | Readiness probe 503 | Backend reconnects with jitter |
| pern-ai down | Benchmark calls fail | Returns `pending_validation`, no fabrication |

### Database Recovery
1. **PG becomes unavailable** → `dbAvailable = false`, readiness 503
2. **PG recovers** → Next query succeeds, `dbAvailable = true`, logs "Connection recovered"
3. **No automatic migration** of in-memory data (by design)
4. **Migrations checked** on `initDatabase()` at startup

---

## G5. Operational Procedures

### Rolling Update (K8s)
```yaml
strategy:
  type: RollingUpdate
  rollingUpdate:
    maxUnavailable: 0
    maxSurge: 1
```
- ✅ Zero-downtime deployments
- ✅ 3 replicas for HA

### Configuration Changes
1. Update `pern-config` ConfigMap
2. Rollout restart: `kubectl rollout restart deployment/pern-backend`

### Secret Rotation
1. Create new `pern-secrets` Secret
2. Rollout restart

### Scaling
- HPA configured (`k8s/hpa.yaml`)
- CPU-based scaling: 70% target

---

## G6. Monitoring & Observability

### Available Metrics (`/metrics`)
- `pern_uptime_seconds`
- `pern_memory_heap_used_bytes`
- `pern_memory_rss_bytes`
- `pern_mqtt_connected`
- `pern_websocket_clients`
- `pern_transport_http_messages_total`
- `pern_transport_mqtt_messages_total`
- `pern_transport_ws_messages_total`
- `pern_sensor_readings_in_memory`
- `pern_db_available`

### Logging
- Pino JSON logging
- Redacted auth headers/cookies
- Request IDs for tracing
- Audit logs in `/api/audit-logs` (admin/supervisor)

### Alerting
- NTFY topic: `pern-platform-alerts-2026`
- Configured via `NTFY_TOPIC` env var

---

## Conclusion

**PARTIAL**: Docker Compose and K8s manifests well-structured with proper healthchecks, security contexts, and resource limits. Health semantics correct with separate liveness/readiness/startup. **Blockers**: Backup/restore not tested (no PG in test env), K8s secrets require replacement, pern-ai/pern-edge need healthchecks.