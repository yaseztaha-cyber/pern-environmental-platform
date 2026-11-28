# PERN — Failure and Recovery Results

## Tests Performed

### Backend Container Restart
- **Scenario**: Stop and restart pern-backend-test container
- **Result**: Backend starts successfully, reconnects to PostgreSQL, loads 4 automation rules, seeds 93 compliance rows
- **Recovery time**: ~15 seconds (startup + DB init + compliance seeding)
- **Data integrity**: Automation rules persisted (4 loaded from DB)

### Database Unavailability
- **Scenario**: Backend started without DATABASE_URL (production mode)
- **Result**: Backend refuses to start: "Insecure configuration detected: DEMO_MODE must not be enabled in production" (correct behavior)
- **With valid DATABASE_URL but DB down**: "Init error — refusing to start with an unavailable database" (correct fail-closed behavior)

### Redis Unavailability
- **Scenario**: Redis not started (only postgres and mqtt running)
- **Result**: Backend starts with in-memory fallback: "[Redis] Unavailable — using in-memory fallback"
- **Impact**: Cache and rate limiting use in-memory (acceptable degraded state)

### MQTT Unavailability
- **Scenario**: Not tested (MQTT broker was running)
- **Expected**: Backend should handle MQTT disconnection gracefully (reconnect with backoff)

### Missing Model Artifact
- **Scenario**: Not tested (pern-ai not started)
- **Expected**: Backend returns 503 when pern-ai unavailable (honest fallback, not null-200)

## Not Tested (Blocked)

- PostgreSQL pod restart with persistent volume (no K8s cluster)
- Redis pod restart (no K8s cluster)
- MQTT broker restart (not tested)
- Model artifact missing (pern-ai not started)
- Stale sensor data handling (no live devices)
- Provider outage simulation (no API keys)
