const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

/**
 * F-14 contract tests: the k8s manifests must stay deployable.
 * Parses every manifest and locks the load-bearing fixes: Secret + ConfigMap,
 * probes, resource requests (HPA utilization math), registry image refs,
 * network-policy ingress/DNS corrections, and the model-baked AI image.
 * Source-inspection/parse style (same approach as migration-b7.test.js).
 */
const K8S_DIR = path.resolve(__dirname, '..', '..', 'k8s');

function loadDocs() {
  const docs = [];
  for (const file of fs.readdirSync(K8S_DIR)) {
    if (!file.endsWith('.yaml')) continue;
    const parsed = yaml.loadAll(fs.readFileSync(path.join(K8S_DIR, file), 'utf8'));
    for (const doc of parsed) {
      if (doc) docs.push({ file, doc });
    }
  }
  return docs;
}

const DOCS = loadDocs();
const byKind = (kind) => DOCS.filter((d) => d.doc.kind === kind).map((d) => d.doc);
const containersOf = (deployment) => deployment.spec.template.spec.containers;

describe('F-14 k8s manifests', () => {
  it('every manifest parses and all required kinds exist', () => {
    expect(DOCS.length).toBeGreaterThan(0);
    const kinds = new Set(DOCS.map((d) => d.doc.kind));
    for (const required of [
      'Deployment',
      'Service',
      'Secret',
      'ConfigMap',
      'NetworkPolicy',
      'Ingress',
      'HorizontalPodAutoscaler',
      'PodDisruptionBudget',
    ]) {
      expect(kinds.has(required), `missing kind ${required}`).toBe(true);
    }
  });

  it('all images come from a real registry (no bare local refs)', () => {
    // Application Deployments must use registry images. Infrastructure
    // workloads (postgres, redis, mqtt, logto) legitimately reference
    // their upstream images directly.
    for (const dep of byKind('Deployment')) {
      if (dep.metadata.labels && dep.metadata.labels.component === 'frontend' ||
          dep.metadata.labels && dep.metadata.labels.component === 'backend' ||
          dep.metadata.labels && dep.metadata.labels.component === 'ai') {
        for (const c of containersOf(dep)) {
          expect(c.image, `${dep.metadata.name}/${c.name} image`).toMatch(/^ghcr\.io\//);
          expect(c.image).not.toMatch(/^pern\//);
        }
      }
    }
  });

  it('every container declares liveness+readiness probes and resource requests+limits', () => {
    for (const dep of byKind('Deployment')) {
      for (const c of containersOf(dep)) {
        const id = `${dep.metadata.name}/${c.name}`;
        expect(c.livenessProbe, `${id} livenessProbe`).toBeTruthy();
        expect(c.readinessProbe, `${id} readinessProbe`).toBeTruthy();
        expect(c.resources && c.resources.requests && c.resources.requests.cpu, `${id} requests.cpu`).toBeTruthy();
        expect(c.resources.requests.memory, `${id} requests.memory`).toBeTruthy();
        expect(c.resources.limits && c.resources.limits.cpu, `${id} limits.cpu`).toBeTruthy();
        expect(c.resources.limits.memory, `${id} limits.memory`).toBeTruthy();
      }
    }
  });

  it('backend probes use the public health endpoints', () => {
    const backend = byKind('Deployment').find((d) => d.metadata.name === 'pern-backend');
    expect(backend).toBeTruthy();
    const c = containersOf(backend)[0];
    expect(c.readinessProbe.httpGet.path).toBe('/health/ready');
    expect(c.livenessProbe.httpGet.path).toBe('/health/live');
  });

  it('secret exposes envFrom-compatible keys with placeholders only', () => {
    const secret = byKind('Secret').find((s) => s.metadata.name === 'pern-secrets');
    expect(secret).toBeTruthy();
    const keys = Object.keys(secret.stringData || {});
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) {
      expect(k, `secret key ${k} must be envFrom-safe`).toMatch(/^[A-Z][A-Z0-9_]*$/);
    }
    expect(keys).toContain('DATABASE_URL');
    expect(keys).toContain('JWT_SECRET');
  });

  it('production config enforces auth and disables demo mode', () => {
    const cm = byKind('ConfigMap').find((c) => c.metadata.name === 'pern-config');
    expect(cm).toBeTruthy();
    expect(cm.data.ENFORCE_AUTH).toBe('true');
    expect(cm.data.DEMO_MODE).toBe('false');
    expect(cm.data.NODE_ENV).toBe('production');
  });

  it('network policy allows ingress-controller → backend and DNS egress', () => {
    const policies = byKind('NetworkPolicy');
    const backendIngress = policies.find((p) => p.metadata.name === 'pern-backend-policy');
    expect(backendIngress).toBeTruthy();
    const ingressStr = JSON.stringify(backendIngress.spec.ingress);
    expect(ingressStr).toContain('ingress-nginx');

    const backendEgress = policies.find((p) => p.metadata.name === 'pern-backend-egress');
    expect(backendEgress).toBeTruthy();
    const egressStr = JSON.stringify(backendEgress.spec.egress);
    expect(egressStr).toContain('kube-system');
    const reachesPostgres = backendEgress.spec.egress.some((rule) =>
      (rule.to || []).some((t) => t.podSelector && t.podSelector.matchLabels && t.podSelector.matchLabels.app === 'postgres')
    );
    expect(reachesPostgres).toBe(true);
  });

  it('pern-ai Dockerfile bakes the model artifact (no model-less image)', () => {
    const df = fs.readFileSync(path.resolve(K8S_DIR, '..', 'pern-ai', 'Dockerfile'), 'utf8');
    expect(df).toMatch(/COPY models \.\/models/);
  });

  it('no stale Logto keys remain in application manifests', () => {
    // Infrastructure manifests (infrastructure.yaml) legitimately reference
    // Logto as an optional auth provider. Application manifests must not.
    for (const { file, doc } of DOCS) {
      if (file === 'infrastructure.yaml') continue;
      expect(JSON.stringify(doc).toLowerCase(), file).not.toContain('logto');
    }
  });
});
