# PERN — Kubernetes Runtime Verification

## Status: BLOCKED (no cluster available)

No Kubernetes cluster is available in this environment. kubectl get nodes fails (no connection to localhost:8080). All verification is static only.

## Static Validation

All 10 K8s manifests parse as valid YAML (UTF-8 encoding):

| Manifest | Kind(s) | Parse Status |
|----------|---------|--------------|
| ai-deployment.yaml | Deployment, Service | Valid YAML |
| configmap.yaml | ConfigMap | Valid YAML |
| deployment.yaml | Deployment (×2), Service (×2) | Valid YAML |
| hpa.yaml | HPA (×2) | Valid YAML |
| ingress.yaml | Ingress | Valid YAML |
| infrastructure.yaml | StatefulSet (×3), Service (×4), Deployment, Service | Valid YAML (NEW) |
| networkpolicy.yaml | NetworkPolicy (×5) | Valid YAML |
| pdb.yaml | PDB (×2) | Valid YAML |
| secret.yaml | Secret | Valid YAML |

## Six K8s Findings and Dispositions

| # | Finding | Severity | Disposition | Action Taken |
|---|---------|----------|-------------|--------------|
| 1 | Secret template has REPLACE_ME placeholders | P1 | By design (template) | Documented; create real secrets out-of-band |
| 2 | No StatefulSets for PostgreSQL, Mosquitto, Redis, Logto | P1 | Fixed | Created `k8s/infrastructure.yaml` with StatefulSets + Services |
| 3 | No container images pushed to registry | P1 | Blocked | Documented build/push commands in smoke test |
| 4 | Ingress host is pern.example.com (placeholder) | P2 | Open | Adjust to real hostname before deploy |
| 5 | NetworkPolicy assumes in-cluster Postgres/MQTT | P2 | Open | Verify labels match infrastructure.yaml |
| 6 | K8s cluster not available | P1 | Blocked | No cluster in environment |

## Infrastructure Added (k8s/infrastructure.yaml)

- **postgres**: StatefulSet (1 replica, 10Gi PVC, readiness/liveness probes, pg_isready)
- **redis**: StatefulSet (1 replica, 2Gi PVC, appendonly, redis-cli ping probes)
- **mqtt-broker**: StatefulSet (1 replica, 2Gi PVC, TCP probes on port 1883)
- **logto**: Deployment (1 replica, HTTP probes on port 3001)

Each has a corresponding Service (headless for StatefulSets, ClusterIP for logto).

## Required to Complete K8s Verification

1. Start a Kubernetes cluster (minikube, kind, or Docker Desktop K8s)
2. Build and push images to GHCR
3. Create real secrets out-of-band (per smoke test procedure)
4. Apply manifests in order (infrastructure → application → ingress)
5. Run smoke test checklist
6. Verify persistence across pod restarts
7. Verify service-to-service communication

## Smoke Test

See `docs/audit/KUBERNETES_SMOKE_TEST.md` for the complete smoke test procedure.
PYEOF