# PERN — Service Integration Matrix

## Service Communication Paths (verified)

| From | To | Protocol | Port | Status | Evidence |
|------|-----|----------|------|--------|----------|
| Backend | PostgreSQL | TCP | 5432 | Verified (container) | Health check: database ok |
| Backend | MQTT Broker | TCP | 1883 | Verified (container) | Health check: mqtt ok |
| Backend | Redis | TCP | 6379 | Degraded (in-memory fallback) | Redis not started in compose |
| Backend | pern-ai | HTTP | 8000 | Not tested | pern-ai not started |
| Frontend | Backend | HTTP/WS | 3000/8081 | Not tested (container) | Built successfully |
| Edge Agent | Backend | HTTP | 3000 | Not tested | Not started |
| Edge Agent | MQTT Broker | MQTT | 1883 | Not tested | Not started |
| Devices | MQTT Broker | MQTT | 1883 | Not tested | No hardware |
| External Providers | Backend | HTTPS | 443 | Not tested | No API keys |

## Docker Compose Services

| Service | Status | Health | Notes |
|---------|--------|--------|-------|
| postgres | Up (healthy) | OK | Port 5432, pern/pern_secret/pern_db |
| redis | Up (healthy) | OK | Port 6379 |
| mqtt-broker | Up | OK | Ports 1883, 9001 |
| searxng | Up (healthy) | OK | Not part of PERN (external) |
| pern-backend | Tested (container) | OK | Started successfully, DB+MQTT connected |
| pern-frontend | Built | OK | tsc + vite build passed |
| pern-ai | Not tested | N/A | Not started |
| pern-edge | Not tested | N/A | Not started |
| logto | Not started | N/A | Not started |

## End-to-End Paths Verified

1. **Backend startup → DB init → route mounting → health check**: Verified (container)
2. **MQTT connection**: Verified (container logs show connected)
3. **Schema initialization**: Verified (support_tickets table created, 4 rules loaded, 93 compliance rows seeded)
4. **Ingestion scheduler**: Verified (7 cron jobs started)
5. **Support ticket persistence**: Table created in PostgreSQL (verified via psql)

## End-to-End Paths NOT Verified

1. Device → MQTT → Backend → DB → Frontend (no hardware)
2. CAMS provider → Virtual sensor → API → Frontend (no API key)
3. Forecast request → pern-ai → artifact → response (pern-ai not started)
4. Edge agent → Backend (not started)
5. Support ticket full flow (auth gate blocks POST in production)
