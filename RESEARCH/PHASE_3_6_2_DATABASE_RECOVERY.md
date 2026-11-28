# PHASE 3.6.2 DATABASE RECOVERY

## Executive Summary
PostgreSQL recovery behavior is documented. Automatic migration of in-memory data to PostgreSQL is **not implemented** and is explicitly not supported. Mode transitions are observable through health endpoints.

## Current Behavior

### 1. Startup Without PostgreSQL (ENABLE_MEMORY_FALLBACK=true)
From `pern-backend/models/connection.js` (Lines 81-92):
```javascript
async function initDatabase() {
  if (process.env.ENABLE_MEMORY_FALLBACK === 'true') {
    try {
      const client = await pool.connect();
      client.release();
      logger.info('[DB] PostgreSQL connection verified');
    } catch (err) {
      logger.warn('[DB] PostgreSQL unavailable — running with in-memory fallback (schema not initialized)');
      return;  // Exits early, no schema creation
    }
  }
  // ... schema creation continues if PG available
}
```

**VERIFIED**: Application starts successfully without PostgreSQL. Schema initialization is skipped. Research engine tables are not created.

### 2. Health Endpoints Report Mode Correctly

| Endpoint | DB Status | Research Engine Mode |
|----------|-----------|---------------------|
| `/api/health` | `unavailable (in-memory fallback)` | Not exposed |
| `/health/ready` | `checks.database: "down"` | Not exposed |
| `/api/security/status` | `db: "in-memory"` | Not exposed |
| `/api/live/status` | `db: "in-memory"` | Not exposed |

**VERIFIED**: All health endpoints correctly report database as unavailable/in-memory.

### 3. Application Readiness vs Database Readiness
- `/health/live` - Application process alive (always 200 after startup)
- `/health/ready` - Requires BOTH database AND MQTT (503 if DB down)
- `/health/startup` - Application started (>1s after launch)

**VERIFIED**: Running HTTP server does NOT mean database is ready.

### 4. Separate States Exposed
- Application readiness: `/health/live`, `/health/ready`
- Database readiness: `/health/ready` checks.database, `/api/health` db field
- Research engine mode: Inferred from db field (`postgres` vs `in-memory`)
- Python service readiness: Not directly exposed (would need `/api/research/health` enhancement)

### 5. No Secrets in Health Endpoints
**VERIFIED**: Health endpoints do not expose DATABASE_URL, JWT_SECRET, or connection details.

### 6. Connection Retry Behavior
From `connection.js` (Lines 50-71):
```javascript
async function withFallback(operation) {
  try {
    const result = await operation();
    if (!dbAvailable) {
      logger.info('[DB] Connection recovered');
    }
    dbAvailable = true;
    failCount = 0;
    return result;
  } catch (err) {
    failCount++;
    dbAvailable = false;
    // Logs warning every 30s or first 3 failures
    throw err;  // Re-throws, does NOT auto-fallback here
  }
}
```

**VERIFIED**: Connection retry is per-query. `dbAvailable` flag tracks state. Recovery is logged.

### 7. Pool Cleanup
**VERIFIED**: `gracefulShutdown` in `server.js` calls `await db.pool.end()`.

## PostgreSQL Recovery Test Scenario

Since PostgreSQL is not available in this test environment, the following scenario is documented:

### Scenario: PostgreSQL Stops and Restarts
1. **Start with PostgreSQL**: Application initializes schema, `dbAvailable = true`
2. **PostgreSQL Stops**: Queries fail, `dbAvailable = false`, fallback to memory
3. **Operations in Memory Mode**: All research operations work via memory storage
4. **PostgreSQL Restarts**: Next query succeeds, `dbAvailable = true`, "Connection recovered" logged
5. **Mode Transition**: Observable via `/health/ready` changing from 503 to 200

### Data Migration: NOT SUPPORTED
**DESIGN DECISION**: In-memory data is NOT automatically migrated to PostgreSQL on reconnection.

**Reasons**:
1. Conflict handling: Same IDs may exist in both memory and PostgreSQL
2. Transactional guarantees: Cannot atomically migrate across restart
3. Explicit user action required: Admin should decide merge strategy

**Documentation**: Memory fallback must never be described as durable persistence. Data loss on restart is expected and logged.

## Limitation: No Automatic Migration
If PostgreSQL becomes available after running in memory mode:
- New operations go to PostgreSQL
- In-memory data remains in memory only
- No synchronization occurs
- Application continues in PostgreSQL mode

**Recommendation**: For production, use persistent PostgreSQL. Memory fallback is for development/CI only.

## Conclusion
**PARTIALLY COMPLETE**: Database startup and health reporting work correctly. Mode transitions are observable. However, automatic recovery with data migration is NOT implemented and explicitly unsupported. This limitation is documented.