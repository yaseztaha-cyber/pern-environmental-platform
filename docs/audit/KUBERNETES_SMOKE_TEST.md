# PERN — Kubernetes Deployment Smoke Test

## Prerequisites

1. Kubernetes cluster available (minikube, kind, or Docker Desktop K8s)
2. kubectl configured with correct context
3. Docker images built and pushed to registry (or loaded into cluster)
4. Real secrets created out-of-band

## Image Build Commands

```bash
# Backend
docker build -f Dockerfile.backend -t pern-backend:latest .
docker tag pern-backend:latest ghcr.io/yaseztaha-cyber/pern-backend:latest
docker push ghcr.io/yaseztaha-cyber/pern-backend:latest

# Frontend
docker build -f Dockerfile.frontend -t pern-frontend:latest .
docker tag pern-frontend:latest ghcr.io/yaseztaha-cyber/pern-frontend:latest
docker push ghcr.io/yaseztaha-cyber/pern-frontend:latest
```

## Deployment Order

```bash
# 1. Create namespace
kubectl create namespace pern

# 2. Create secrets (out-of-band, not from secret.yaml)
kubectl create secret generic pern-secrets -n pern \
  --from-literal=DATABASE_URL="postgresql://pern:PASSWORD@postgres:5432/pern_db" \
  --from-literal=JWT_SECRET="$(openssl rand -hex 32)" \
  --from-literal=POSTGRES_USER=pern \
  --from-literal=POSTGRES_PASSWORD=PASSWORD \
  --from-literal=POSTGRES_DB=pern_db

# 3. Apply configmap
kubectl apply -f k8s/configmap.yaml -n pern

# 4. Apply infrastructure (postgres, redis, mqtt, logto)
kubectl apply -f k8s/infrastructure.yaml -n pern

# 5. Wait for infrastructure
kubectl wait --for=condition=ready pod -l app=postgres -n pern --timeout=120s
kubectl wait --for=condition=ready pod -l app=redis -n pern --timeout=60s
kubectl wait --for=condition=ready pod -l app=mqtt -n pern --timeout=60s

# 6. Apply application
kubectl apply -f k8s/deployment.yaml -n pern
kubectl apply -f k8s/ai-deployment.yaml -n pern
kubectl apply -f k8s/hpa.yaml -n pern
kubectl apply -f k8s/pdb.yaml -n pern
kubectl apply -f k8s/networkpolicy.yaml -n pern
kubectl apply -f k8s/ingress.yaml -n pern

# 7. Wait for application
kubectl wait --for=condition=ready pod -l app=pern-backend -n pern --timeout=120s
kubectl wait --for=condition=ready pod -l app=pern-frontend -n pern --timeout=120s
kubectl wait --for=condition=ready pod -l app=pern-ai -n pern --timeout=120s
```

## Smoke Test Checklist

### Workload Readiness
- [ ] `kubectl get pods -n pern` — all pods Running/Ready
- [ ] `kubectl get deployments -n pern` — all deployments have ready replicas
- [ ] `kubectl get statefulsets -n pern` — all statefulsets have ready replicas

### Service Endpoints
- [ ] `kubectl get endpoints -n pern` — all services have endpoints
- [ ] `kubectl get svc -n pern` — all services created

### Health Checks
- [ ] Backend live: `curl http://<backend-svc>:3000/health/live` → {"status":"alive"}
- [ ] Backend ready: `curl http://<backend-svc>:3000/health/ready` → {"status":"ready","checks":{"database":"ok","mqtt":"ok"}}
- [ ] pern-ai health: `curl http://<ai-svc>:8000/health` → 200

### Database
- [ ] `kubectl exec -it postgres-0 -n pern -- psql -U pern -d pern_db -c "SELECT count(*) FROM automation_rules"` → 4
- [ ] `kubectl exec -it postgres-0 -n pern -- psql -U pern -d pern_db -c "SELECT count(*) FROM compliance_frameworks"` → 93

### MQTT
- [ ] Backend logs show "[MQTT] Connected to Mosquitto"
- [ ] Test message published to `pern/sensors/test-device/data` appears in backend logs

### Frontend
- [ ] Frontend loads at ingress URL
- [ ] No console errors in browser
- [ ] API calls to backend succeed

### Support Ticket Persistence
- [ ] Create test ticket via API
- [ ] Restart backend pod
- [ ] Verify ticket still exists

### Redis
- [ ] Redis available: health check shows redis ok
- [ ] Redis unavailable: backend starts with in-memory fallback (check logs)

### Provenance
- [ ] Sensor reading carries provenance field
- [ ] Simulated data labeled as simulated

### Forecast
- [ ] Forecast request succeeds (if pern-ai is running and artifact loaded)
- [ ] Forecast response includes provenance and interval metadata

### Logs and Metrics
- [ ] Backend logs accessible via `kubectl logs`
- [ ] No secrets in logs
- [ ] Prometheus scraping backend metrics (if configured)

## Pass/Fail Criteria

A smoke test passes only if ALL of the following are true:
1. All pods are Running and Ready
2. All health checks return 200
3. Database has expected seed data (4 rules, 93 frameworks)
4. Backend connects to PostgreSQL and MQTT
5. Support ticket persists across restart
6. No secrets in logs
7. Frontend loads without console errors

A running Pod alone is NOT a successful smoke test.
PYEOF