# PERN Remediation Report

Executive summary of the master remediation project (Phases A→H) executed
against `AUDIT_REPORT.md` findings F-01–F-23. All changes are evidence-driven:
no fake success, no broad rewrites, no deleted user work, no secrets inspected
or committed, no destructive git operations.

Repository: `D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5`
Branch: `master`, HEAD `99c4f7f`. Working tree dirty (pre-existing user work
preserved). No commits made.

---

## Method

Investigate → implement → test → verify → document → continue, per finding.
Backend and frontend suites run sequentially. Every finding re-validated against
current code before/after change; audit claims found outdated were documented as
such rather than "fixed" twice.

---

## Finding-by-finding status

| F-ID | Severity | Title | Status | Where verified |
|------|----------|-------|--------|----------------|
| F-01 | P0 | Demo-mode default + dev-user/admin fallback (incl. WS) | FIXED | A: `ENFORCE_AUTH=true` default; localhost-only demo opt-in; WS fallbacks replaced with `grantDemoIdentity()`; live :3101 DEMO_MODE=false, login gated on `email_verified` |
| F-02 | P0 | RBAC absent on most state-changing routes | FIXED | A/B: `requireRole` + ownership on all writes; deny-by-default router audit; `authz-matrix.test.js` (44 tests) |
| F-03 | P0 | User secret columns returned by GET users | FIXED | A3: `toSafeUser()`/`toSafeUserList()` allowlist; `users.test.js` asserts secrets absent |
| F-04 | P0 | Tenant isolation by client header | FIXED | A/B: JWT org claim + per-request membership verify; `requireOrgMembership()` |
| F-05 | P0 | Simulated values indistinguishable from measurements | FIXED | A5/B5: provenance end-to-end, `is_simulated`, trust decay, UI badges; seed-random writes removed |
| F-06 | P0 | Weak/default secret material in on-disk env + source fallback | FIXED | A4: fail-closed secret resolution, 32B+ generation, `validateEnv` denylist; `.env` not tracked |
| F-07 | P1 | Unit contradictions (CO ppb/ppm, ppb↔µg/m³, m/s↔km/h) | FIXED | B1: canonical unit layer `lib/units.js` + conversions; CO re-anchored to NAAQS ppb |
| F-08 | P1 | Silent simulation with full trust, no flag | FIXED | B4/B6: `is_simulated` column, trust penalty, honest UI states, adapter refusal |
| F-09 | P1 | Calibrated engine unwired; heuristic mislabeled | FIXED | C1-C2: Predictions wired to pern-ai; EHI horizon cards relabeled "Experimental outlook" |
| F-10 | P1 | Health-label math uncited | FIXED | C3-C5: `basis`/`ref` citations; uncertainty intervals; fake AQI removed |
| F-11 | P1 | Dashboard crash on unvalidated health shape | FIXED | C6: `parseHealthShape` guard + fallback card |
| F-12 | P1 | Rules spinner; exports no-op; empty-export toast | FIXED | C6: `finally` clears loading; `404 EXPORT_EMPTY`; real-success toasts only |
| F-13 | P1 | E2E false positives (weak asserts + demo bypass) | FIXED | F1: real-credential + failure-path specs; live 8/1/0/0 |
| F-14 | P1 | K8s un-deployable + AI model-less | FIXED | F2: manifests/secrets/probes/resources/netpol; AI image build+run verified (`libgomp1`, `COPY models`, non-root) |
| F-15 | P1 | Stack down (foreign ports, Postgres down) | FIXED | F1: isolated runtime :3101 + restored Postgres `pern_f1_verify`; live-verified |
| F-16 | P2 | Mixed error envelopes; 200-nulls/fallbacks | FIXED | E1/C6: canonical `sendError` envelope; 503-on-failure discipline |
| F-17 | P2 | No dedup, triple epochs, unvalidated ranges | FIXED | B2/B3: idempotency keys, epoch canon, `sanitizeSensors`, range guards |
| F-18 | P2 | UI/UX: mojibake, overlap, zero-as-Good, Maps badge, guard | FIXED | D1-D5: locale re-encode (240 replacements), zero-states, Maps badge, guard/onboarding |
| F-19 | P2 | Cosmetic test pockets; ~30 routers/pages uncovered | PARTIAL | D1: ship-path tests replace tautologies; new `router-ship-path.test.js` + `pages-interaction.test.tsx`; `pages.test.tsx` remains mock-heavy |
| F-20 | P2 | Env drift, VITE bake trap, exporter mismatch, clutter | PARTIAL | F3: `.env.example` contract; E4: exporter alignment; `.dockerignore` + VITE build-arg wired; committed clutter (dist/, logs) gitignored, preserved |
| F-21 | P3 | God files; 3-runtime math duplication; naming drift | PARTIAL | E3.4: math duplication collapsed (single `ehi-category` + `epaAQI`); `units.js` adapter; roles coherent; god-file split deferred |
| F-22 | P3 | Perf: dist size, WS fan-out, triple logging, fixed reconnect | PARTIAL | E4: jittered MQTT backoff + log sampling; D5: landing dedupe 13.31→10.40 MB; WS cap + close 1013 verified |
| F-23 | INFO | Mobile/Arduino/uploads/$viteOut/node_modules follow-ups | OPEN | Out of remediation scope by design |

