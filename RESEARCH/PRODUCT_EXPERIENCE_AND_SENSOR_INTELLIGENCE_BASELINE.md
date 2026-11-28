# PERN Product Experience and Sensor Intelligence Baseline

## Scope

Audit of the existing PERN repository as of the current working tree. This baseline records what is implemented, what is partial, and what is missing before the redesign and intelligence upgrade.

## Route inventory (frontend)

Primary application routes in `pern-frontend/src/App.tsx` include:

- `/` Dashboard
- `/sensors`, `/devices`, `/devices/:deviceId`
- `/alerts`, `/automation`
- `/ai`, `/predictions`
- `/reports`, `/settings`
- `/virtual-sensors`
- `/research`, `/research-workbench`
- `/knowledge-hub`, `/device-hub`
- `/maps-weather`, `/monitor-hub`
- `/history`, `/weather`, `/map`
- plus many feature/hub pages (`/device-health`, `/device-connection`, `/global` etc.)

Many routes are commented out, indicating feature sprawl and inconsistent navigation.

## Feature inventory

### Fully implemented (code + tests)

- Self-hosted JWT/bcrypt authentication and RBAC.
- Device and reading APIs with tenant isolation.
- Virtual sensor estimators (frontend, `src/lib/virtual-sensor-estimators`) with formula anchors and tests.
- Virtual sensor mathematical models (`src/lib/virtual-sensors`) with parity tests.
- PERN forecast engine proxy (`/api/ai/forecast`) backed by `pern-ai`.
- AI analysis services: anomaly explanation, trend analysis, maintenance prediction, diagnostics, health briefing, copilot.
- Research workbench and research engine.
- Data provenance and scientific validation services.

### Partially implemented

- Product navigation: many pages exist but information architecture is fragmented; numerous hub pages duplicate capabilities.
- Virtual sensors: calculated client-side from telemetry; backend registry/provenance for virtual sensors is limited.
- Prediction Center: frontend smoke tests pass; forecast is temperature-focused and proxied to `pern-ai`.
- AI analyser: physical sensor oriented; virtual sensor analysis is not a first-class backend capability.
- Mobile/responsive: mobile bottom nav exists but layouts are desktop-first.

### Visually implemented but non-functional / decorative risk

- Some controls (filters, time ranges) exist on individual pages but consistency is not guaranteed across all screens.
- Several hub pages are wrappers around existing pages; navigation value is unclear.

### Backend intelligence gaps

- No dedicated virtual-sensor analysis endpoint that validates inputs, dependencies, and provenance.
- No explicit eligibility classification endpoint for virtual sensor forecasting.
- Virtual sensor forecasts are not independently implemented as derived forecasts in backend.
- Scientific constraints are documented but not uniformly surfaced in UI.

## Major UX problems

- Excessive number of pages and hubs; unclear primary workflow.
- Inconsistent spacing/typography across legacy pages.
- Too many statistic cards and chart grids on overview screens.
- Status communication relies on color in several places.
- Desktop layouts shrunk for mobile in places.

## Intelligence capability gaps

- AI analysis does not distinguish physical vs virtual sensor provenance in a unified way.
- Virtual sensor outputs are not analysed for dependency failures or stale inputs at backend.
- Forecasting scope is physical-variable focused; virtual sensor derived forecasts are not first-class.
- Model governance exists but virtual sensor ML eligibility is not fully audited.

## Data flow map

Frontend data provider -> device readings -> client virtual sensor estimators -> UI.
Backend readings -> analysis-engine -> ai-analysis -> LLM (optional) -> cached response.
Forecast: frontend -> `/api/ai/forecast` -> `pern-ai` forecast artifact -> response.

## Conclusion

The foundation is strong. The main gaps are product coherence, virtual sensor intelligence as a first-class capability, and transparent forecast eligibility.
