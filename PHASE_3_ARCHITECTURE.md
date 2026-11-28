# PHASE 3 ARCHITECTURE

## System Architecture

### Backend Research Engine
```
pern-backend/
├── services/
│   ├── research-engine.js    (Core research functions)
│   └── scientific-validation.js (Python client)
├── routes/
│   └── research.js           (27 API endpoints)
├── models/
│   └── connection.js         (6 research tables)
└── middleware/
    └── api-auth-gate.js      (Auth bypass for /api/research)
```

### Database Schema
- research_experiments (experiment registry)
- calibration_experiments (calibration tracking)
- data_quality_assessments (quality records)
- model_registry (model versioning)
- sensor_health_records (health tracking)
- virtual_sensor_research (virtual sensor metadata)

### API Architecture
- Base path: /api/research
- Auth: Bypassed for all /api/research/* (global gate) + simplified requireAuth (removed)
- Response format: JSON
- Error handling: 500 with error message (dev mode)

### Data Flow
1. Client → API route → research-engine function → database (if applicable)
2. Stateless functions (data quality, calibration, etc.) return results directly
3. Stateful functions (experiments, models) persist to PostgreSQL
4. Python service calls fail gracefully (return null/error, never fabricate)

### Known Architecture Issues
1. No input validation (Joi/Zod)
2. No JWT auth on research routes
3. No artifact file storage
4. No dataset content storage
5. No background job queue for expensive operations
6. No rate limiting on research endpoints
EOF
Write-Host "Created PHASE_3_ARCHITECTURE.md"