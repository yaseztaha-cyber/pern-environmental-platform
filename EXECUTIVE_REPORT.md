# PERN Platform — Executive Report

**Generated:** 2026-10-22 (read-only scan, no files edited)
**Workspace:** `D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5`
**Repo HEAD:** `99c4f7f` (`master`, dirty tree: ~25 modified + 1 deleted, uncommitted)

---

## Table of Contents

1. [Scope & Method](#1-scope--method)
2. [Sectors (12 major components)](#2-sectors-12-major-components)
3. [Techniques by Sector](#3-techniques-by-sector)
4. [References (all cited standards)](#4-references-all-cited-standards)
5. [Placeholders (REPLACE_ME / empty / TBD)](#5-placeholders-replace_me--empty--tbd)
6. [Key Artifacts (committed documentation)](#6-key-artifacts-committed-documentation)
7. [Overall Readiness Summary](#7-overall-readiness-summary)

---

## 1. Scope & Method

This report is the result of a read-only scan of every file in the workspace. No application code was created, edited, or deleted. No dependencies installed. No servers/containers started, stopped, or restarted. No destructive requests. No secret values reproduced (file + category only).

The scan covered: root-level files, all 12 sectors (`pern-backend`, `pern-frontend`, `pern-mobile`, `pern-edge`, `pern-ai`, `pern-landing`, `arduino`, `k8s`, `monitoring`, `benchmark`, `uploads`, `parity-fixtures`), and every committed markdown/PDF/document artifact.

---

## 2. Sectors (12 major components)

| # | Sector | Path | Description | Tech | Status |
|---|--------|------|-------------|------|--------|
| 1 | Backend API | `pern-backend/` | Express 5 REST + MQTT + WebSocket server, 31 routes, ~31 services, PostgreSQL layer | Node 26, Express 5, pg, mqtt, ws, zod, helmet, pino | Complete (live-verified historically; currently down) |
| 2 | Frontend Dashboard | `pern-frontend/` | React 19 + Vite 8 SPA, 44 pages, Tailwind, Recharts, Leaflet, Framer Motion | React 19, TS 6, Vite 8 | Complete (tsc clean, build passes) |
| 3 | Mobile App | `pern-mobile/` | React Native/Expo scaffold, 5 screens, unwired (no npm scripts) | Expo 51, RN 0.74, TS 5.3 | Scaffold only (unwired) |
| 4 | Edge Agent | `pern-edge/` | Node.js MQTT→SQLite buffer agent, flushes to backend via HTTP | Node.js, better-sqlite3, mqtt | Complete (standalone agent) |
| 5 | AI Engine | `pern-ai/` | Python/FastAPI microservice, LightGBM + conformal quantile forecast artifacts | FastAPI, LightGBM, scikit-learn, joblib | Complete (70 tests pass, artifacts committed) |
| 6 | Landing Page | `pern-landing/` | React Three.js marketing site, 18 sections, gsap | React 19, Three.js, Vite 7 | Complete (marketing site) |
| 7 | Firmware/IoT | `arduino/` | ESP32 + Arduino Uno sketches (WiFi, Ethernet, USB, Air/Water), Node serial bridge, MQTT test | Arduino C++, Node serialport | Complete (firmware sketches + bridge) |
| 8 | K8s | `k8s/` | 9 manifests: deployment, configmap, secret (placeholders), ingress, hpa, networkpolicy, pdb, ai-deployment, README | Kubernetes YAML | Complete (un-deployed — no images pushed) |
| 9 | Monitoring | `monitoring/` | Prometheus config (2 scrape targets, exporters removed) | Prometheus | Placeholder (targets not deployed) |
| 10 | Benchmark | `benchmark/` | Frozen scientific benchmark (protocol v1.0.0, seed 20261019), C1-GRID/C1-STA/C2/EXPL-SERVED tracks, D1/D3/E integrity | Python, NumPy, pandas, scikit-learn | Complete (run_20261022T121409) |
| 11 | Uploads | `uploads/` | AI_RULES.md, AI_SKILLS.md, PERN proposal PDF | Markdown + PDF | Reference docs |
| 12 | Parity Fixtures | `parity-fixtures/` | ehi-aqi.json cross-runtime parity vectors | JSON | Test fixture |

Root-level: `docker-compose.yml` (8 services), `Dockerfile.backend`, `Dockerfile.frontend`, `mosquitto.conf`, `.env.example`, `launch.bat`, `get-tunnel-url.ps1`, `zap-baseline.conf`, 3 JPEG photos, git history (HEAD `99c4f7f`, dirty tree).

---

## 3. Techniques by Sector

### 3.1 Backend (`pern-backend`)

- **Architecture**: routes → services → models, protocol adapters (MQTT/HTTP/WS/CoAP/LoRaWAN), versioned API surfaces (`/api`, `/api/v3`, `/public/v1`), single MQTT subscription shared with automation engine.
- **Ingest pipeline** (`server.js:234`): sanitize → provenance resolve → timestamp gate → DB save → cache invalidate → MQTT republish → WS broadcast → automation/alert/anomaly fan-out.
- **Provenance contract** (`lib/provenance.js`): measured / external_observation / simulated / derived / forecast / unknown; explicit declaration wins; simulator IDs (ESP32-Cairo-001, NodeMCU-Delta-02) stamped simulated.
- **Unit layer** (`lib/units.js`): canonical units registry (PM µg/m³, gases ppb, nh3 ppm, temp °C, wind m/s, etc.), `toCanonical()` with declared/assumed/unknown unit_source, ppb↔µg/m³ via molar mass 24.45 L/mol at 25°C.
- **Timestamp gate** (`lib/timestamps.js`): accepts only [2020-01-01, now+5min] epoch ms; firmware `millis()` replaced with server time + `timestamp_corrected` flag.
- **Validation** (`lib/sensor-validation.js`): rejects null/boolean/NaN/Infinity/empty strings; numeric-string conversion; key hygiene (≤32 keys, ≤40 chars, `[A-Za-z][A-Za-z0-9_]*`); physical-plausibility bounds per parameter.
- **Idempotency** (`models/sensor.js`): `INSERT … SELECT … WHERE NOT EXISTS` on (device_id, timestamp, sensors::jsonb).
- **Trust engine** (`services/trust-engine.js`): hierarchy by source_type (physical 0.95 → sensor_community 0.50), freshness from timestamp with per-source decay, calibration 1.0 only on explicit 'verified', spatial consistency null when no neighbors, AI-blend via `computeConfidenceWithAI()` with heuristic fallback.
- **AI integration** (`services/ai-service.js`): OpenRouter (nvidia/nemotron-3-super-120b-a12b:free), tool calling, context management, structured output, exponential backoff retry.
- **References DB** (`services/ai-references.js`): 77 real citations (WHO, EPA, NAAQS, ASHRAE, ISO, NIOSH, OSHA, FAO-56, research papers).
- **Global ingestion** (`services/global-ingestion.js`): 7 adapters (WAQI, OpenAQ, Sensor.Community, NASA FIRMS, Sentinel-5P/CAMS, NASA POWER, Open-Meteo), cron scheduling, source registry, trust scoring, MQTT republishing.
- **Wind/plume** (`services/wind-engine.js`): Open-Meteo forecast (wind_speed_unit=ms), forward trajectory model, plume events, honest unavailability (no simulation fallback).
- **Satellite** (`services/satellite-engine.js`): Open-Meteo Air Quality API (CAMS reanalysis), virtual sensors, `_simulateData()` fallback.
- **Compliance** (`services/compliance-engine.js`): 20 country frameworks (EG, US, GB, DE, IN, CN, AU, JP, CA, BR, ZA, MX, RU, SA, AE, SG, KR, NG, AR, ID), bbox reverse-geocoding, PDFKit reports.
- **Analysis engine** (`services/analysis-engine.js`): `SENSOR_THRESHOLDS` with basis/ref citations, EHI composite (weights 30/25/20/15/10, clamped 18–96), z-score anomaly detection with curated citations.
- **Auth**: self-hosted JWT (jsonwebtoken) + Logto OIDC (jose JWKS) fallback, bcrypt-12, speakeasy TOTP, demo mode (explicit opt-in, loopback-only, never production), RBAC (admin/supervisor/researcher/operator/viewer), org claim in JWT.
- **Security**: helmet CSP/HSTS, enhancedSecurityHeaders, CORS allowlist, rate limiting (per-route + baseline 600/min), CSRF double-submit, query param validation, 1MB JSON cap, parameterized SQL, `timingSafeEqual` for API keys, CSV formula neutralization.
- **Error handling**: canonical `{success:false,error:{code,message,details?},path,timestamp}` envelope, 503-on-failure discipline for external adapters.

### 3.2 Frontend (`pern-frontend`)

- **Architecture**: React Router lazy-loaded pages, 4 org-truth sources, contexts (auth, data-provider, device, organization), i18n EN/AR (302 keys each, RTL/LTR).
- **Techniques**: Vite proxy to `/api`, MQTT WebSocket client (`mqtt-client.ts`), API client with retry + auth, virtual-sensors.ts (10 soft sensor algorithms), `units.ts` mirror, `scientific-ehi.ts`, `epa-standards.ts` (EPA 2024 PM2.5 breakpoints, 40 CFR Part 58 App G).
- **Charts**: Recharts, Leaflet maps, marker clusters.
- **Export**: CSV (file-saver), jsPDF reports, xlsx.
- **Components**: ProvenanceBadge, PernForecastCard, RequireAuth, ErrorBoundary, Toast, GlobalSensorMap, ModelExplainability.

### 3.3 Mobile (`pern-mobile`)

- 5 screens (App.tsx, components/, screens/, lib/), `@tanstack/react-query`, expo-secure-store, **no npm scripts** (unwired, no build/test commands).

### 3.4 Edge (`pern-edge`)

- MQTT `sensor/#` subscription, SQLite WAL buffer (better-sqlite3), HTTP flush to `POST /api/v3/ingest` in batches of 50, health server on port 9090, graceful shutdown with final flush, `X-Api-Key` optional device auth.

### 3.5 AI (`pern-ai`)

- FastAPI + uvicorn, LightGBM quantile regression (0.05/0.5/0.95) + CQR calibration, `ForecastEngine` with lead hierarchy (h=1 NWP+MOS blend, h≤7 quantile ensemble, h=30 anomaly normals), conditional conformal bins, MOS bias correction, drift detection (PSI + CUSUM), promotion gate (`check_benchmark.py`), artifacts committed (`artifact.joblib`, `forecast_artifact.joblib`, `air_artifact.joblib`).

### 3.6 Landing (`pern-landing`)

- Three.js planet backdrop, framer-motion/gsap animations, simulated counters ("LIVE TELEMETRY UPDATED 4S AGO", "04 NODES ONLINE"), 18 sections, team photos + contacts.

### 3.7 Firmware (`arduino`)

- ESP32_AirWaterQuality: NTP timestamps, `meta.units` + `calibrated:false`, MQ135 ppm = estimates, dust raw ADC.
- ESP32_WiFi: `pm25 = raw/4095*500` → `mq` index 0-100, TDS ×0.5 EC→TDS, `meta.units` in MQTT + HTTP.
- ArduinoUno_USB/Ethernet/ESP8266: removed `millis()` timestamps, MQ-135→`mq135` index, CO2 analog labeled ESTIMATED, humidity map 20-90→0-100.
- bridge.js: SerialPort↔MQTT bidirectional bridge, auto-detect Arduino ports.
- mqtt-test.js: publishes random test readings to `pern/sensors/Test-Device-001/data`.

### 3.8 K8s (`k8s/`)

- Deployments (frontend 3 replicas, backend, pern-ai 1 replica), ConfigMap (non-secret config), Secret template (all `REPLACE_ME` placeholders), Ingress (nginx, cert-manager letsencrypt-prod, `pern.example.com`), HPA (cpu 70%, 2-10 replicas), NetworkPolicy (default-deny ingress), PDB (minAvailable 1), ai-deployment with probes, non-root, seccomp RuntimeDefault.

### 3.9 Benchmark (`benchmark/`)

- Protocol v1.0.0 frozen (seed 20261019), C1-GRID (NASA POWER T2M, 16 grid sites, 17 months), C1-STA (GHCN stations, exploratory), C2 (archived NWP ECMWF comparison), EXPL-SERVED (dirty label), D1/D3/E integrity tracks, MAE primary metric, block-bootstrap CIs (B=2000).

---

## 4. References (all cited standards)

### 4.1 Air Quality
- WHO Global Air Quality Guidelines 2021 (WHO, Geneva)
- US EPA NAAQS — PM2.5, PM10, O₃, SO₂, NO₂, CO (2024)
- EPA-454/B-24-002 AQI Technical Assistance Document (40 CFR Part 58 App G)
- WHO Indoor Air Quality Guidelines 2010 (CO, NO₂, VOC, formaldehyde)
- ASHRAE 62.1-2022 Ventilation for Acceptable Indoor Air Quality
- EN 16798-1:2019 Indoor environmental input parameters
- Egypt Law 4/1994 (EEAA) ambient air quality limits
- OSHA 29 CFR 1910.1000 CO 50 ppm TWA
- NIOSH Pocket Guide CO 35 ppm TWA / 200 ppm ceiling; NH3 25 ppm TWA / 35 ppm STEL
- WHO Air Quality Guidelines for Europe — Ammonia 200 µg/m³
- Research: Dockery 1993 (NEJM), Pope 2002 (JAMA), Burnett 2018 (Lancet Planetary Health), Cohen 2017 (Lancet GBD), Allen 2016 (EHP CO₂ cognition), Satish 2012 (EHP CO₂ decision-making), Kumar 2015, Sousan 2016, Castell 2017 (low-cost sensors)

### 4.2 Water Quality
- WHO Guidelines for Drinking-water Quality (4th ed. + addendum, 2022)
- EPA CWA §304(a) Dissolved Oxygen ≥5–6 mg/L
- NSF WQI (Brown et al. 1970, Water & Sewage Works)
- EPA Surface Water Treatment Rule 40 CFR 141.71 turbidity ≤0.5–1 NTU
- APHA/AWWA/WEF Standard Methods 24th ed.
- Stumm & Morgan 1996 Aquatic Chemistry
- Emerson 1975 aqueous ammonia equilibrium
- Egypt Decree 458/2007 drinking water; EOS 1048/2018

### 4.3 Thermal Comfort
- ASHRAE 55-2023 Thermal Environmental Conditions
- ISO 7730:2005 PMV/PPD; ISO 11079:2007 cold (IREQ); ISO 7243:2017 heat (WBGT)
- NIOSH 2016-106 heat exposure
- Steadman 1979 sultriness index; Rothfusz 1990 NOAA heat index equation

### 4.4 Soil / Agriculture
- FAO Irrigation & Drainage Paper 56 crop evapotranspiration
- USDA NRCS Soil Survey Manual Handbook 18
- FAO 2023 soil pH/EC/moisture SOP

### 4.5 Forecasting & Statistics
- Hyndman & Athanasopoulos 2021 Forecasting: Principles and Practice (FPP3)
- Box & Jenkins 2015 Time Series Analysis
- Gardner 2006 exponential smoothing; Makridakis 2022 M5 competition
- Willmott 2005 MAE vs RMSE; Moriasi 2007 model evaluation guidelines
- Shewhart 1931 SPC; Montgomery 2009 statistical quality control; Tukey 1977 EDA
- Iglewicz 1993 outlier detection; Hampel 1974 robust estimation; Pearson 1895 regression
- Venkat 2003 fault detection; ISO 5725-1:1994 accuracy/precision; WHO UV Index guide

### 4.6 Country Compliance Frameworks (20)
Egypt (EEAA Law 4/1994), USA (EPA NAAQS), UK (DEFRA Environment Act 2021), Germany (UBA EU 2008/50/EC), India (CPCB NAAQS), China (MEE GB 3095-2012), Australia (NEPC NEPM AAQ), Japan (MOE), Canada (CCME AAQS), Brazil (CONAMA 491/2018), South Africa (NEM:AQA GN 1210/2009), Mexico (NOM-025-SSA1-2021), Russia (GN 2.1.6.3492-17), Saudi Arabia (PME), UAE (Cabinet Resolution 39/2019), Singapore (NEA Targets 2025), South Korea (MOE IAQI), Nigeria (NESREA 2021), Argentina (Law 20284), Indonesia (PP 41/1999 + ISPU)

---

## 5. Placeholders (REPLACE_ME / empty / TBD)

### K8s Secret (`k8s/secret.yaml:29-36`)
- `DATABASE_URL`: `REPLACE_ME` password
- `JWT_SECRET`: `REPLACE_ME_generate_32_random_bytes_hex`
- `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`: empty strings
- `OPENROUTER_API_KEY`: empty string
- Comment: "DO NOT commit real secret values. Create the real Secret out-of-band."

### Backend `.env.example` (`pern-backend/.env.example`)
- `OPENROUTER_API_KEY=` (empty — AI features disabled if blank)
- `JWT_SECRET=` (empty — generate instruction provided)
- `SMTP_PASS=<YOUR_API_TOKEN>` (placeholder)
- `TWILIO_ACCOUNT_SID=`, `TWILIO_AUTH_TOKEN=`, `TWILIO_FROM_NUMBER=` (empty)
- `WEBHOOK_URL=`, `SLACK_WEBHOOK_URL=` (empty)
- `LOGTO_ENDPOINT=https://your-tenant.logto.app`, `LOGTO_APP_ID=your-logto-app-id` (placeholders)

### Frontend `.env.example` (`pern-frontend/.env.example`)
- `VITE_LOGTO_ENDPOINT=https://your-tenant.logto.app`, `VITE_LOGTO_APP_ID=your-logto-app-id` (placeholders)
- `VITE_MQTT_BROKER_WS=wss://broker.emqx.io:8084/mqtt` (commented "Leave unset to use default")

### Firmware placeholders (`arduino/`)
- ESP32 sketches: Wi-Fi credentials replaced with placeholders (rotation = human action)
- bridge.js: serial port auto-detect, device ID optional arg

### Docker/K8s placeholders
- `docker-compose.yml`: no `.env_file`, no env vars for backend JWT/DB/OpenRouter (relies on host `.env`)
- `k8s/deployment.yaml`: image `ghcr.io/yaseztaha-cyber/pern-frontend:latest` / `pern-backend:latest` (not pushed)
- `k8s/ai-deployment.yaml`: image `ghcr.io/yaseztaha-cyber/pern-ai:latest` (not pushed), model artifact must be baked into image
- `k8s/ingress.yaml`: host `pern.example.com`, TLS secret `pern-tls` (cert-manager cluster-issuer `letsencrypt-prod` — may not exist)
- `k8s/networkpolicy.yaml`: assumes Postgres/MQTT run inside cluster (`app: postgres`, `app: mqtt`); `ipBlock` needed for external
- `k8s/configmap.yaml`: `ALLOWED_ORIGINS: "https://pern.example.com"` (adjust to real hostname)

### Code placeholders
- `pern-backend/services/satellite-engine.js:29`: `this.lastSource = 'sentinel_5p_simulated'` (simulated default)
- `pern-backend/services/wind-engine.js`: honest unavailability — no simulation (by design, not a placeholder)
- `pern-backend/routes/support.js:8`: in-memory array (non-persistent, noted in audit)
- `pern-landing`: simulated telemetry counters presented as product fact (94% accuracy claim)
- `benchmark/config.yaml`: `customer-archive-api` → needs `previous-runs-api` (R-F5 remediation item)
- `uploads/PERN full pruposal (1).pdf`: unreviewed (F-23 follow-up)
- `REMEDIATION_REPORT.md:97-98`: release artifact/commit decisions rest with user (no commits made)
- `PERN-v4.0-AI-Engine-Plan.md:203-207`: open decisions (data volume budget, GPU, monorepo vs separate, confidence surface)
- `PERN-v4.0-AI-Engine-Accuracy-Plan.md:347-356`: open decisions (NWP vendor, rolling-normal window, /v1/forecast consumption, air rollout)

---

## 6. Key Artifacts (committed documentation)

| File | Purpose |
|------|---------|
| `README.md` | Platform overview, architecture, quick start, features, security, API endpoints |
| `PERN-v3.0-Global-Architecture-Plan.md` | v3.0 global data fabric plan (6 phases, ~170h estimate) |
| `PERN-v4.0-AI-Engine-Plan.md` | v4.0 AI trust & prediction engine plan (4 phases) |
| `PERN-v4.0-AI-Engine-Accuracy-Plan.md` | Long-horizon accuracy plan (24h/7d/30d targets, NWP+MOS) |
| `PERN-v4.0-AI-Engine-Evaluation.md` | Evaluation report (backtest, real-data, competitor benchmark, phases 0-4) |
| `AUDIT_REPORT.md` | Forensic audit (F-01–F-23 findings, P0-P3 severity) |
| `REMEDIATION_REPORT.md` | Remediation execution (all P0/P1 fixed, release-candidate for pilot) |
| `REMEDIATION_PROGRESS.md` | Phase-by-phase execution tracker (A–H complete) |
| `DATA_PROVENANCE_AND_UNITS.md` | Provenance/unit/trust/EHI/threshold/timestamp/validation/idempotency contracts |
| `PREDICTION_METHODS.md` | Calibrated forecast vs heuristic outlook honesty |
| `REGRESSION_TEST_MATRIX.md` | Test inventory, coverage gaps, runner guidance |
| `CHANGELOG.md` | v3.1.0 changelog (reliability hardening, global data fabric) |
| `benchmark/EXECUTIVE_SUMMARY.md` | Benchmark verdict (1d SUPPORTED, 7d/30d no demonstrated advantage) |
| `benchmark/BENCHMARK.md` | Benchmark methodology, tracks, integrity |
| `benchmark/PROTOCOL.md` | Frozen protocol v1.0.0 (seed 20261019) |

---

## 7. Overall Readiness Summary

- **Backend**: Code-complete, 571 tests pass, tsc n/a (JS), buildable via Dockerfile. Not currently running (ports displaced by foreign apps on :3000/:3001).
- **Frontend**: Code-complete, 166 tests pass, tsc 0 errors, vite build passes (25.5s). Not currently serving.
- **AI**: 70 pytest pass, artifacts committed, Dockerfile fixed (libgomp1, non-root, COPY models). Not currently running (:8000 occupied by unidentified process).
- **Mobile**: Scaffold only, unwired, no scripts.
- **K8s**: Manifests complete but un-deployed (no images pushed, secrets are placeholders, no workloads for DB/MQTT/Redis/Logto).
- **Release verdict** (from REMEDIATION_REPORT.md): **RELEASE-CANDIDATE for a controlled pilot** — all P0 and P1 findings FIXED and live-verified on isolated runtime (:3101 / `pern_f1_verify`, `ENFORCE_AUTH=true`, `DEMO_MODE=false`). Not production-ready until F-19 coverage gaps closed, F-20 clutter addressed, release artifacts signed off.

No files were edited during this scan.

---

## Appendix A - Backend Route Inventory (31 route modules)

| # | Route file | Mount path | Purpose |
|---|-----------|-----------|---------|
| 1 | actuators.js | /api/actuators | Actuator command + status feedback |
| 2 | ai-tools.js | /api/ai-tools | Forecast proxy, AI analysis, chatbot tools |
| 3 | alert-rules.js | /api/alert-rules | Alert rule CRUD (org-scoped) |
| 4 | alerts.js | /api/alerts | Alert history, stats, rules POST |
| 5 | api-keys.js | /api/keys | Public API key management |
| 6 | auth.js | /api/auth | Login, register, 2FA, sessions, password reset, demo-status |
| 7 | automation-control.js | /api/automation | Engine status/reload |
| 8 | automation-rules.js | /api/automation | Rule CRUD + logs |
| 9 | chatbot.js | /api/chatbot | AI chatbot (SSE streaming, fallback) |
| 10 | data-retention.js | /api/data-retention | Retention policy management |
| 11 | devices.js | /api/devices | Device CRUD, search, metadata, readings, health, calibration |
| 12 | ehi.js | /api/ehi-history | EHI history + batch queries |
| 13 | export.js | /api/export | CSV export (readings, alerts) |
| 14 | firmware.js | /api/firmware | Firmware CRUD, OTA, update-check |
| 15 | global-v3.js | /api/v3 | Virtual sensors, trust, compliance, wind, plume, ingest |
| 16 | notifications.js | /api/notifications | Channel status, log, preferences CRUD |
| 17 | openaq.js | /api/openaq | OpenAQ proxy (upstream failure to 503) |
| 18 | organizations.js | /api/organizations | Org CRUD, members, branding |
| 19 | persistence.js | /api/persistence | Save automation rules, sensor readings |
| 20 | protocols.js | /api/protocols | Protocol adapter status |
| 21 | public.js | /public/v1 | Public API gateway (key-gated) |
| 22 | readings.js | /api/readings | Recent sensor readings |
| 23 | reports.js | /api/reports | Report generation (6-type catalog) |
| 24 | seed.js | /api/seed | Seed demo data (isolated demo_readings table) |
| 25 | sensors.js | /api/sensors | Sensor readings ingest, recent reads |
| 26 | shared-dashboards.js | /api/shared-dashboards | Shared dashboard CRUD |
| 27 | support.js | /api/support | Support tickets (in-memory array) |
| 28 | system.js | / (root) | Health, metrics, live status, audit logs, security status, benchmark |
| 29 | thresholds.js | /api/thresholds | Threshold management |
| 30 | users.js | /api/users | User list (admin), self/other read, safe DTOs |
| 31 | webhooks.js | /api/webhooks | Webhook CRUD + dispatch |

## Appendix B - Backend Services Inventory (32 services)

| # | Service file | Purpose |
|---|-------------|---------|
| 1 | ai-analysis.js | Deterministic analysis engine (thresholds, EHI, trends, maintenance, anomalies) |
| 2 | ai-benchmark-client.js | pern-ai benchmark tables client (15-min TTL cache, fail-open) |
| 3 | ai-briefing.js | AI briefing generation |
| 4 | ai-cache.js | AI response cache |
| 5 | ai-confidence-client.js | pern-ai /v1/confidence client (4s timeout, 60s cache, fail-open) |
| 6 | ai-copilot.js | AI copilot service |
| 7 | ai-forecast-client.js | pern-ai /v1/forecast client |
| 8 | ai-references.js | 77 real citations (WHO, EPA, NAAQS, ASHRAE, ISO, NIOSH, OSHA, FAO-56, research) |
| 9 | ai-router.js | AI router (OpenRouter tool calling) |
| 10 | ai-service.js | OpenRouter LLM integration (nvidia/nemotron-3-super-120b-a12b:free) |
| 11 | alert-engine.js | Alert rule evaluation + escalation checker |
| 12 | analysis-engine.js | SENSOR_THRESHOLDS (basis/ref), EHI composite, assessSensorStatus |
| 13 | anomaly-detector.js | Z-score anomaly detection with curated citations |
| 14 | automation-engine.js | Server-side rule evaluation (PostgreSQL persistence) |
| 15 | compliance-engine.js | 20 country frameworks, bbox geocoding, PDFKit reports |
| 16 | conversation-memory.js | Chatbot conversation history (Postgres + in-memory) |
| 17 | data-normalizer.js | Unified normalization layer (canonical units, value/unit/quality metas) |
| 18 | data-retention.js | Retention cleanup (hourly, whitelisted tables) |
| 19 | device-config.js | Device configuration service |
| 20 | feature-etl.js | Feature vector ETL (NASA POWER, Open-Meteo, feature store) |
| 21 | global-ingestion.js | 7 adapters, cron scheduling, source registry, trust, MQTT republish |
| 22 | llm-client.js | Hardened LLM client (timeouts, JSON-mode recovery, cache) |
| 23 | mqtt-ota.js | MQTT OTA firmware delivery |
| 24 | notification-dispatcher.js | Channel health tracking, delivery guarantees, dispatch logging |
| 25 | public-api.js | Public API gateway (SHA-256 keys, quota tiers, provenance) |
| 26 | root-cause.js | AI root cause analysis |
| 27 | rule-generator.js | Natural language to automation rule conversion |
| 28 | satellite-engine.js | Sentinel-5P/CAMS satellite data, virtual sensors |
| 29 | sources/ | 8 source adapters: cams, nasa-firms, open-meteo, openaq, power, sensor-community, sentinel5p, waqi |
| 30 | trust-engine.js | Trust and calibration (spatial cross-validation, AI-blend) |
| 31 | webhook-dispatcher.js | Webhook delivery (HMAC, SSRF mitigation) |
| 32 | wind-engine.js | Open-Meteo wind forecast, plume trajectory, honest unavailability |

## Appendix C - Backend Middleware Inventory (17)

| # | Middleware file | Purpose |
|---|----------------|---------|
| 1 | api-auth-gate.js | Auth gate for /api (health probes public) |
| 2 | api-cache.js | Cache for read-heavy endpoints (MISS to HIT, Redis, invalidation) |
| 3 | audit-logger.js | Request audit trail (state-changing /api requests) |
| 4 | auth-rate-limiter.js | Auth-specific rate limits (login 5/min, register 3/hr, etc.) |
| 5 | brute-force.js | Brute-force protection (ban after failed attempts) |
| 6 | csrf.js | CSRF double-submit cookie (ENFORCE_CSRF=true) |
| 7 | device-auth.js | Device API key verification (ENFORCE_DEVICE_AUTH=true) |
| 8 | error-handler.js | Global error handler + sendError canonical envelope |
| 9 | not-found.js | Uniform 404 JSON handler |
| 10 | query-validator.js | Query string injection/prototype pollution guard |
| 11 | rate-limiter.js | Sliding-window rate limiter (per-route + baseline) |
| 12 | rbac.js | Role-based access control (requireRole, requireOwnership, requireOrgMembership) |
| 13 | request-logger.js | Request logging (method, URL, status, duration, IP, user-agent) |
| 14 | sanitize.js | XSS pattern stripping on body + query params |
| 15 | security-headers.js | Enhanced security headers (X-Frame-Options, Permissions-Policy, nosniff, CORP/COOP) |
| 16 | tenant.js | Tenant resolution (JWT org claim to X-Organization-Id) |
| 17 | validate.js | Zod validation middleware |

## Appendix D - Backend Models Inventory (11)

| # | Model file | Purpose |
|---|-----------|---------|
| 1 | ai.js | AI conversation persistence |
| 2 | alert.js | Alert CRUD |
| 3 | compliance.js | Compliance framework persistence |
| 4 | connection.js | DB connection pool + schema init (idempotent ALTERs, RENAME-archival on drift) |
| 5 | data.js | Sensor readings, device readings, external readings, wind trajectories, plume events |
| 6 | device.js | Device CRUD, upsert, health, metadata |
| 7 | index.js | Barrel re-export (backward compat) |
| 8 | organization.js | Org CRUD, members, branding |
| 9 | retention.js | Data retention cleanup |
| 10 | sensor.js | Sensor readings (idempotent save) |
| 11 | user.js | User CRUD, safe DTO serializer (toSafeUser/toSafeUserList) |

## Appendix E - Backend Lib Inventory (7)

| # | Lib file | Purpose |
|---|---------|---------|
| 1 | ehi-category.js | EHI category bands (Excellent 80+, Good 60+, Moderate 40+, Poor 20+, Critical <20) |
| 2 | provenance.js | Provenance contract (resolveIngestProvenance, normalizeSource, normalizeProvenance) |
| 3 | redis.js | Redis client (ioredis) |
| 4 | sensor-validation.js | sanitizeSensors (reject/coerce/bounds) |
| 5 | timestamps.js | sanitizeTimestamp (epoch gate, correction flag) |
| 6 | tracing.js | OpenTelemetry tracing (OTEL_ENABLED) |
| 7 | units.js | Canonical units registry, toCanonical, convertValue, normalizeUnit |

## Appendix F - Backend Protocols Inventory (7)

| # | Adapter file | Purpose |
|---|-------------|---------|
| 1 | coap-adapter.js | CoAP simulated adapter (constrained/low-power devices) |
| 2 | http-adapter.js | HTTP REST device adapter (config + OTA push) |
| 3 | lorawan-adapter.js | LoRaWAN simulated adapter (long-range IoT gateways) |
| 4 | mqtt-adapter.js | MQTT device adapter |
| 5 | protocol-adapter.js | Base protocol adapter interface |
| 6 | protocol-manager.js | Protocol manager (startAll, onData, stopAll) |
| 7 | websocket-adapter.js | WebSocket device adapter |

## Appendix G - Frontend Pages Inventory (44)

| # | Page file | Purpose |
|---|-----------|---------|
| 1 | AI.tsx | AI analysis page (maintenance, trends, anomaly) |
| 2 | AlertRuleBuilder.tsx | Alert rule builder UI |
| 3 | Alerts.tsx | Alerts overview/history/rules/ack/export |
| 4 | Analytics.tsx | Analytics + compliance charts |
| 5 | Automation.tsx | Automation engine management |
| 6 | Chatbot.tsx | AI chatbot (SSE streaming) |
| 7 | Compliance.tsx | Compliance reports + frameworks |
| 8 | Dashboard.tsx | Main monitoring dashboard (crash-guarded health) |
| 9 | DataSources.tsx | Data source registry + provenance badges |
| 10 | DeviceConnection.tsx | Device connection wizard (actuator/config/OTA/keys) |
| 11 | DeviceDetail.tsx | Device detail + readings + provenance |
| 12 | DeviceHealthDashboard.tsx | Device health dashboard (1323 lines) |
| 13 | DeviceHub.tsx | Device hub/lifecycle/health/calibration |
| 14 | DeviceLifecycle.tsx | Device lifecycle management |
| 15 | Devices.tsx | Devices CRUD/search/detail |
| 16 | DeviceSetupGuide.tsx | ESP32/Uno setup guide + sketch generator |
| 17 | Firmware.tsx | Firmware CRUD + OTA |
| 18 | ForgotPassword.tsx | Password reset request |
| 19 | GlobalSensorsV3.tsx | Global sensor map (virtual sensors) |
| 20 | History.tsx | EHI history + trends |
| 21 | Knowledge.tsx | Knowledge base |
| 22 | KnowledgeHub.tsx | Knowledge hub |
| 23 | Login.tsx | Login (demo-gated) |
| 24 | MapsWeatherHub.tsx | Maps + weather hub |
| 25 | NotificationsCenter.tsx | Notification center (channels/prefs/history) |
| 26 | PlumeMap.tsx | Plume tracker visualization |
| 27 | Predictions.tsx | EHI predictions + calibrated temperature forecast |
| 28 | RealSensorMap.tsx | Real sensor map |
| 29 | References.tsx | References page |
| 30 | Register.tsx | Registration |
| 31 | Reports.tsx | Reports (CSV/PDF/Excel export) |
| 32 | ResetPassword.tsx | Password reset |
| 33 | Resources.tsx | Resources page |
| 34 | RuleGenerator.tsx | AI rule generator |
| 35 | SecurityAudit.tsx | Security audit page |
| 36 | SensorCalibration.tsx | Sensor calibration UI |
| 37 | Sensors.tsx | Live sensors |
| 38 | Settings.tsx | Settings (2FA/sessions/branding/retention) |
| 39 | Showcase.tsx | Showcase page |
| 40 | Support.tsx | Support tickets |
| 41 | SystemHealth.tsx | System health dashboard |
| 42 | VerifyEmail.tsx | Email verification |
| 43 | VirtualSensors.tsx | Virtual sensors management |
| 44 | Weather.tsx | Weather page |

## Appendix H - Frontend Lib Inventory (53)

| # | File | Purpose |
|---|------|---------|
| 1 | actuator-status.ts | Actuator status helpers |
| 2 | actuator-ws.ts | Actuator WebSocket client |
| 3 | ai-analysis.ts | Frontend AI analysis (thresholds, EHI, trends) |
| 4 | ai-references.ts | Frontend citation database mirror |
| 5 | ai-service.ts | Frontend AI service client |
| 6 | ai-validation.ts | AI validation helpers |
| 7 | api-client.ts | REST client with retry + auth + single-flight refresh |
| 8 | app-context.ts | App context |
| 9 | audit-log.ts | Audit log client |
| 10 | auth-context.tsx | Authentication state (server-verified session) |
| 11 | auth.ts | Auth client (login, register, refresh, logout) |
| 12 | automation-control.ts | Automation control client |
| 13 | branding.ts | Branding client |
| 14 | confidence-scoring.ts | Confidence scoring (frontend mirror) |
| 15 | constants.ts | Constants (mq unitless) |
| 16 | dashboard-layout.ts | Dashboard layout |
| 17 | data-isolation.ts | Data isolation helpers |
| 18 | data-provider.tsx | Sensor data context (MQTT + REST) |
| 19 | device-context.tsx | Device management context |
| 20 | device-health-science.ts | Device health science |
| 21 | device-health.ts | Device health |
| 22 | device-lifecycle.ts | Device lifecycle |
| 23 | device-profiles.ts | Device profiles + sketch templates (mq index, TDS x0.5) |
| 24 | epa-standards.ts | EPA AQI breakpoints (40 CFR Part 58 App G) |
| 25 | esp32-sketch-generator.ts | ESP32 sketch generator (mq case, TDS x0.5, PIN_TDS 35, meta units) |
| 26 | export-utils.ts | CSV/Excel export utilities |
| 27 | historical-data.ts | Historical data client |
| 28 | i18n.tsx | Internationalization (en/ar, 302 keys each) |
| 29 | mqtt-client.ts | MQTT WebSocket client |
| 30 | ntfy.ts | ntfy notification client |
| 31 | openaq-history-service.ts | OpenAQ history service |
| 32 | openaq-service.ts | OpenAQ service (frontend-only, legacy) |
| 33 | organization-context.tsx | Organization context |
| 34 | organization.ts | Organization client |
| 35 | pern-forecast.ts | pern-ai forecast client |
| 36 | prediction-engine.ts | Holt heuristic prediction engine |
| 37 | prediction-validation.ts | Prediction validation |
| 38 | recommendation-engine.ts | Recommendation engine |
| 39 | roles.ts | Role definitions (admin/supervisor/researcher/operator/viewer) |
| 40 | scientific-core.ts | Scientific core helpers |
| 41 | scientific-ehi.ts | EHI composite (basis/source/coverage, pm25ToAqi delegates to epa-standards) |
| 42 | sensor-community-service.ts | Sensor.Community service (frontend-only, legacy) |
| 43 | sensor-health.ts | Sensor health |
| 44 | sensor-pipeline.ts | Sensor pipeline |
| 45 | types.ts | TypeScript types |
| 46 | units.ts | Frontend unit mirror (ppbToMicrograms, msToKmh, whoCompliance) |
| 47 | use-realtime.ts | Real-time hook |
| 48 | validation-service.ts | Validation service |
| 49 | virtual-sensor-estimators.ts | Virtual sensor estimators (10 soft sensors) |
| 50 | virtual-sensors.ts | Virtual sensors (WQI, AQI, EHI, etc.) |
| 51 | ws-client.ts | WebSocket client |
| 52 | pern-forecast.test.ts | Forecast client tests |
| 53 | device-health-science.test.ts | Device health science tests |

## Appendix I - Backend Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| DATABASE_URL | Yes | PostgreSQL connection string |
| MQTT_BROKER | Yes | MQTT broker URL |
| OPENROUTER_API_KEY | For AI | OpenRouter API key |
| ENFORCE_AUTH | For prod | Set true to require Logto login |
| LOGTO_ENDPOINT | For auth | Logto tenant URL |
| LOGTO_APP_ID | For auth | Logto application ID |
| NODE_ENV | For prod | Set production for hardened mode |
| ALLOWED_ORIGINS | For prod | Comma-separated CORS origins |
| PERN_AI_URL | For forecast | pern-ai microservice URL (default http://localhost:8000) |
| PERN_AI_TIMEOUT_MS | For forecast | pern-ai timeout (default 4000) |
| PORT | No | Server port (default 3000) |
| JWT_SECRET | Yes (prod) | JWT signing secret (32+ bytes) |
| NTFY_TOPIC | No | ntfy push topic |
| DEMO_MODE | No | Demo mode opt-in (never production) |
| SMTP_HOST/PORT/USER/PASS/FROM | For email | SMTP credentials (Mailtrap) |
| TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER | For SMS | Twilio credentials |
| WEBHOOK_URL | For webhooks | Webhook URL |
| SLACK_WEBHOOK_URL | For Slack | Slack webhook URL |
| REDIS_URL | For cache | Redis connection string |
| OTEL_ENABLED | No | OpenTelemetry tracing |
| ENABLE_INGESTION | No | Enable global ingestion scheduler |
| ENABLE_SIMULATOR | No | Enable device simulator |
| ENFORCE_DEVICE_AUTH | No | Device API key enforcement |
| ENFORCE_CSRF | No | CSRF protection |
| PERN_INGEST_LAT/LNG | No | Ingestion coordinates |

## Appendix J - Frontend Environment Variables

| Variable | Description |
|----------|-------------|
| VITE_LOGTO_ENDPOINT | Logto tenant URL |
| VITE_LOGTO_APP_ID | Logto application ID |
| VITE_API_URL | Backend API URL (default /api) |
| VITE_MQTT_BROKER_WS | Live-mode MQTT broker over WebSocket |
| VITE_PROXY_TARGET | Vite proxy target (build-time, Docker) |

## Appendix K - Audit Findings Register (F-01 to F-23)

| ID | Severity | Category | Finding | Status |
|---|----------|----------|---------|--------|
| F-01 | P0 | Security | Demo-mode default + dev-user/admin fallback (incl. WS) | FIXED |
| F-02 | P0 | Security | RBAC absent on most state-changing routes | FIXED |
| F-03 | P0 | Security | User secret columns returned by GET users | FIXED |
| F-04 | P0 | Security | Tenant isolation by client header, no membership checks | FIXED |
| F-05 | P0 | Data trust | Simulated/fabricated values indistinguishable from measurements | FIXED |
| F-06 | P0 | Secrets | Weak/default secret material in on-disk env + source fallback | FIXED |
| F-07 | P1 | Data integrity | Unit contradictions (CO ppb/ppm, ppb to ug/m3, m/s to km/h) | FIXED |
| F-08 | P1 | Data integrity | Silent simulation with full trust, no flag | FIXED |
| F-09 | P1 | Predictions | Calibrated engine unwired; heuristic mislabeled | FIXED |
| F-10 | P1 | Predictions | Health-label math uncited | FIXED |
| F-11 | P1 | Reliability | Dashboard crash on unvalidated health shape | FIXED |
| F-12 | P1 | Reliability | Rules spinner; exports no-op; empty-export toast | FIXED |
| F-13 | P1 | E2E | E2E spec false-positives (weak asserts + demo bypass) | FIXED |
| F-14 | P1 | Deployment | K8s un-deployable + AI model-less | FIXED |
| F-15 | P1 | Environment | Stack down (foreign ports, Postgres down) | FIXED |
| F-16 | P2 | Reliability | Mixed error envelopes; 200-nulls/fallbacks | FIXED |
| F-17 | P2 | Data integrity | No dedup, triple epochs, unvalidated ranges | FIXED |
| F-18 | P2 | UI/UX | Mojibake, overlap, zero-as-Good, Maps badge, guard | FIXED |
| F-19 | P2 | Tests | Cosmetic test pockets; ~30 routers/pages uncovered | PARTIAL |
| F-20 | P2 | Config | Env drift, VITE bake trap, exporter mismatch, clutter | PARTIAL |
| F-21 | P3 | Maintainability | God files; 3-runtime math duplication; naming drift | PARTIAL |
| F-22 | P3 | Perf | Dist size, WS fan-out, triple logging, fixed reconnect | PARTIAL |
| F-23 | INFO | Scope | Mobile/Arduino/uploads/$viteOut/node_modules follow-ups | OPEN |

## Appendix L - Test Coverage Summary

Backend (43 files, 571 passed): auth-demo (32), authz-matrix (44), users (9), env-validator (5), provenance (16), honest-fallbacks (16), units (19), timestamp-sanitize (12), ingest-validation (16), migration-b7 (4), trust-engine-b4 (12), thresholds-b5 (5), location-truth (5), api (75), error-envelope (7), export-honesty (4), api-cache (5), server-assembly (3), ai-forecast (7), ai-upgrade (32), ai-confidence (9), data-fabric (hermetic), log-sampling (4), k8s-manifests (9), ehi-aqi-parity (2), system-mount, security-middleware, rate-limiter isolation, router-ship-path (~21).

Frontend (17 files, 166 passed): data-provider (3), auth-provider (4), auth-client (4), auth-integration, data-integrity, units (9), ehi-aqi-parity (3), global-sensor-map (4), error-boundary (5), pages (33), pages-interaction (4).

pern-ai (70 passed): test_api, test_backtest, test_benchmark_gate, test_benchmark_history, test_benchmark_served, test_conformal_models, test_drift, test_live_nwp, test_missing_features, test_openaq_labels.

E2E (Playwright): auth.spec.ts 3 offline + 6 gated = 8 passed / 1 skipped / 0 failed.

Typecheck and Build: Frontend tsc 0 errors; vite build success (25.5s). Backend npm test 571 passed. pern-ai pytest 70 passed.

## Appendix M - pern-ai Model Artifacts

| Artifact | Size | Purpose |
|----------|------|---------|
| artifact.joblib | 1,132 B | Confidence score (persistence-residual + CQR) |
| forecast_artifact.joblib | 1,035,165 B | Multi-horizon forecast (1/7/30d, conditional conformal) |
| air_artifact.joblib | — | Air track (PM2.5, synthetic labels, pipeline template) |
| metrics.json | — | Temporal/spatial backtest metrics (RMSE 1.234, coverage 0.904) |
| air_artifact_metrics.json | — | Air track metrics (RMSE 21.44, coverage 86.6%) |
| forecast_artifact_meta.json | — | Forecast artifact metadata (h1 cov 0.920, h7 cov 0.938, h30 = pure normals) |
| benchmark.json | — | Published tolerance-accuracy tables (served vs competitors) |
| benchmark_baseline.json | — | Benchmark gate baseline |
| benchmark_history.csv | — | Cold-start sensitivity (W=7/14/30/90/365 days) |
| benchmark_strata.csv | — | Month/site-stratified tolerance tables |
| horizon_eval.json | — | Multi-horizon skill (24h/7d/30d, persistence vs climatology) |
| horizon_eval_conditional.json | — | Conditional conformal gate (coverage 88-93% band) |
| horizon_eval_history.json | — | 3y per-site run |
| horizon_eval_monthly.json | — | Per-month coverage |
| phase2_eval.json | — | NWP+MOS blend results (98.3% at 24h) |
| promotions.jsonl | — | Promotion gate decisions (append-only log) |
| benchmark.png | — | Benchmark tolerance-accuracy chart |
| benchmark_air.png | — | Air track benchmark chart |
| charts/ | — | benchmark_vs_competitors.png, benchmark_history_sensitivity.png |

## Appendix N - Benchmark Verdict (run_20261022T121409)

| Horizon | Verdict | pern MAE | vs persistence | vs climatology | vs raw NWP |
|---------|---------|----------|---------------|----------------|------------|
| 1d | SUPPORTED | 0.878 | +7.7% [+4.1,+10.9] | +48.5% [+46.5,+50.3] | -13.4% [-18.7,-8.6] |
| 7d | NO DEMONSTRATED ADVANTAGE | 1.731 | +9.4% [+5.6,+12.8] | -1.5% [-3.9,+0.9] | -55.2% [-62.2,-48.1] |
| 30d | NO DEMONSTRATED ADVANTAGE | 2.709 | +12.0% [+8.9,+14.9] | -58.8% [-62.4,-55.2] | insufficient (n=0) |

Interval honesty: h=1 coverage 0.921 vs 0.954 nominal (OK); h=7 0.878 (MISCAL); h=30 0.734 (MISCAL). Root cause: conformal table calibrated on anomaly-center residuals but served center is MOS-blend. Fix: per-engine-method conditional recalibration (R-F1).

Integrity tracks: D1 ingestion 24/24 PASS; D3 reference vectors 22/22 PASS (EPA AQI 2012 pre-May-2024 breakpoints vs 2024 AQI TAD - documented discrepancy R-F4); E live platform 9/9 PASS.

## Appendix O - Remediation Phase Summary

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
| H | Forensic re-audit + release verdict | COMPLETE |

## Appendix P - K8s Manifests Inventory (9)

| # | File | Kind | Purpose |
|---|------|------|---------|
| 1 | ai-deployment.yaml | Deployment | pern-ai microservice (1 replica, probes, non-root, seccomp) |
| 2 | configmap.yaml | ConfigMap | Non-secret config (NODE_ENV, PORT, ENFORCE_AUTH, DEMO_MODE, MQTT_BROKER, PERN_AI_URL, ALLOWED_ORIGINS, NTFY_TOPIC) |
| 3 | deployment.yaml | Deployment | Frontend (3 replicas) + backend (1 replica), rolling update, probes, resources |
| 4 | hpa.yaml | HPA | Frontend 2-10, backend 2-10, CPU 70% target |
| 5 | ingress.yaml | Ingress | nginx, cert-manager letsencrypt-prod, pern.example.com, TLS |
| 6 | networkpolicy.yaml | NetworkPolicy | Default-deny ingress, explicit allow rules, backend egress restricted |
| 7 | pdb.yaml | PDB | minAvailable 1 for frontend + backend |
| 8 | secret.yaml | Secret (template) | DATABASE_URL, JWT_SECRET, SMTP_*, OPENROUTER_API_KEY (all placeholders) |
| 9 | README.md | Docs | Deployment procedure, secrets management, operator values |

## Appendix Q - Firmware Sketches Inventory (5)

| # | Sketch | Board | Key sensors | Notes |
|---|--------|-------|-------------|-------|
| 1 | ESP32_AirWaterQuality | ESP32 | temp, hum, pm25, co2, mq, ph, tds, dO, tb, wT | NTP timestamps, meta.units + calibrated:false, MQ135 estimates, dust raw ADC |
| 2 | ESP32_WiFi | ESP32 | tmp, hum, mq, tds | pm25 to mq index 0-100, TDS x0.5 EC to TDS, meta.units in MQTT+HTTP |
| 3 | ArduinoUno_USB | Arduino Uno | tmp, hum, mq135, co2 (est) | millis() removed, meta.units + calibrated:false |
| 4 | ArduinoUno_Ethernet | Arduino Uno | tmp, hum, mq135, co2 (est) | Same as USB, Ethernet transport |
| 5 | ArduinoUno_ESP8266 | Arduino Uno + ESP8266 | tmp, hum, mq135, co2 (est) | Same as USB, ESP8266 WiFi bridge |

Supporting: bridge.js (SerialPort to MQTT bidirectional bridge, auto-detect Arduino ports), mqtt-test.js (publishes random test readings to pern/sensors/Test-Device-001/data).

## Appendix R - Docker Compose Services (8)

| # | Service | Image/Build | Ports | Notes |
|---|---------|-------------|-------|-------|
| 1 | frontend | Dockerfile.frontend | 80:80 | VITE_PROXY_TARGET build arg, depends_on backend healthy |
| 2 | backend | Dockerfile.backend | 3000, 8080, 8081 | NTFY_TOPIC, REDIS_URL env, depends_on postgres/mqtt/pern-ai |
| 3 | pern-edge | Dockerfile in ./pern-edge | — | No env wired, no healthcheck |
| 4 | pern-ai | Dockerfile in ./pern-ai | 8000:8000 | PERN_AI_VERSION=0.1.0, no model volume mount |
| 5 | postgres | postgres:15-alpine | 5432:5432 | pern/pern_secret/pern_db, healthcheck |
| 6 | mqtt-broker | eclipse-mosquitto:2 | 1883, 9001 | mosquitto.conf mounted, allow_anonymous |
| 7 | logto | svhd/logto:latest | 3001, 3002 | DB_URL to postgres, ENDPOINT localhost:3001 |
| 8 | redis | redis:7-alpine | 6379:6379 | healthcheck ping |

## Appendix S - Monitoring & Observability

- monitoring/prometheus.yml: scrapes pern-backend:3000/metrics and pern-frontend:80/metrics (frontend has no /metrics - produces scrape errors). Postgres/Redis exporter jobs removed (E4). No exporter sidecars in compose or k8s.
- Backend: pino-http request logging, audit-logger (DB rows for state-changing requests), enhancedSecurityHeaders, CSP/HSTS.
- OpenTelemetry: lib/tracing.js (OTEL_ENABLED gate), @opentelemetry/* dependencies.
- /metrics endpoint in system.js (Prometheus format).

## Appendix T - Data Model (PostgreSQL tables, 25+)

Core tables: sensor_readings (provenance+source+timestamp_corrected), device_readings, ehi_history (default derived), external_readings (default unknown), demo_readings (always simulated), devices, zones (country+compliance_framework), alerts (source_trace), users, organizations, team_members, automation_rules, automation_logs, thresholds, compliance_frameworks, global_data_sources, virtual_sensors, sensor_confidence_scores, wind_trajectories, plume_events, global_api_keys, audit_logs, sessions, notifications, notification_preferences, notification_log, device_health, firmware, webhooks, shared_dashboards, support_tickets (in-memory, not DB), feature_vectors (pern-ai feature store).

## Appendix U - Security Posture Summary

Confirmed positives: bcrypt-12, parameterized SQL, SHA-256 device/API keys with timingSafeEqual, CSV formula neutralization, uniform prod error envelope, helmet+CSP+HSTS+pinning headers, query-validator, 1MB JSON cap, auth rate limits (5/min login, 3/hr register/forgot, 5/min 2FA), generic forgot/resend responses, TOTP-required 2FA disable, no child_process/file-serve sinks, clean frontend bundle scan, zero .env files tracked in git, prod fail-closed guards (CORS/JWT/DATABASE_URL/cookies/CSP/HSTS), demo mode never in production, RBAC on all writes, tenant membership verification, safe user DTOs.

Confirmed risks (pre-remediation, now fixed): demo-mode default (F-01), RBAC gaps (F-02), user secret leakage (F-03), tenant spoofing (F-04), simulated=fabricated values (F-05), weak secrets (F-06), unit contradictions (F-07), silent simulation (F-08), unwired forecast (F-09), uncited health math (F-10), Dashboard crash (F-11), rules spinner/exports (F-12), E2E false positives (F-13), K8s un-deployable (F-14), stack down (F-15), mixed envelopes (F-16), no dedup/epochs (F-17), UI/UX mojibake (F-18).

Residual (partial/open): F-19 (test coverage gaps), F-20 (env drift, clutter), F-21 (god files), F-22 (perf), F-23 (mobile/arduino follow-ups).

## Appendix V - Remediation Test Results (final, actual counts)

| Suite | Command | Result |
|-------|---------|--------|
| Backend vitest | pern-backend: npm test -- --run | 43 files / 571 passed |
| Frontend vitest | pern-frontend: npm test -- --run | 17 files / 166 passed |
| Frontend typecheck | pern-frontend: npx tsc --noEmit | 0 errors |
| Frontend build | pern-frontend: npx vite build | Pass (25.5s) |
| pern-ai pytest | pern-ai: python -m pytest -q | 70 passed |
| E2e live (Playwright) | E2E_BACKEND=1 ... npx playwright test | 8 passed / 1 skipped / 0 failed |

Run backend and frontend sequentially (parallel runs cause load-induced flakes on this machine).

---

*End of report. No files were edited during this scan.*

---

## Appendix A - Backend Route Inventory (31 route modules)

| # | Route file | Mount path | Purpose |
|---|-----------|-----------|---------|
| 1 | actuators.js | /api/actuators | Actuator command + status feedback |
| 2 | ai-tools.js | /api/ai-tools | Forecast proxy, AI analysis, chatbot tools |
| 3 | alert-rules.js | /api/alert-rules | Alert rule CRUD (org-scoped) |
| 4 | alerts.js | /api/alerts | Alert history, stats, rules POST |
| 5 | api-keys.js | /api/keys | Public API key management |
| 6 | auth.js | /api/auth | Login, register, 2FA, sessions, password reset, demo-status |
| 7 | automation-control.js | /api/automation | Engine status/reload |
| 8 | automation-rules.js | /api/automation | Rule CRUD + logs |
| 9 | chatbot.js | /api/chatbot | AI chatbot (SSE streaming, fallback) |
| 10 | data-retention.js | /api/data-retention | Retention policy management |
| 11 | devices.js | /api/devices | Device CRUD, search, metadata, readings, health, calibration |
| 12 | ehi.js | /api/ehi-history | EHI history + batch queries |
| 13 | export.js | /api/export | CSV export (readings, alerts) |
| 14 | firmware.js | /api/firmware | Firmware CRUD, OTA, update-check |
| 15 | global-v3.js | /api/v3 | Virtual sensors, trust, compliance, wind, plume, ingest |
| 16 | notifications.js | /api/notifications | Channel status, log, preferences CRUD |
| 17 | openaq.js | /api/openaq | OpenAQ proxy (upstream failure to 503) |
| 18 | organizations.js | /api/organizations | Org CRUD, members, branding |
| 19 | persistence.js | /api/persistence | Save automation rules, sensor readings |
| 20 | protocols.js | /api/protocols | Protocol adapter status |
| 21 | public.js | /public/v1 | Public API gateway (key-gated) |
| 22 | readings.js | /api/readings | Recent sensor readings |
| 23 | reports.js | /api/reports | Report generation (6-type catalog) |
| 24 | seed.js | /api/seed | Seed demo data (isolated demo_readings table) |
| 25 | sensors.js | /api/sensors | Sensor readings ingest, recent reads |
| 26 | shared-dashboards.js | /api/shared-dashboards | Shared dashboard CRUD |
| 27 | support.js | /api/support | Support tickets (in-memory array) |
| 28 | system.js | / (root) | Health, metrics, live status, audit logs, security status, benchmark |
| 29 | thresholds.js | /api/thresholds | Threshold management |
| 30 | users.js | /api/users | User list (admin), self/other read, safe DTOs |
| 31 | webhooks.js | /api/webhooks | Webhook CRUD + dispatch |

## Appendix B - Backend Services Inventory (32 services)

| # | Service file | Purpose |
|---|-------------|---------|
| 1 | ai-analysis.js | Deterministic analysis engine (thresholds, EHI, trends, maintenance, anomalies) |
| 2 | ai-benchmark-client.js | pern-ai benchmark tables client (15-min TTL cache, fail-open) |
| 3 | ai-briefing.js | AI briefing generation |
| 4 | ai-cache.js | AI response cache |
| 5 | ai-confidence-client.js | pern-ai /v1/confidence client (4s timeout, 60s cache, fail-open) |
| 6 | ai-copilot.js | AI copilot service |
| 7 | ai-forecast-client.js | pern-ai /v1/forecast client |
| 8 | ai-references.js | 77 real citations (WHO, EPA, NAAQS, ASHRAE, ISO, NIOSH, OSHA, FAO-56, research) |
| 9 | ai-router.js | AI router (OpenRouter tool calling) |
| 10 | ai-service.js | OpenRouter LLM integration (nvidia/nemotron-3-super-120b-a12b:free) |
| 11 | alert-engine.js | Alert rule evaluation + escalation checker |
| 12 | analysis-engine.js | SENSOR_THRESHOLDS (basis/ref), EHI composite, assessSensorStatus |
| 13 | anomaly-detector.js | Z-score anomaly detection with curated citations |
| 14 | automation-engine.js | Server-side rule evaluation (PostgreSQL persistence) |
| 15 | compliance-engine.js | 20 country frameworks, bbox geocoding, PDFKit reports |
| 16 | conversation-memory.js | Chatbot conversation history (Postgres + in-memory) |
| 17 | data-normalizer.js | Unified normalization layer (canonical units, value/unit/quality metas) |
| 18 | data-retention.js | Retention cleanup (hourly, whitelisted tables) |
| 19 | device-config.js | Device configuration service |
| 20 | feature-etl.js | Feature vector ETL (NASA POWER, Open-Meteo, feature store) |
| 21 | global-ingestion.js | 7 adapters, cron scheduling, source registry, trust, MQTT republish |
| 22 | llm-client.js | Hardened LLM client (timeouts, JSON-mode recovery, cache) |
| 23 | mqtt-ota.js | MQTT OTA firmware delivery |
| 24 | notification-dispatcher.js | Channel health tracking, delivery guarantees, dispatch logging |
| 25 | public-api.js | Public API gateway (SHA-256 keys, quota tiers, provenance) |
| 26 | root-cause.js | AI root cause analysis |
| 27 | rule-generator.js | Natural language to automation rule conversion |
| 28 | satellite-engine.js | Sentinel-5P/CAMS satellite data, virtual sensors |
| 29 | sources/ | 8 source adapters: cams, nasa-firms, open-meteo, openaq, power, sensor-community, sentinel5p, waqi |
| 30 | trust-engine.js | Trust and calibration (spatial cross-validation, AI-blend) |
| 31 | webhook-dispatcher.js | Webhook delivery (HMAC, SSRF mitigation) |
| 32 | wind-engine.js | Open-Meteo wind forecast, plume trajectory, honest unavailability |

## Appendix C - Backend Middleware Inventory (17)

| # | Middleware file | Purpose |
|---|----------------|---------|
| 1 | api-auth-gate.js | Auth gate for /api (health probes public) |
| 2 | api-cache.js | Cache for read-heavy endpoints (MISS to HIT, Redis, invalidation) |
| 3 | audit-logger.js | Request audit trail (state-changing /api requests) |
| 4 | auth-rate-limiter.js | Auth-specific rate limits (login 5/min, register 3/hr, etc.) |
| 5 | brute-force.js | Brute-force protection (ban after failed attempts) |
| 6 | csrf.js | CSRF double-submit cookie (ENFORCE_CSRF=true) |
| 7 | device-auth.js | Device API key verification (ENFORCE_DEVICE_AUTH=true) |
| 8 | error-handler.js | Global error handler + sendError canonical envelope |
| 9 | not-found.js | Uniform 404 JSON handler |
| 10 | query-validator.js | Query string injection/prototype pollution guard |
| 11 | rate-limiter.js | Sliding-window rate limiter (per-route + baseline) |
| 12 | rbac.js | Role-based access control (requireRole, requireOwnership, requireOrgMembership) |
| 13 | request-logger.js | Request logging (method, URL, status, duration, IP, user-agent) |
| 14 | sanitize.js | XSS pattern stripping on body + query params |
| 15 | security-headers.js | Enhanced security headers (X-Frame-Options, Permissions-Policy, nosniff, CORP/COOP) |
| 16 | tenant.js | Tenant resolution (JWT org claim to X-Organization-Id) |
| 17 | validate.js | Zod validation middleware |

## Appendix D - Backend Models Inventory (11)

| # | Model file | Purpose |
|---|-----------|---------|
| 1 | ai.js | AI conversation persistence |
| 2 | alert.js | Alert CRUD |
| 3 | compliance.js | Compliance framework persistence |
| 4 | connection.js | DB connection pool + schema init (idempotent ALTERs, RENAME-archival on drift) |
| 5 | data.js | Sensor readings, device readings, external readings, wind trajectories, plume events |
| 6 | device.js | Device CRUD, upsert, health, metadata |
| 7 | index.js | Barrel re-export (backward compat) |
| 8 | organization.js | Org CRUD, members, branding |
| 9 | retention.js | Data retention cleanup |
| 10 | sensor.js | Sensor readings (idempotent save) |
| 11 | user.js | User CRUD, safe DTO serializer (toSafeUser/toSafeUserList) |

## Appendix E - Backend Lib Inventory (7)

| # | Lib file | Purpose |
|---|---------|---------|
| 1 | ehi-category.js | EHI category bands (Excellent 80+, Good 60+, Moderate 40+, Poor 20+, Critical <20) |
| 2 | provenance.js | Provenance contract (resolveIngestProvenance, normalizeSource, normalizeProvenance) |
| 3 | redis.js | Redis client (ioredis) |
| 4 | sensor-validation.js | sanitizeSensors (reject/coerce/bounds) |
| 5 | timestamps.js | sanitizeTimestamp (epoch gate, correction flag) |
| 6 | tracing.js | OpenTelemetry tracing (OTEL_ENABLED) |
| 7 | units.js | Canonical units registry, toCanonical, convertValue, normalizeUnit |

## Appendix F - Backend Protocols Inventory (7)

| # | Adapter file | Purpose |
|---|-------------|---------|
| 1 | coap-adapter.js | CoAP simulated adapter (constrained/low-power devices) |
| 2 | http-adapter.js | HTTP REST device adapter (config + OTA push) |
| 3 | lorawan-adapter.js | LoRaWAN simulated adapter (long-range IoT gateways) |
| 4 | mqtt-adapter.js | MQTT device adapter |
| 5 | protocol-adapter.js | Base protocol adapter interface |
| 6 | protocol-manager.js | Protocol manager (startAll, onData, stopAll) |
| 7 | websocket-adapter.js | WebSocket device adapter |

## Appendix G - Frontend Pages Inventory (44)

| # | Page file | Purpose |
|---|-----------|---------|
| 1 | AI.tsx | AI analysis page (maintenance, trends, anomaly) |
| 2 | AlertRuleBuilder.tsx | Alert rule builder UI |
| 3 | Alerts.tsx | Alerts overview/history/rules/ack/export |
| 4 | Analytics.tsx | Analytics + compliance charts |
| 5 | Automation.tsx | Automation engine management |
| 6 | Chatbot.tsx | AI chatbot (SSE streaming) |
| 7 | Compliance.tsx | Compliance reports + frameworks |
| 8 | Dashboard.tsx | Main monitoring dashboard (crash-guarded health) |
| 9 | DataSources.tsx | Data source registry + provenance badges |
| 10 | DeviceConnection.tsx | Device connection wizard (actuator/config/OTA/keys) |
| 11 | DeviceDetail.tsx | Device detail + readings + provenance |
| 12 | DeviceHealthDashboard.tsx | Device health dashboard (1323 lines) |
| 13 | DeviceHub.tsx | Device hub/lifecycle/health/calibration |
| 14 | DeviceLifecycle.tsx | Device lifecycle management |
| 15 | Devices.tsx | Devices CRUD/search/detail |
| 16 | DeviceSetupGuide.tsx | ESP32/Uno setup guide + sketch generator |
| 17 | Firmware.tsx | Firmware CRUD + OTA |
| 18 | ForgotPassword.tsx | Password reset request |
| 19 | GlobalSensorsV3.tsx | Global sensor map (virtual sensors) |
| 20 | History.tsx | EHI history + trends |
| 21 | Knowledge.tsx | Knowledge base |
| 22 | KnowledgeHub.tsx | Knowledge hub |
| 23 | Login.tsx | Login (demo-gated) |
| 24 | MapsWeatherHub.tsx | Maps + weather hub |
| 25 | NotificationsCenter.tsx | Notification center (channels/prefs/history) |
| 26 | PlumeMap.tsx | Plume tracker visualization |
| 27 | Predictions.tsx | EHI predictions + calibrated temperature forecast |
| 28 | RealSensorMap.tsx | Real sensor map |
| 29 | References.tsx | References page |
| 30 | Register.tsx | Registration |
| 31 | Reports.tsx | Reports (CSV/PDF/Excel export) |
| 32 | ResetPassword.tsx | Password reset |
| 33 | Resources.tsx | Resources page |
| 34 | RuleGenerator.tsx | AI rule generator |
| 35 | SecurityAudit.tsx | Security audit page |
| 36 | SensorCalibration.tsx | Sensor calibration UI |
| 37 | Sensors.tsx | Live sensors |
| 38 | Settings.tsx | Settings (2FA/sessions/branding/retention) |
| 39 | Showcase.tsx | Showcase page |
| 40 | Support.tsx | Support tickets |
| 41 | SystemHealth.tsx | System health dashboard |
| 42 | VerifyEmail.tsx | Email verification |
| 43 | VirtualSensors.tsx | Virtual sensors management |
| 44 | Weather.tsx | Weather page |

## Appendix H - Frontend Lib Inventory (53)

| # | File | Purpose |
|---|------|---------|
| 1 | actuator-status.ts | Actuator status helpers |
| 2 | actuator-ws.ts | Actuator WebSocket client |
| 3 | ai-analysis.ts | Frontend AI analysis (thresholds, EHI, trends) |
| 4 | ai-references.ts | Frontend citation database mirror |
| 5 | ai-service.ts | Frontend AI service client |
| 6 | ai-validation.ts | AI validation helpers |
| 7 | api-client.ts | REST client with retry + auth + single-flight refresh |
| 8 | app-context.ts | App context |
| 9 | audit-log.ts | Audit log client |
| 10 | auth-context.tsx | Authentication state (server-verified session) |
| 11 | auth.ts | Auth client (login, register, refresh, logout) |
| 12 | automation-control.ts | Automation control client |
| 13 | branding.ts | Branding client |
| 14 | confidence-scoring.ts | Confidence scoring (frontend mirror) |
| 15 | constants.ts | Constants (mq unitless) |
| 16 | dashboard-layout.ts | Dashboard layout |
| 17 | data-isolation.ts | Data isolation helpers |
| 18 | data-provider.tsx | Sensor data context (MQTT + REST) |
| 19 | device-context.tsx | Device management context |
| 20 | device-health-science.ts | Device health science |
| 21 | device-health.ts | Device health |
| 22 | device-lifecycle.ts | Device lifecycle |
| 23 | device-profiles.ts | Device profiles + sketch templates (mq index, TDS x0.5) |
| 24 | epa-standards.ts | EPA AQI breakpoints (40 CFR Part 58 App G) |
| 25 | esp32-sketch-generator.ts | ESP32 sketch generator (mq case, TDS x0.5, PIN_TDS 35, meta units) |
| 26 | export-utils.ts | CSV/Excel export utilities |
| 27 | historical-data.ts | Historical data client |
| 28 | i18n.tsx | Internationalization (en/ar, 302 keys each) |
| 29 | mqtt-client.ts | MQTT WebSocket client |
| 30 | ntfy.ts | ntfy notification client |
| 31 | openaq-history-service.ts | OpenAQ history service |
| 32 | openaq-service.ts | OpenAQ service (frontend-only, legacy) |
| 33 | organization-context.tsx | Organization context |
| 34 | organization.ts | Organization client |
| 35 | pern-forecast.ts | pern-ai forecast client |
| 36 | prediction-engine.ts | Holt heuristic prediction engine |
| 37 | prediction-validation.ts | Prediction validation |
| 38 | recommendation-engine.ts | Recommendation engine |
| 39 | roles.ts | Role definitions (admin/supervisor/researcher/operator/viewer) |
| 40 | scientific-core.ts | Scientific core helpers |
| 41 | scientific-ehi.ts | EHI composite (basis/source/coverage, pm25ToAqi delegates to epa-standards) |
| 42 | sensor-community-service.ts | Sensor.Community service (frontend-only, legacy) |
| 43 | sensor-health.ts | Sensor health |
| 44 | sensor-pipeline.ts | Sensor pipeline |
| 45 | types.ts | TypeScript types |
| 46 | units.ts | Frontend unit mirror (ppbToMicrograms, msToKmh, whoCompliance) |
| 47 | use-realtime.ts | Real-time hook |
| 48 | validation-service.ts | Validation service |
| 49 | virtual-sensor-estimators.ts | Virtual sensor estimators (10 soft sensors) |
| 50 | virtual-sensors.ts | Virtual sensors (WQI, AQI, EHI, etc.) |
| 51 | ws-client.ts | WebSocket client |
| 52 | pern-forecast.test.ts | Forecast client tests |
| 53 | device-health-science.test.ts | Device health science tests |

## Appendix I - Backend Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| DATABASE_URL | Yes | PostgreSQL connection string |
| MQTT_BROKER | Yes | MQTT broker URL |
| OPENROUTER_API_KEY | For AI | OpenRouter API key |
| ENFORCE_AUTH | For prod | Set true to require Logto login |
| LOGTO_ENDPOINT | For auth | Logto tenant URL |
| LOGTO_APP_ID | For auth | Logto application ID |
| NODE_ENV | For prod | Set production for hardened mode |
| ALLOWED_ORIGINS | For prod | Comma-separated CORS origins |
| PERN_AI_URL | For forecast | pern-ai microservice URL (default http://localhost:8000) |
| PERN_AI_TIMEOUT_MS | For forecast | pern-ai timeout (default 4000) |
| PORT | No | Server port (default 3000) |
| JWT_SECRET | Yes (prod) | JWT signing secret (32+ bytes) |
| NTFY_TOPIC | No | ntfy push topic |
| DEMO_MODE | No | Demo mode opt-in (never production) |
| SMTP_HOST/PORT/USER/PASS/FROM | For email | SMTP credentials (Mailtrap) |
| TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER | For SMS | Twilio credentials |
| WEBHOOK_URL | For webhooks | Webhook URL |
| SLACK_WEBHOOK_URL | For Slack | Slack webhook URL |
| REDIS_URL | For cache | Redis connection string |
| OTEL_ENABLED | No | OpenTelemetry tracing |
| ENABLE_INGESTION | No | Enable global ingestion scheduler |
| ENABLE_SIMULATOR | No | Enable device simulator |
| ENFORCE_DEVICE_AUTH | No | Device API key enforcement |
| ENFORCE_CSRF | No | CSRF protection |
| PERN_INGEST_LAT/LNG | No | Ingestion coordinates |

## Appendix J - Frontend Environment Variables

| Variable | Description |
|----------|-------------|
| VITE_LOGTO_ENDPOINT | Logto tenant URL |
| VITE_LOGTO_APP_ID | Logto application ID |
| VITE_API_URL | Backend API URL (default /api) |
| VITE_MQTT_BROKER_WS | Live-mode MQTT broker over WebSocket |
| VITE_PROXY_TARGET | Vite proxy target (build-time, Docker) |

## Appendix K - Audit Findings Register (F-01 to F-23)

| ID | Severity | Category | Finding | Status |
|---|----------|----------|---------|--------|
| F-01 | P0 | Security | Demo-mode default + dev-user/admin fallback (incl. WS) | FIXED |
| F-02 | P0 | Security | RBAC absent on most state-changing routes | FIXED |
| F-03 | P0 | Security | User secret columns returned by GET users | FIXED |
| F-04 | P0 | Security | Tenant isolation by client header, no membership checks | FIXED |
| F-05 | P0 | Data trust | Simulated/fabricated values indistinguishable from measurements | FIXED |
| F-06 | P0 | Secrets | Weak/default secret material in on-disk env + source fallback | FIXED |
| F-07 | P1 | Data integrity | Unit contradictions (CO ppb/ppm, ppb to ug/m3, m/s to km/h) | FIXED |
| F-08 | P1 | Data integrity | Silent simulation with full trust, no flag | FIXED |
| F-09 | P1 | Predictions | Calibrated engine unwired; heuristic mislabeled | FIXED |
| F-10 | P1 | Predictions | Health-label math uncited | FIXED |
| F-11 | P1 | Reliability | Dashboard crash on unvalidated health shape | FIXED |
| F-12 | P1 | Reliability | Rules spinner; exports no-op; empty-export toast | FIXED |
| F-13 | P1 | E2E | E2E spec false-positives (weak asserts + demo bypass) | FIXED |
| F-14 | P1 | Deployment | K8s un-deployable + AI model-less | FIXED |
| F-15 | P1 | Environment | Stack down (foreign ports, Postgres down) | FIXED |
| F-16 | P2 | Reliability | Mixed error envelopes; 200-nulls/fallbacks | FIXED |
| F-17 | P2 | Data integrity | No dedup, triple epochs, unvalidated ranges | FIXED |
| F-18 | P2 | UI/UX | Mojibake, overlap, zero-as-Good, Maps badge, guard | FIXED |
| F-19 | P2 | Tests | Cosmetic test pockets; ~30 routers/pages uncovered | PARTIAL |
| F-20 | P2 | Config | Env drift, VITE bake trap, exporter mismatch, clutter | PARTIAL |
| F-21 | P3 | Maintainability | God files; 3-runtime math duplication; naming drift | PARTIAL |
| F-22 | P3 | Perf | Dist size, WS fan-out, triple logging, fixed reconnect | PARTIAL |
| F-23 | INFO | Scope | Mobile/Arduino/uploads/$viteOut/node_modules follow-ups | OPEN |

## Appendix L - Test Coverage Summary

Backend (43 files, 571 passed): auth-demo (32), authz-matrix (44), users (9), env-validator (5), provenance (16), honest-fallbacks (16), units (19), timestamp-sanitize (12), ingest-validation (16), migration-b7 (4), trust-engine-b4 (12), thresholds-b5 (5), location-truth (5), api (75), error-envelope (7), export-honesty (4), api-cache (5), server-assembly (3), ai-forecast (7), ai-upgrade (32), ai-confidence (9), data-fabric (hermetic), log-sampling (4), k8s-manifests (9), ehi-aqi-parity (2), system-mount, security-middleware, rate-limiter isolation, router-ship-path (~21).

Frontend (17 files, 166 passed): data-provider (3), auth-provider (4), auth-client (4), auth-integration, data-integrity, units (9), ehi-aqi-parity (3), global-sensor-map (4), error-boundary (5), pages (33), pages-interaction (4).

pern-ai (70 passed): test_api, test_backtest, test_benchmark_gate, test_benchmark_history, test_benchmark_served, test_conformal_models, test_drift, test_live_nwp, test_missing_features, test_openaq_labels.

E2E (Playwright): auth.spec.ts 3 offline + 6 gated = 8 passed / 1 skipped / 0 failed.

Typecheck and Build: Frontend tsc 0 errors; vite build success (25.5s). Backend npm test 571 passed. pern-ai pytest 70 passed.

## Appendix M - pern-ai Model Artifacts

| Artifact | Size | Purpose |
|----------|------|---------|
| artifact.joblib | 1,132 B | Confidence score (persistence-residual + CQR) |
| forecast_artifact.joblib | 1,035,165 B | Multi-horizon forecast (1/7/30d, conditional conformal) |
| air_artifact.joblib | — | Air track (PM2.5, synthetic labels, pipeline template) |
| metrics.json | — | Temporal/spatial backtest metrics (RMSE 1.234, coverage 0.904) |
| air_artifact_metrics.json | — | Air track metrics (RMSE 21.44, coverage 86.6%) |
| forecast_artifact_meta.json | — | Forecast artifact metadata (h1 cov 0.920, h7 cov 0.938, h30 = pure normals) |
| benchmark.json | — | Published tolerance-accuracy tables (served vs competitors) |
| benchmark_baseline.json | — | Benchmark gate baseline |
| benchmark_history.csv | — | Cold-start sensitivity (W=7/14/30/90/365 days) |
| benchmark_strata.csv | — | Month/site-stratified tolerance tables |
| horizon_eval.json | — | Multi-horizon skill (24h/7d/30d, persistence vs climatology) |
| horizon_eval_conditional.json | — | Conditional conformal gate (coverage 88-93% band) |
| horizon_eval_history.json | — | 3y per-site run |
| horizon_eval_monthly.json | — | Per-month coverage |
| phase2_eval.json | — | NWP+MOS blend results (98.3% at 24h) |
| promotions.jsonl | — | Promotion gate decisions (append-only log) |
| benchmark.png | — | Benchmark tolerance-accuracy chart |
| benchmark_air.png | — | Air track benchmark chart |
| charts/ | — | benchmark_vs_competitors.png, benchmark_history_sensitivity.png |

## Appendix N - Benchmark Verdict (run_20261022T121409)

| Horizon | Verdict | pern MAE | vs persistence | vs climatology | vs raw NWP |
|---------|---------|----------|---------------|----------------|------------|
| 1d | SUPPORTED | 0.878 | +7.7% [+4.1,+10.9] | +48.5% [+46.5,+50.3] | -13.4% [-18.7,-8.6] |
| 7d | NO DEMONSTRATED ADVANTAGE | 1.731 | +9.4% [+5.6,+12.8] | -1.5% [-3.9,+0.9] | -55.2% [-62.2,-48.1] |
| 30d | NO DEMONSTRATED ADVANTAGE | 2.709 | +12.0% [+8.9,+14.9] | -58.8% [-62.4,-55.2] | insufficient (n=0) |

Interval honesty: h=1 coverage 0.921 vs 0.954 nominal (OK); h=7 0.878 (MISCAL); h=30 0.734 (MISCAL). Root cause: conformal table calibrated on anomaly-center residuals but served center is MOS-blend. Fix: per-engine-method conditional recalibration (R-F1).

Integrity tracks: D1 ingestion 24/24 PASS; D3 reference vectors 22/22 PASS (EPA AQI 2012 pre-May-2024 breakpoints vs 2024 AQI TAD - documented discrepancy R-F4); E live platform 9/9 PASS.

## Appendix O - Remediation Phase Summary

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
| H | Forensic re-audit + release verdict | COMPLETE |

## Appendix P - K8s Manifests Inventory (9)

| # | File | Kind | Purpose |
|---|------|------|---------|
| 1 | ai-deployment.yaml | Deployment | pern-ai microservice (1 replica, probes, non-root, seccomp) |
| 2 | configmap.yaml | ConfigMap | Non-secret config (NODE_ENV, PORT, ENFORCE_AUTH, DEMO_MODE, MQTT_BROKER, PERN_AI_URL, ALLOWED_ORIGINS, NTFY_TOPIC) |
| 3 | deployment.yaml | Deployment | Frontend (3 replicas) + backend (1 replica), rolling update, probes, resources |
| 4 | hpa.yaml | HPA | Frontend 2-10, backend 2-10, CPU 70% target |
| 5 | ingress.yaml | Ingress | nginx, cert-manager letsencrypt-prod, pern.example.com, TLS |
| 6 | networkpolicy.yaml | NetworkPolicy | Default-deny ingress, explicit allow rules, backend egress restricted |
| 7 | pdb.yaml | PDB | minAvailable 1 for frontend + backend |
| 8 | secret.yaml | Secret (template) | DATABASE_URL, JWT_SECRET, SMTP_*, OPENROUTER_API_KEY (all placeholders) |
| 9 | README.md | Docs | Deployment procedure, secrets management, operator values |

## Appendix Q - Firmware Sketches Inventory (5)

| # | Sketch | Board | Key sensors | Notes |
|---|--------|-------|-------------|-------|
| 1 | ESP32_AirWaterQuality | ESP32 | temp, hum, pm25, co2, mq, ph, tds, dO, tb, wT | NTP timestamps, meta.units + calibrated:false, MQ135 estimates, dust raw ADC |
| 2 | ESP32_WiFi | ESP32 | tmp, hum, mq, tds | pm25 to mq index 0-100, TDS x0.5 EC to TDS, meta.units in MQTT+HTTP |
| 3 | ArduinoUno_USB | Arduino Uno | tmp, hum, mq135, co2 (est) | millis() removed, meta.units + calibrated:false |
| 4 | ArduinoUno_Ethernet | Arduino Uno | tmp, hum, mq135, co2 (est) | Same as USB, Ethernet transport |
| 5 | ArduinoUno_ESP8266 | Arduino Uno + ESP8266 | tmp, hum, mq135, co2 (est) | Same as USB, ESP8266 WiFi bridge |

Supporting: bridge.js (SerialPort to MQTT bidirectional bridge, auto-detect Arduino ports), mqtt-test.js (publishes random test readings to pern/sensors/Test-Device-001/data).

## Appendix R - Docker Compose Services (8)

| # | Service | Image/Build | Ports | Notes |
|---|---------|-------------|-------|-------|
| 1 | frontend | Dockerfile.frontend | 80:80 | VITE_PROXY_TARGET build arg, depends_on backend healthy |
| 2 | backend | Dockerfile.backend | 3000, 8080, 8081 | NTFY_TOPIC, REDIS_URL env, depends_on postgres/mqtt/pern-ai |
| 3 | pern-edge | Dockerfile in ./pern-edge | — | No env wired, no healthcheck |
| 4 | pern-ai | Dockerfile in ./pern-ai | 8000:8000 | PERN_AI_VERSION=0.1.0, no model volume mount |
| 5 | postgres | postgres:15-alpine | 5432:5432 | pern/pern_secret/pern_db, healthcheck |
| 6 | mqtt-broker | eclipse-mosquitto:2 | 1883, 9001 | mosquitto.conf mounted, allow_anonymous |
| 7 | logto | svhd/logto:latest | 3001, 3002 | DB_URL to postgres, ENDPOINT localhost:3001 |
| 8 | redis | redis:7-alpine | 6379:6379 | healthcheck ping |

## Appendix S - Monitoring & Observability

- monitoring/prometheus.yml: scrapes pern-backend:3000/metrics and pern-frontend:80/metrics (frontend has no /metrics - produces scrape errors). Postgres/Redis exporter jobs removed (E4). No exporter sidecars in compose or k8s.
- Backend: pino-http request logging, audit-logger (DB rows for state-changing requests), enhancedSecurityHeaders, CSP/HSTS.
- OpenTelemetry: lib/tracing.js (OTEL_ENABLED gate), @opentelemetry/* dependencies.
- /metrics endpoint in system.js (Prometheus format).

## Appendix T - Data Model (PostgreSQL tables, 25+)

Core tables: sensor_readings (provenance+source+timestamp_corrected), device_readings, ehi_history (default derived), external_readings (default unknown), demo_readings (always simulated), devices, zones (country+compliance_framework), alerts (source_trace), users, organizations, team_members, automation_rules, automation_logs, thresholds, compliance_frameworks, global_data_sources, virtual_sensors, sensor_confidence_scores, wind_trajectories, plume_events, global_api_keys, audit_logs, sessions, notifications, notification_preferences, notification_log, device_health, firmware, webhooks, shared_dashboards, support_tickets (in-memory, not DB), feature_vectors (pern-ai feature store).

## Appendix U - Security Posture Summary

Confirmed positives: bcrypt-12, parameterized SQL, SHA-256 device/API keys with timingSafeEqual, CSV formula neutralization, uniform prod error envelope, helmet+CSP+HSTS+pinning headers, query-validator, 1MB JSON cap, auth rate limits (5/min login, 3/hr register/forgot, 5/min 2FA), generic forgot/resend responses, TOTP-required 2FA disable, no child_process/file-serve sinks, clean frontend bundle scan, zero .env files tracked in git, prod fail-closed guards (CORS/JWT/DATABASE_URL/cookies/CSP/HSTS), demo mode never in production, RBAC on all writes, tenant membership verification, safe user DTOs.

Confirmed risks (pre-remediation, now fixed): demo-mode default (F-01), RBAC gaps (F-02), user secret leakage (F-03), tenant spoofing (F-04), simulated=fabricated values (F-05), weak secrets (F-06), unit contradictions (F-07), silent simulation (F-08), unwired forecast (F-09), uncited health math (F-10), Dashboard crash (F-11), rules spinner/exports (F-12), E2E false positives (F-13), K8s un-deployable (F-14), stack down (F-15), mixed envelopes (F-16), no dedup/epochs (F-17), UI/UX mojibake (F-18).

Residual (partial/open): F-19 (test coverage gaps), F-20 (env drift, clutter), F-21 (god files), F-22 (perf), F-23 (mobile/arduino follow-ups).

## Appendix V - Remediation Test Results (final, actual counts)

| Suite | Command | Result |
|-------|---------|--------|
| Backend vitest | pern-backend: npm test -- --run | 43 files / 571 passed |
| Frontend vitest | pern-frontend: npm test -- --run | 17 files / 166 passed |
| Frontend typecheck | pern-frontend: npx tsc --noEmit | 0 errors |
| Frontend build | pern-frontend: npx vite build | Pass (25.5s) |
| pern-ai pytest | pern-ai: python -m pytest -q | 70 passed |
| E2e live (Playwright) | E2E_BACKEND=1 ... npx playwright test | 8 passed / 1 skipped / 0 failed |

Run backend and frontend sequentially (parallel runs cause load-induced flakes on this machine).

---

*End of report. No files were edited during this scan.*
