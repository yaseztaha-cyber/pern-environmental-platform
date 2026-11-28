# PERN — Observability and Performance

## Observability

### Logging
- Pino structured JSON logging (pino-http)
- Request logging: method, URL, status, duration, IP, user-agent
- Audit logger: DB rows for state-changing /api requests
- Enhanced security headers

### Metrics
- /metrics endpoint (Prometheus format)
- Prometheus config: scrapes backend:3000/metrics, frontend:80/metrics
- Issue: Frontend has no /metrics endpoint (scrape errors)
- Issue: Postgres/Redis exporter jobs removed (E4)

### Tracing
- OpenTelemetry (OTEL_ENABLED gate)
- @opentelemetry/* dependencies
- Not enabled by default; no collector configured

### Health Checks
- /health/live: {"status":"alive"}
- /health/ready: {"status":"ready","checks":{"database":"ok","mqtt":"ok"}}
- Docker HEALTHCHECK on backend (curl /health/live)
- K8s probes configured (liveness + readiness)

### Monitoring Gaps
- No alerting rules
- No exporter sidecars (postgres/redis)
- No distributed tracing collector
- Frontend has no metrics endpoint
- No log aggregation (ELK/Loki)

## Performance

### Frontend
- Bundle size: ~13.3MB (large, known issue F-22)
- Code splitting: Lazy-loaded pages via React Router
- Largest chunks: charts 577KB, vendor 454KB, cytoscape 435KB, pdf 401KB, react-vendor 373KB, mqtt 358KB
- Image optimization: Team photos compressed (ahmed 226KB→49KB, eyad 383KB→74KB)

### Backend
- List caps: 50-5000 rows per endpoint
- N+1 elimination: LATERAL/batch queries
- Cache: API cache with Redis + in-memory, TTL-based
- Compression: gzip on all responses
- Connection pooling: pg pool

### Measured (Docker container)
- Backend startup: ~15 seconds (DB init + compliance seeding + ingestion scheduler)
- Health check response: ~11ms
- Database init: 4 automation rules loaded, 93 compliance rows seeded
- Ingestion scheduler: 7 cron jobs started

### Not Measured
- API response latency under load
- Database connection usage
- MQTT message processing rate
- WebSocket fan-out behavior
- Memory/CPU under load
- Forecast inference latency
