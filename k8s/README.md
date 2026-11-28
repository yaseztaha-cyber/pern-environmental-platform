# PERN — Kubernetes deployment

Deploys three workloads: **pern-frontend** (nginx, :80), **pern-backend**
(Node.js API, :3000) and **pern-ai** (FastAPI forecast microservice, :8000).
Ingress routes `/api` → backend and `/` → frontend on one hostname.

## 0. Prerequisites

- A cluster with an nginx ingress controller and cert-manager
  (`letsencrypt-prod` ClusterIssuer), or adjust `k8s/ingress.yaml`.
- `kubectl` pointed at the target namespace.
- A container registry with the three images pushed:

```bash
docker build -f Dockerfile.backend  -t ghcr.io/yaseztaha-cyber/pern-backend:latest  .
docker build -f Dockerfile.frontend -t ghcr.io/yaseztaha-cyber/pern-frontend:latest .
docker build -t ghcr.io/yaseztaha-cyber/pern-ai:latest pern-ai
docker push ghcr.io/yaseztaha-cyber/pern-backend:latest
docker push ghcr.io/yaseztaha-cyber/pern-frontend:latest
docker push ghcr.io/yaseztaha-cyber/pern-ai:latest
```

Pin a real tag/digest for production instead of `:latest`
(`kubectl set image deployment/pern-backend pern-backend=…@sha256:…`).

## 1. External dependencies

| Dependency | Expected by default manifests | Notes |
|---|---|---|
| PostgreSQL | pod `app: postgres` reachable at `postgres:5432` | `DATABASE_URL` in the Secret; adjust host in both |
| MQTT broker | pod `app: mqtt` reachable at `mqtt:1883` | `MQTT_BROKER` in the ConfigMap |
| DNS / HTTPS / SMTP egress | allowed by `pern-backend-egress` | upstream APIs (Open-Meteo, WAQI, …), SMTP 587 |

If Postgres/MQTT are **external** services, replace the `podSelector` entries
in `k8s/networkpolicy.yaml` (`pern-backend-egress`) with `ipBlock` rules for
the real endpoints — otherwise the backend's egress is denied.

## 2. Deploy

```bash
# 2.1 Real secrets FIRST (never apply secret.yaml with REPLACE_ME values):
kubectl create secret generic pern-secrets \
  --from-literal=DATABASE_URL='postgresql://pern:<pw>@postgres:5432/pern_db' \
  --from-literal=JWT_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")" \
  --from-literal=SMTP_HOST=smtp.example.com --from-literal=SMTP_PORT=587 \
  --from-literal=SMTP_USER=<user> --from-literal=SMTP_PASS=<pass> \
  --from-literal=SMTP_FROM=alerts@example.com \
  --dry-run=client -o yaml | kubectl apply -f -

kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/deployment.yaml
kubectl apply -f k8s/ai-deployment.yaml
kubectl apply -f k8s/networkpolicy.yaml
kubectl apply -f k8s/hpa.yaml
kubectl apply -f k8s/pdb.yaml
kubectl apply -f k8s/ingress.yaml   # after editing the hostname
```

Replace `pern.example.com` in `k8s/ingress.yaml` and `ALLOWED_ORIGINS` in
`k8s/configmap.yaml` with the real hostname.

## 3. Health and scaling

- Backend probes: startup+liveness `/health/live`, readiness `/health/ready`
  (both public — no token required; readiness reports database + MQTT state).
- Frontend probes: `GET /` on :80. AI probes: `GET /health` on :8000.
- HPAs scale on CPU utilization; resource requests are set on every container
  (required for utilization math).

## 4. Known operational notes

- **SMTP is mandatory for self-service signup**: with empty `SMTP_*` the
  backend cannot send verification e-mails, so self-registered users cannot
  complete login (the login is correctly blocked with `EMAIL_NOT_VERIFIED`).
  Configure SMTP or provision users directly.
- **AI model artifact**: baked into the pern-ai image at build time. After
  rebuilding `pern-ai/models/forecast_artifact.joblib`, rebuild + push the
  image and roll the deployment.
- **WebSockets / raw MQTT**: browsers connect to the MQTT broker directly;
  expose a WSS endpoint for it. The ingress only serves HTTP(S) `/api` + `/`.
- The frontend container's nginx `/api` proxy (`pern-frontend/nginx.conf`)
  targets the compose service name `backend`; in Kubernetes `/api` is routed
  by the ingress to `pern-backend-service`, so the in-container proxy is not
  used (keep both in sync if that ever changes).
