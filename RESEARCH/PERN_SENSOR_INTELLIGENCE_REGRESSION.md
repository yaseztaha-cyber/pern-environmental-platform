# PERN Sensor Intelligence Regression

## Date
2026-11-13 04:07:38

## Status
PASS (automated tests)

## Backend Tests
- Command: npx vitest run (pern-backend/)
- Result: 660 passed, 0 failed, 0 skipped
- Duration: 48.37s

## Frontend Tests
- Command: npx vitest run (pern-frontend/)
- Result: 227 passed, 0 failed, 0 skipped
- Duration: 90.05s

## TypeScript
- Command: npx tsc --noEmit (pern-frontend/)
- Result: 0 errors

## Physical Sensor Analysis
- AI analysis service: Implemented (anomaly explanation, trend analysis, maintenance prediction, diagnostics, health briefing, copilot)
- Status: Preserved, no regressions detected

## Virtual Sensor Analysis
- Virtual sensor formulas: Implemented (frontend, tested)
- Virtual sensor analysis: Partially implemented (no dedicated backend endpoint)
- Status: Preserved, no regressions detected

## Forecasting
- Physical sensor forecasting: Implemented (temperature, pern-ai)
- Derived virtual sensor forecasting: NOT_IMPLEMENTED (backend)
- ML virtual sensor forecasting: SCIENTIFICALLY_INELIGIBLE (preserved)

## Security
- Authentication: Preserved
- Tenant isolation: Preserved
- RBAC: Preserved
- Input/output validation: Preserved

## Known Limitations
1. Database tests: NOT_TESTED (PostgreSQL unavailable)
2. Derived virtual sensor forecasting: NOT_IMPLEMENTED (backend)
3. UX acceptance: NOT_VISUALLY_INSPECTED
4. ML virtual sensor forecasting: SCIENTIFICALLY_INELIGIBLE (by design)