---

## Phase summary

| Phase | Scope | Status |
|-------|-------|--------|
| 0 | Baseline, safety, execution plan | COMPLETE |
| A | Auth + demo safety, authorization, DTOs, secret hygiene, provenance, honest fallbacks | COMPLETE |
| B | Units, hardware truth, ingestion validation, trust, EHI/thresholds, adapters, migration | COMPLETE |
| C | Predictions wiring, health-label math, dashboard guard, rules/export honesty, canonical errors | COMPLETE |
| D | Test depth, flows honesty, UI/UX honesty, locale encoding | COMPLETE |
| E | Envelope, residue/perf, architecture seams, jobs/sockets, maintainability | COMPLETE |
| F | Isolated runtime, k8s/deployment, CI/ZAP, monitoring | COMPLETE |
| G | UI/a11y/perf | VERIFIED (automatable) + residuals |
| H | Forensic re-audit + release verdict | COMPLETE (register above) |

---

## Test results (final, actual counts)

| Suite | Command | Result |
|-------|---------|--------|
| Backend vitest | `pern-backend: npm test -- --run` | 43 files / 571 passed |
| Frontend vitest | `pern-frontend: npm test -- --run` | 17 files / 166 passed |
| Frontend typecheck | `pern-frontend: npx tsc --noEmit` | 0 errors |
| Frontend build | `pern-frontend: npx vite build` | Pass (25.5s) |
| pern-ai pytest | `pern-ai: python -m pytest -q` | 70 passed |
| E2e live (Playwright) | `E2E_BACKEND=1 ... npx playwright test` | 8 passed / 1 skipped / 0 failed |

Run backend and frontend **sequentially** (parallel runs cause load-induced
flakes on this machine).

---

## Release verdict

**RELEASE-CANDIDATE for a controlled pilot** — all P0 and P1 findings are FIXED
and live-verified on the isolated runtime (:3101 / `pern_f1_verify`,
`ENFORCE_AUTH=true`, `DEMO_MODE=false`).

Not production-ready until:
- F-19 coverage gaps closed (remaining routers/pages interaction coverage),
- F-20 committed clutter addressed (dist/, logs are gitignored; `.dockerignore`
  and VITE build-arg wiring done),
- Release artifacts reviewed and signed off.

No fake success claimed anywhere in this remediation. Release artifact /
commit decisions rest with the user (no commits made).

---

## Artifacts

- `REMEDIATION_PROGRESS.md` — maintained execution tracker (source of truth for phase status)
- `DATA_PROVENANCE_AND_UNITS.md` — this document's provenance/unit/trust/EHI/threshold/timestamp/validation/idempotency contracts
- `PREDICTION_METHODS.md` — calibrated forecast vs heuristic outlook honesty
- `REGRESSION_TEST_MATRIX.md` — test inventory, runner notes, coverage gaps
- `AUDIT_REPORT.md` — original forensic audit (preserved intact)
