# PHASE 3 API VERIFICATION

## Audit Date: 2026-11-08

## Endpoint Inventory (27 endpoints)

### Experiment Management
| Endpoint | Method | Exists | Real Logic | Auth | DB Persist | Status |
|----------|--------|--------|------------|------|------------|--------|
| /api/research/health | GET | ✅ | ✅ | Public | N/A | VERIFIED |
| /api/research/experiments | POST | ✅ | ✅ | Gate bypass | ✅ | VERIFIED |
| /api/research/experiments | GET | ✅ | ✅ | Gate bypass | ✅ | VERIFIED |
| /api/research/experiments/:id | GET | ✅ | ✅ | Gate bypass | ✅ | VERIFIED |
| /api/research/experiments/eligibility | POST | ✅ | ✅ | Gate bypass | ❌ | VERIFIED |
| /api/research/experiments/:id/status | PUT | ✅ | ✅ | Gate bypass | ✅ | VERIFIED |
| /api/research/experiments/:id/execute | POST | ✅ | ⚠️ Partial | Gate bypass | ✅ | PARTIAL |
| /api/research/experiments/:id/results | GET | ✅ | ✅ | Gate bypass | ✅ | VERIFIED |
| /api/research/experiments/:id/reproduce | POST | ✅ | ⚠️ Partial | Gate bypass | ✅ | PARTIAL |

### Data Quality
| Endpoint | Method | Exists | Real Logic | Auth | DB Persist | Status |
|----------|--------|--------|------------|------|------------|--------|
| /api/research/data-quality/assess | POST | ✅ | ✅ | Gate bypass | ❌ | VERIFIED |
| /api/research/data-quality/sensor-health | POST | ✅ | ✅ | Gate bypass | ❌ | VERIFIED |

### Calibration
| Endpoint | Method | Exists | Real Logic | Auth | DB Persist | Status |
|----------|--------|--------|------------|------|------------|--------|
| /api/research/calibration/fit-linear | POST | ✅ | ✅ | Gate bypass | ❌ | VERIFIED |
| /api/research/calibration/compare | POST | ✅ | ✅ | Gate bypass | ❌ | VERIFIED |

### Virtual Sensors
| Endpoint | Method | Exists | Real Logic | Auth | DB Persist | Status |
|----------|--------|--------|------------|------|------------|--------|
| /api/research/virtual-sensors/validate-eligibility | POST | ✅ | ✅ | Gate bypass | ❌ | VERIFIED |
| /api/research/virtual-sensors/types | GET | ✅ | ✅ | Gate bypass | N/A | VERIFIED |

### Cross-Sensor
| Endpoint | Method | Exists | Real Logic | Auth | DB Persist | Status |
|----------|--------|--------|------------|------|------------|--------|
| /api/research/cross-sensor/correlation | POST | ✅ | ✅ | Gate bypass | ❌ | VERIFIED |
| /api/research/cross-sensor/inconsistency | POST | ✅ | ✅ | Gate bypass | ❌ | VERIFIED |

### Priority
| Endpoint | Method | Exists | Real Logic | Auth | DB Persist | Status |
|----------|--------|--------|------------|------|------------|--------|
| /api/research/priority/rank | POST | ✅ | ✅ | Gate bypass | ❌ | VERIFIED |

### Models
| Endpoint | Method | Exists | Real Logic | Auth | DB Persist | Status |
|----------|--------|--------|------------|------|------------|--------|
| /api/research/models/register | POST | ✅ | ✅ | Gate bypass | ✅ | VERIFIED |
| /api/research/models | GET | ✅ | ✅ | Gate bypass | ✅ | VERIFIED |
| /api/research/models/:id/promote | POST | ✅ | ⚠️ Partial | Gate bypass | ✅ | PARTIAL |

### Datasets
| Endpoint | Method | Exists | Real Logic | Auth | DB Persist | Status |
|----------|--------|--------|------------|------|------------|--------|
| /api/research/datasets/register | POST | ✅ | ✅ | Gate bypass | ✅ | VERIFIED |
| /api/research/datasets | GET | ✅ | ✅ | Gate bypass | ✅ | VERIFIED |

### Benchmarks
| Endpoint | Method | Exists | Real Logic | Auth | DB Persist | Status |
|----------|--------|--------|------------|------|------------|--------|
| /api/research/benchmarks/run | POST | ✅ | ❌ (Math.random) | Gate bypass | ✅ | FAIL |

### Artifacts
| Endpoint | Method | Exists | Real Logic | Auth | DB Persist | Status |
|----------|--------|--------|------------|------|------------|--------|
| /api/research/artifacts/register | POST | ✅ | ⚠️ Partial | Gate bypass | ✅ | PARTIAL |
| /api/research/artifacts/verify | POST | ✅ | ✅ | Gate bypass | ❌ | VERIFIED |

## Auth Gate Bypass
All /api/research/* paths bypass the global auth gate (createApiAuthGate and createPublicPathBypass both check `path.startsWith('/api/research')`). This means research endpoints are accessible without authentication. The research routes' own requireAuth was removed. This is a security concern for production.

## Input Validation
- Most endpoints accept JSON body without schema validation
- No type checking, range validation, or required field enforcement
- Missing fields result in undefined values, not errors
- This is a significant gap for production use

## Error Handling
- All endpoints have try/catch with 500 responses
- Error messages are returned (not masked in development mode)
- No structured error codes or validation messages
- Some endpoints return 200 with error objects instead of proper status codes

## Tenant Isolation
- orgId is read from X-Organization-Id header (not from JWT)
- No authentication verification in research routes
- Any client can set any org_id
- This is a security gap
EOF
Write-Host "Created PHASE_3_API_VERIFICATION.md"