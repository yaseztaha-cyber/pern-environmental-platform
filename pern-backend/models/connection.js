/**
 * PostgreSQL Connection & Schema Initialization
 * Pool configuration, in-memory fallback, and idempotent schema migration.
 */

const { Pool } = require('pg');
const logger = require('../utils/logger');

const NODE_ENV = process.env.NODE_ENV || 'development';
const ENABLE_MEMORY_FALLBACK = process.env.ENABLE_MEMORY_FALLBACK === 'true';
const DATABASE_URL = process.env.DATABASE_URL;

// Determine database mode
function getDatabaseMode() {
  if (NODE_ENV === 'production') {
    return 'production-postgres';
  }
  if (ENABLE_MEMORY_FALLBACK) {
    return 'development-memory';
  }
  return 'development-postgres';
}

const DATABASE_MODE = getDatabaseMode();

// Production: DATABASE_URL is mandatory
if (NODE_ENV === 'production') {
  if (!DATABASE_URL) {
    logger.error('[DB] FATAL: DATABASE_URL is required in production');
    process.exit(1);
  }
  if (ENABLE_MEMORY_FALLBACK) {
    logger.warn('[DB] ENABLE_MEMORY_FALLBACK is ignored in production — PostgreSQL is mandatory');
  }
}

// Development: warn about configuration
if (NODE_ENV !== 'production') {
  if (!DATABASE_URL) {
    if (ENABLE_MEMORY_FALLBACK) {
      logger.warn('[DB] No DATABASE_URL set — using in-memory fallback (development-memory mode). Data will NOT persist.');
    } else {
      logger.warn('[DB] No DATABASE_URL set — attempting local PostgreSQL connection (development-postgres mode)');
    }
  }
}

const pool = new Pool({
  connectionString: DATABASE_URL || 'postgresql://pern:pern_secret@localhost:5432/pern_db',
  max: parseInt(process.env.DB_POOL_MAX) || 20,
  connectionTimeoutMillis: parseInt(process.env.DB_CONNECTION_TIMEOUT) || 5000,
  idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT) || 10000,
  allowExitOnIdle: true,
});

pool.on('error', (err) => {
  logger.error('[DB] Unexpected pool error', { error: err.message });
});

const memory = {
  ehiHistory: [],
  deviceReadings: {},
  alerts: [],
  thresholds: {},
  sensorReadings: [],
  deviceApiKeys: {},
};

let dbAvailable = true;
let lastFailAt = 0;
let failCount = 0;

/**
 * Execute operation with PostgreSQL. In production, never falls back to memory.
 * In development with ENABLE_MEMORY_FALLBACK, falls back to memory on failure.
 */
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
    const now = Date.now();
    failCount++;
    dbAvailable = false;
    lastFailAt = now;
    
    // In production, NEVER fall back to memory — throw immediately
    if (NODE_ENV === 'production') {
      logger.error('[DB] PostgreSQL query failed in production — no memory fallback', { 
        failCount, 
        error: err.message 
      });
      throw err;
    }
    
    // Development: conditional fallback
    if (!ENABLE_MEMORY_FALLBACK && failCount <= 3) {
      logger.warn('[DB] Query failed (no in-memory fallback enabled)', { failCount, error: err.message });
    } else if (failCount <= 3 || now - lastFailAt > 30000) {
      logger.warn('[DB] Query failed', { failCount, error: err.message });
    }
    throw err;
  }
}

function isAvailable() {
  return dbAvailable;
}

async function query(text, params) {
  return withFallback(() => pool.query(text, params));
}

async function initDatabase() {
  // Production: MUST have PostgreSQL, no fallback
  if (NODE_ENV === 'production') {
    try {
      const client = await pool.connect();
      client.release();
      logger.info('[DB] PostgreSQL connection verified (production mode)');
    } catch (err) {
      logger.error('[DB] FATAL: PostgreSQL unavailable in production — cannot start', { error: err.message });
      process.exit(1);
    }
  }
  
  // Development with memory fallback: allow PG unavailable
  if (NODE_ENV !== 'production' && ENABLE_MEMORY_FALLBACK) {
    try {
      const client = await pool.connect();
      client.release();
      logger.info('[DB] PostgreSQL connection verified');
    } catch (err) {
      logger.warn('[DB] PostgreSQL unavailable — running in development-memory mode (schema not initialized)');
      return;
    }
  }

  // If we reach here, either PG is available or we're in development-postgres mode
  const client = await pool.connect();
  try {
    const driftChecks = [
      { table: 'compliance_frameworks', requiredColumn: 'pollutant' },
      { table: 'virtual_sensors', requiredColumn: 'grid_cell' },
      { table: 'external_readings', requiredColumn: 'virtual_sensor_id' },
      { table: 'wind_trajectories', requiredColumn: 'created_at' },
      { table: 'sensor_confidence_scores', primaryKeyColumn: 'sensor_id' },
      { table: 'global_data_sources', column: 'id', dataType: 'integer' },
    ];
    for (const check of driftChecks) {
      // Fresh installs have no tables yet — the CREATE TABLE batch below builds
      // them. Only an EXISTING table can be drifted (otherwise the archive
      // rename is a no-op and the "archived" log would be a false claim).
      const { rows: tableRows } = await client.query(
        `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1`,
        [check.table]
      );
      if (tableRows.length === 0) continue;
      let drifted = false;
      if (check.requiredColumn) {
        const { rows } = await client.query(
          `SELECT column_name FROM information_schema.columns WHERE table_name = $1`,
          [check.table]
        );
        drifted = !rows.some((r) => r.column_name === check.requiredColumn);
      } else if (check.primaryKeyColumn) {
        const { rows } = await client.query(
          `SELECT kcu.column_name
           FROM information_schema.table_constraints tc
           JOIN information_schema.key_column_usage kcu
             ON tc.constraint_name = kcu.constraint_name
            AND tc.table_schema = kcu.table_schema
           WHERE tc.table_schema = 'public'
             AND tc.table_name = $1
             AND tc.constraint_type = 'PRIMARY KEY'`,
          [check.table]
        );
        drifted = !rows.some((r) => r.column_name === check.primaryKeyColumn);
      } else if (check.dataType) {
        const { rows } = await client.query(
          `SELECT data_type FROM information_schema.columns WHERE table_name = $1 AND column_name = $2`,
          [check.table, check.column]
        );
        drifted = rows.length === 0 || rows[0].data_type !== check.dataType;
      }
      if (drifted) {
        // B7: NEVER drop historical data. A drifted table is archived under a
        // dated name (rows preserved for manual recovery/reclassification) and
        // a fresh table with the current schema is created below.
        const archive = `${check.table}_legacy_${Date.now()}`;
        await client.query(`ALTER TABLE IF EXISTS ${check.table} RENAME TO ${archive}`);
        logger.warn(`[DB] Drifted table ${check.table} archived as ${archive} (data preserved, not dropped); rebuilding with current schema`);
      }
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS sensor_readings (
        id SERIAL PRIMARY KEY,
        device_id VARCHAR(100),
        timestamp BIGINT,
        sensors JSONB,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS automation_rules (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(100),
        sensor VARCHAR(50),
        operator VARCHAR(5),
        threshold NUMERIC,
        action TEXT,
        enabled BOOLEAN DEFAULT true,
        organization_id VARCHAR(100) DEFAULT 'default',
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS automation_logs (
        id SERIAL PRIMARY KEY,
        rule_id VARCHAR(50),
        rule_name VARCHAR(100),
        sensor VARCHAR(50),
        value NUMERIC,
        timestamp TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS devices (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(150),
        type VARCHAR(50),
        region VARCHAR(100),
        status VARCHAR(20) DEFAULT 'online',
        last_seen TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS device_api_keys (
        device_id VARCHAR(100) PRIMARY KEY,
        key_hash VARCHAR(64),
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS ehi_history (
        id SERIAL PRIMARY KEY,
        device_id VARCHAR(100),
        ehi NUMERIC,
        category VARCHAR(20),
        recorded_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS device_readings (
        id SERIAL PRIMARY KEY,
        device_id VARCHAR(100),
        sensors JSONB,
        recorded_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS support_tickets (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(200),
        email VARCHAR(200),
        subject VARCHAR(300),
        message TEXT,
        priority VARCHAR(20) DEFAULT 'medium',
        status VARCHAR(20) DEFAULT 'open',
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS alerts (
        id SERIAL PRIMARY KEY,
        device_id VARCHAR(100),
        sensor VARCHAR(50),
        level VARCHAR(20),
        title VARCHAR(200),
        detail TEXT,
        acknowledged BOOLEAN DEFAULT false,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS alert_thresholds (
        sensor VARCHAR(50) PRIMARY KEY,
        min NUMERIC,
        max NUMERIC,
        enabled BOOLEAN DEFAULT true
      );

      CREATE TABLE IF NOT EXISTS actuator_commands (
        id SERIAL PRIMARY KEY,
        device_id VARCHAR(100),
        actuator VARCHAR(50),
        command VARCHAR(10),
        params JSONB,
        user_id VARCHAR(100),
        organization_id VARCHAR(100) DEFAULT 'default',
        timestamp BIGINT,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS organizations (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(200),
        description TEXT,
        owner_id VARCHAR(100),
        settings JSONB DEFAULT '{}',
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS team_members (
        id SERIAL PRIMARY KEY,
        organization_id VARCHAR(100) REFERENCES organizations(id),
        user_id VARCHAR(100),
        name VARCHAR(200),
        email VARCHAR(200),
        role VARCHAR(20) DEFAULT 'operator',
        joined_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(organization_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS alert_rules (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(100),
        sensor VARCHAR(50),
        operator VARCHAR(5),
        threshold NUMERIC,
        severity VARCHAR(20) DEFAULT 'warning',
        notification_channels JSONB DEFAULT '["ntfy"]',
        enabled BOOLEAN DEFAULT true,
        organization_id VARCHAR(100) DEFAULT 'default',
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS alert_history (
        id SERIAL PRIMARY KEY,
        alert_rule_id VARCHAR(50),
        device_id VARCHAR(100),
        sensor VARCHAR(50),
        value NUMERIC,
        severity VARCHAR(20),
        message TEXT,
        acknowledged BOOLEAN DEFAULT false,
        acknowledged_by VARCHAR(100),
        acknowledged_at TIMESTAMP,
        triggered_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR(100) PRIMARY KEY,
        email VARCHAR(200) UNIQUE,
        name VARCHAR(200),
        role VARCHAR(20) DEFAULT 'viewer',
        organization_id VARCHAR(100) DEFAULT 'default',
        last_login TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW()
      );

      DO $$ BEGIN
        ALTER TABLE users ADD COLUMN password_hash VARCHAR(200);
      EXCEPTION WHEN duplicate_column THEN null; END $$;
      DO $$ BEGIN
        ALTER TABLE users ADD COLUMN email_verified BOOLEAN DEFAULT false;
      EXCEPTION WHEN duplicate_column THEN null; END $$;
      DO $$ BEGIN
        ALTER TABLE users ADD COLUMN verification_token VARCHAR(200);
      EXCEPTION WHEN duplicate_column THEN null; END $$;
      DO $$ BEGIN
        ALTER TABLE users ADD COLUMN reset_token VARCHAR(200);
      EXCEPTION WHEN duplicate_column THEN null; END $$;
      DO $$ BEGIN
        ALTER TABLE users ADD COLUMN reset_token_expires TIMESTAMP;
      EXCEPTION WHEN duplicate_column THEN null; END $$;
      DO $$ BEGIN
        ALTER TABLE users ADD COLUMN two_factor_secret TEXT;
      EXCEPTION WHEN duplicate_column THEN null; END $$;
      DO $$ BEGIN
        ALTER TABLE users ADD COLUMN two_factor_enabled BOOLEAN DEFAULT false;
      EXCEPTION WHEN duplicate_column THEN null; END $$;

      CREATE TABLE IF NOT EXISTS notification_preferences (
        id SERIAL PRIMARY KEY,
        user_id VARCHAR(100),
        channel VARCHAR(20),
        alert_types JSONB DEFAULT '["critical", "warning"]',
        enabled BOOLEAN DEFAULT true,
        UNIQUE(user_id, channel)
      );

      CREATE TABLE IF NOT EXISTS firmware_versions (
        id SERIAL PRIMARY KEY,
        device_type VARCHAR(50),
        version VARCHAR(50),
        changelog TEXT,
        download_url TEXT,
        released_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(device_type, version)
      );

      CREATE TABLE IF NOT EXISTS device_metadata (
        device_id VARCHAR(100) PRIMARY KEY,
        firmware_version VARCHAR(50),
        location_lat NUMERIC,
        location_lng NUMERIC,
        description TEXT,
        tags JSONB DEFAULT '[]',
        config JSONB DEFAULT '{}',
        last_config_push TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW()
      );

      -- ============================================================
      -- AGRICULTURAL INTELLIGENCE TABLES (Phase 1 - Field Registry)
      -- ============================================================

      CREATE TABLE IF NOT EXISTS agri_farms (
        id VARCHAR(100) PRIMARY KEY,
        name VARCHAR(200) NOT NULL,
        owner_org VARCHAR(100) DEFAULT 'default',
        description TEXT,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS agri_fields (
        id VARCHAR(100) PRIMARY KEY,
        farm_id VARCHAR(100) REFERENCES agri_farms(id) ON DELETE CASCADE,
        name VARCHAR(200) NOT NULL,
        boundary_geojson JSONB NOT NULL,
        area_hectares NUMERIC(12,4),
        crop_type VARCHAR(100),
        crop_variety VARCHAR(100),
        soil_type VARCHAR(100),
        irrigation_method VARCHAR(50),
        water_source VARCHAR(100),
        owner_org VARCHAR(100) DEFAULT 'default',
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS agri_crop_seasons (
        id VARCHAR(100) PRIMARY KEY,
        field_id VARCHAR(100) REFERENCES agri_fields(id) ON DELETE CASCADE,
        crop_type VARCHAR(100) NOT NULL,
        crop_variety VARCHAR(100),
        planting_date DATE,
        expected_harvest_date DATE,
        actual_harvest_date DATE,
        harvest_yield_kg NUMERIC(12,2),
        harvest_area_ha NUMERIC(12,4),
        growth_stage VARCHAR(50),
        notes TEXT,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS agri_management_events (
        id VARCHAR(100) PRIMARY KEY,
        field_id VARCHAR(100) REFERENCES agri_fields(id) ON DELETE CASCADE,
        event_type VARCHAR(50) NOT NULL,
        event_date TIMESTAMP NOT NULL,
        quantity NUMERIC(12,4),
        unit VARCHAR(30),
        notes TEXT,
        source VARCHAR(50) DEFAULT 'manual',
        created_by VARCHAR(100),
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS agri_satellite_acquisitions (
        id VARCHAR(100) PRIMARY KEY,
        provider VARCHAR(50) NOT NULL,
        mission VARCHAR(50) NOT NULL,
        collection VARCHAR(100),
        product_id VARCHAR(200) NOT NULL,
        processing_level VARCHAR(20),
        acquisition_date TIMESTAMP NOT NULL,
        cloud_cover_pct NUMERIC(5,2),
        spatial_resolution_m NUMERIC(8,2),
        crs VARCHAR(20),
        processing_version VARCHAR(50),
        source_url TEXT,
        quality_flags JSONB DEFAULT '[]'::jsonb,
        metadata JSONB DEFAULT '{}'::jsonb,
        retrieved_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(provider, product_id)
      );

      CREATE TABLE IF NOT EXISTS agri_field_index_observations (
        id VARCHAR(100) PRIMARY KEY,
        field_id VARCHAR(100) REFERENCES agri_fields(id) ON DELETE CASCADE,
        acquisition_id VARCHAR(100) REFERENCES agri_satellite_acquisitions(id) ON DELETE CASCADE,
        index_type VARCHAR(20) NOT NULL,
        mean_value NUMERIC(10,6),
        median_value NUMERIC(10,6),
        min_value NUMERIC(10,6),
        max_value NUMERIC(10,6),
        std_value NUMERIC(10,6),
        valid_pixel_pct NUMERIC(5,2),
        cloud_pixel_pct NUMERIC(5,2),
        calculation_method VARCHAR(100),
        spatial_resolution_m NUMERIC(8,2),
        observed_at TIMESTAMP NOT NULL,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(field_id, acquisition_id, index_type)
      );

      CREATE INDEX IF NOT EXISTS idx_agri_fields_farm ON agri_fields(farm_id);
      CREATE INDEX IF NOT EXISTS idx_agri_crop_seasons_field ON agri_crop_seasons(field_id);
      CREATE INDEX IF NOT EXISTS idx_agri_mgmt_events_field ON agri_management_events(field_id);
      CREATE INDEX IF NOT EXISTS idx_agri_field_index_field ON agri_field_index_observations(field_id);
      CREATE INDEX IF NOT EXISTS idx_agri_field_index_acq ON agri_field_index_observations(acquisition_id);
      CREATE INDEX IF NOT EXISTS idx_agri_sat_acq_date ON agri_satellite_acquisitions(acquisition_date);


      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        user_id VARCHAR(100),
        action VARCHAR(100),
        resource_type VARCHAR(50),
        resource_id VARCHAR(100),
        details JSONB DEFAULT '{}',
        ip_address VARCHAR(45),
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS data_retention_policies (
        id SERIAL PRIMARY KEY,
        organization_id VARCHAR(100) DEFAULT 'default',
        sensor VARCHAR(50),
        retention_days INTEGER DEFAULT 90,
        enabled BOOLEAN DEFAULT true,
        UNIQUE(organization_id, sensor)
      );

      CREATE TABLE IF NOT EXISTS ai_conversations (
        id VARCHAR(100) PRIMARY KEY,
        title VARCHAR(200) DEFAULT 'New Chat',
        user_id VARCHAR(100) DEFAULT 'anonymous',
        organization_id VARCHAR(100) DEFAULT 'default',
        model VARCHAR(100),
        metadata JSONB DEFAULT '{}',
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS ai_messages (
        id SERIAL PRIMARY KEY,
        conversation_id VARCHAR(100) REFERENCES ai_conversations(id) ON DELETE CASCADE,
        role VARCHAR(20) NOT NULL,
        content TEXT NOT NULL,
        model VARCHAR(100),
        tokens_used INTEGER DEFAULT 0,
        metadata JSONB DEFAULT '{}',
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS device_health (
        id SERIAL PRIMARY KEY,
        device_id VARCHAR(100) REFERENCES devices(id) ON DELETE CASCADE,
        rssi INTEGER,
        free_heap INTEGER,
        uptime_seconds BIGINT,
        firmware_version VARCHAR(50),
        ip_address VARCHAR(45),
        wifi_channel INTEGER,
        cpu_freq INTEGER,
        actuators JSONB DEFAULT '{}',
        recorded_at TIMESTAMP DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_device_health_device_ts ON device_health (device_id, recorded_at DESC);

      CREATE TABLE IF NOT EXISTS global_data_sources (
        id SERIAL PRIMARY KEY,
        name VARCHAR(200) NOT NULL,
        type VARCHAR(50) NOT NULL,
        api_endpoint TEXT,
        country VARCHAR(100),
        active BOOLEAN DEFAULT TRUE,
        last_fetch TIMESTAMP,
        confidence_weight NUMERIC(4,3) DEFAULT 0.5,
        priority INTEGER DEFAULT 5,
        created_at TIMESTAMP DEFAULT NOW(),
        CONSTRAINT uq_global_sources_name UNIQUE (name)
      );

      CREATE TABLE IF NOT EXISTS virtual_sensors (
        id SERIAL PRIMARY KEY,
        source_type VARCHAR(50) NOT NULL,
        latitude NUMERIC(10,6),
        longitude NUMERIC(10,6),
        grid_cell VARCHAR(20),
        parameters TEXT[] DEFAULT '{}',
        source_id VARCHAR(200),
        organization_id VARCHAR(100) DEFAULT 'default',
        last_reading_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW(),
        CONSTRAINT uq_virtual_sensors_src_cell UNIQUE (source_type, grid_cell)
      );

      CREATE TABLE IF NOT EXISTS external_readings (
        id SERIAL PRIMARY KEY,
        source_type VARCHAR(50) NOT NULL,
        source_id VARCHAR(200),
        virtual_sensor_id INTEGER REFERENCES virtual_sensors(id) ON DELETE SET NULL,
        timestamp TIMESTAMP DEFAULT NOW(),
        parameters JSONB DEFAULT '{}',
        raw_response JSONB DEFAULT '{}',
        data_quality NUMERIC(4,3) DEFAULT 0.5
      );

      CREATE TABLE IF NOT EXISTS sensor_confidence_scores (
        sensor_id VARCHAR(200) PRIMARY KEY,
        source_type VARCHAR(50) NOT NULL,
        overall_score NUMERIC(4,3) DEFAULT 0.5,
        freshness_score NUMERIC(4,3) DEFAULT 0.5,
        spatial_consistency NUMERIC(4,3) DEFAULT 0.5,
        calibration_status VARCHAR(50) DEFAULT 'unknown',
        last_evaluated_at TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS compliance_frameworks (
        id SERIAL PRIMARY KEY,
        country VARCHAR(100) NOT NULL,
        region VARCHAR(100),
        authority VARCHAR(200),
        framework_name VARCHAR(200),
        pollutant VARCHAR(50) NOT NULL,
        standard_value NUMERIC(12,4),
        averaging_period VARCHAR(50),
        effective_date DATE,
        created_at TIMESTAMP DEFAULT NOW(),
        CONSTRAINT uq_compliance_key UNIQUE (country, pollutant, averaging_period)
      );

      CREATE TABLE IF NOT EXISTS wind_trajectories (
        id SERIAL PRIMARY KEY,
        latitude NUMERIC(10,6),
        longitude NUMERIC(10,6),
        altitude INTEGER,
        wind_speed NUMERIC(8,3),
        wind_direction NUMERIC(8,3),
        forecast_horizon INTEGER,
        forecasted_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS plume_events (
        id SERIAL PRIMARY KEY,
        source_lat NUMERIC(10,6),
        source_lon NUMERIC(10,6),
        pollutant VARCHAR(50),
        concentration NUMERIC(12,4),
        trajectory_path JSONB DEFAULT '[]',
        affected_regions JSONB DEFAULT '[]',
        detected_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS global_api_keys (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(200),
        key_hash VARCHAR(64) NOT NULL UNIQUE,
        tier VARCHAR(20) DEFAULT 'free',
        enabled BOOLEAN DEFAULT TRUE,
        daily_requests INTEGER DEFAULT 0,
        quota_per_day INTEGER DEFAULT 1000,
        created_at TIMESTAMP DEFAULT NOW(),
        last_used_at TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS feature_vectors (
        id BIGSERIAL PRIMARY KEY,
        feature_group TEXT NOT NULL,
        latitude NUMERIC(10,6) NOT NULL,
        longitude NUMERIC(10,6) NOT NULL,
        ts TIMESTAMPTZ NOT NULL,
        source_id TEXT NOT NULL,
        snapshot TEXT NOT NULL DEFAULT 'local',
        features JSONB NOT NULL DEFAULT '{}',
        target JSONB,
        quality NUMERIC(5,4) DEFAULT 0.5,
        provenance TEXT[] DEFAULT '{}'
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        user_agent TEXT DEFAULT '',
        ip TEXT DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        last_active_at TIMESTAMPTZ DEFAULT NOW(),
        revoked BOOLEAN DEFAULT false
      );

      CREATE TABLE IF NOT EXISTS shared_dashboards (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(200) NOT NULL,
        description TEXT DEFAULT '',
        layout JSONB DEFAULT '{}',
        user_id VARCHAR(100) NOT NULL,
        organization_id VARCHAR(100) DEFAULT 'default',
        is_public BOOLEAN DEFAULT false,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS advanced_alert_rules (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(200) NOT NULL,
        conditions JSONB NOT NULL DEFAULT '[]',
        logic VARCHAR(5) DEFAULT 'AND',
        action JSONB DEFAULT '{}',
        cooldown_minutes INTEGER DEFAULT 15,
        enabled BOOLEAN DEFAULT true,
        organization_id VARCHAR(100) DEFAULT 'default',
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    try { await client.query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS logo_url TEXT`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS primary_color TEXT DEFAULT '#7c3aed'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS company_name TEXT DEFAULT ''`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }

    // Provenance contract (F-05/F-08): every reading carries HOW it came to
    // exist. Existing rows keep NULL and read back as 'unknown' — legacy
    // provenance is never rewritten (see remediation plan for classification).
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS provenance VARCHAR(20) DEFAULT 'unknown'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS source VARCHAR(100) DEFAULT ''`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    // B2: readings whose supplied timestamp was implausible (firmware uptime
    // millis, clock-less devices) are stored with server receive time; this
    // flag lets audits exclude them from trend/history analyses.
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS timestamp_corrected BOOLEAN DEFAULT FALSE`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS quality_status VARCHAR(30) DEFAULT 'unknown'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS quality_flags JSONB DEFAULT '[]'::jsonb`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS validation_version VARCHAR(40) DEFAULT 'pern-dq-1.0'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS provenance VARCHAR(20) DEFAULT 'unknown'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS source VARCHAR(100) DEFAULT ''`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS source_type VARCHAR(30) DEFAULT 'pern_owned'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS installed_at TIMESTAMP DEFAULT NOW()`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS owner_org VARCHAR(100) DEFAULT 'default'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    // Phase 3: Canonical observation model � additive columns
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS source_type VARCHAR(30) DEFAULT 'measured'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS source_id VARCHAR(100) DEFAULT ''`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS observed_at TIMESTAMP`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS location_id VARCHAR(100)`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS measurement_method VARCHAR(50) DEFAULT 'direct'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS calibration_id VARCHAR(100)`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS sequence_number BIGINT`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS raw_value JSONB`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS derived_from JSONB`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE sensor_readings ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS source_type VARCHAR(30) DEFAULT 'measured'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS source_id VARCHAR(100) DEFAULT ''`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS observed_at TIMESTAMP`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS location_id VARCHAR(100)`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS measurement_method VARCHAR(50) DEFAULT 'direct'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS calibration_id VARCHAR(100)`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS sequence_number BIGINT`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS raw_value JSONB`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS derived_from JSONB`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE device_readings ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE agri_field_index_observations ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE ehi_history ADD COLUMN IF NOT EXISTS provenance VARCHAR(20) DEFAULT 'derived'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    // B7: legacy external rows predate the A5/A6 honesty work — old code
    // persisted adapter simulations silently, so they must NOT be backfilled
    // as 'external_observation'. New rows always write provenance explicitly
    // (global-ingestion fetchFromSource → only real observations are saved).
    try { await client.query(`ALTER TABLE external_readings ADD COLUMN IF NOT EXISTS provenance VARCHAR(20) DEFAULT 'unknown'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    // Tenant scoping for virtual sensors: rows created before the column are
    // implicitly the default org (COALESCE at read time). Legacy rows keep
    // their NULL on write so a conflicting upsert never reassigns ownership.
    try { await client.query(`ALTER TABLE virtual_sensors ADD COLUMN IF NOT EXISTS organization_id VARCHAR(100) DEFAULT 'default'`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }

    // Benchmark publication (public read-only results): only rows explicitly
    // flagged here are exposed through the unauthenticated /api/public routes.
    // Everything else stays private to its organization.
    try { await client.query(`ALTER TABLE research_experiments ADD COLUMN IF NOT EXISTS is_published BOOLEAN DEFAULT FALSE`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }
    try { await client.query(`ALTER TABLE research_experiments ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ`); } catch (err) { logger.warn("[DB] initDatabase failed", { error: err.message }); }

    // Isolated demo dataset (F-05): seed/demo utilities write HERE, never
    // into the production measurement tables. Viewable + removable via
    // GET/DELETE /api/demo/readings (admin/supervisor).
    await client.query(`
      CREATE TABLE IF NOT EXISTS demo_readings (
        id SERIAL PRIMARY KEY,
        device_id VARCHAR(100),
        timestamp BIGINT,
        sensors JSONB,
        provenance VARCHAR(20) DEFAULT 'simulated',
        source VARCHAR(100) DEFAULT 'seed-demo',
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_sensor_readings_device_ts ON sensor_readings (device_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_sensor_readings_created ON sensor_readings (created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_device_readings_device_ts ON device_readings (device_id, recorded_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ehi_history_device_ts ON ehi_history (device_id, recorded_at DESC);
      CREATE INDEX IF NOT EXISTS idx_alerts_device ON alerts (device_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_alerts_acknowledged ON alerts (acknowledged, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_automation_logs_ts ON automation_logs (timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_actuator_commands_org ON actuator_commands (organization_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_alert_rules_org ON alert_rules (organization_id, enabled);
      CREATE INDEX IF NOT EXISTS idx_alert_history_rule ON alert_history (alert_rule_id, triggered_at DESC);
      CREATE INDEX IF NOT EXISTS idx_alert_history_severity ON alert_history (severity, acknowledged, triggered_at DESC);
      CREATE INDEX IF NOT EXISTS idx_users_org ON users (organization_id);
      CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_resource ON audit_logs (resource_type, resource_id);
      CREATE INDEX IF NOT EXISTS idx_firmware_type ON firmware_versions (device_type, version);
      CREATE INDEX IF NOT EXISTS idx_device_metadata_tags ON device_metadata USING GIN (tags);
      CREATE INDEX IF NOT EXISTS idx_ai_conversations_user ON ai_conversations (user_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation ON ai_messages (conversation_id, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_ext_readings_source_ts ON external_readings (source_type, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_ext_readings_vsensor ON external_readings (virtual_sensor_id, timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_vsensors_grid ON virtual_sensors (grid_cell, source_type);
      CREATE INDEX IF NOT EXISTS idx_sources_active ON global_data_sources (active, priority);
      CREATE INDEX IF NOT EXISTS idx_compliance_country ON compliance_frameworks (country, pollutant);
      CREATE INDEX IF NOT EXISTS idx_wind_trajectories_ts ON wind_trajectories (forecasted_at DESC);
      CREATE INDEX IF NOT EXISTS idx_plume_events_ts ON plume_events (detected_at DESC);
      CREATE INDEX IF NOT EXISTS idx_feature_vectors_gt ON feature_vectors (feature_group, ts);
      CREATE INDEX IF NOT EXISTS idx_feature_vectors_xy ON feature_vectors (latitude, longitude);
      CREATE INDEX IF NOT EXISTS idx_advanced_alert_rules_org ON advanced_alert_rules (organization_id, enabled);
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS research_experiments (
        id VARCHAR(100) PRIMARY KEY,
        org_id VARCHAR(100) NOT NULL DEFAULT 'default',
        title VARCHAR(300) NOT NULL,
        research_question TEXT,
        hypothesis TEXT,
        task_type VARCHAR(50) NOT NULL,
        target_variable VARCHAR(100),
        dataset_version VARCHAR(100),
        dataset_hash VARCHAR(128),
        input_features JSONB DEFAULT '[]',
        candidate_models JSONB DEFAULT '[]',
        baselines JSONB DEFAULT '[]',
        validation_protocol VARCHAR(50) DEFAULT 'chronological',
        random_seeds JSONB DEFAULT '[]',
        metrics JSONB DEFAULT '{}',
        uncertainty_analysis JSONB DEFAULT '{}',
        results JSONB DEFAULT '{}',
        limitations TEXT,
        reproducibility_info JSONB DEFAULT '{}',
        status VARCHAR(30) DEFAULT 'created',
        created_by VARCHAR(100),
        approved_by VARCHAR(100),
        approved_at TIMESTAMP,
        is_published BOOLEAN DEFAULT FALSE,
        published_at TIMESTAMPTZ,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS calibration_experiments (
        id VARCHAR(100) PRIMARY KEY,
        sensor_id VARCHAR(200) NOT NULL,
        reference_instrument VARCHAR(200) NOT NULL,
        org_id VARCHAR(100) NOT NULL DEFAULT 'default',
        calibration_type VARCHAR(50) NOT NULL,
        environmental_conditions JSONB DEFAULT '{}',
        paired_observations JSONB DEFAULT '[]',
        candidate_models JSONB DEFAULT '[]',
        selected_model VARCHAR(100),
        metrics JSONB DEFAULT '{}',
        uncertainty JSONB DEFAULT '{}',
        status VARCHAR(30) DEFAULT 'created',
        approved_by VARCHAR(100),
        approved_at TIMESTAMP,
        calibration_version INTEGER DEFAULT 1,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS data_quality_assessments (
        id VARCHAR(100) PRIMARY KEY,
        org_id VARCHAR(100) NOT NULL DEFAULT 'default',
        device_id VARCHAR(100),
        sensor_id VARCHAR(200),
        observation_id VARCHAR(100),
        assessment_type VARCHAR(50) NOT NULL,
        quality_status VARCHAR(30) NOT NULL,
        issues JSONB DEFAULT '[]',
        metrics JSONB DEFAULT '{}',
        assessed_at TIMESTAMP DEFAULT NOW(),
        assessed_by VARCHAR(100) DEFAULT 'system'
      );

      CREATE TABLE IF NOT EXISTS model_registry (
        id VARCHAR(100) PRIMARY KEY,
        org_id VARCHAR(100) NOT NULL DEFAULT 'default',
        model_type VARCHAR(50) NOT NULL,
        target_variable VARCHAR(100) NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        artifact_path VARCHAR(500),
        training_dataset_hash VARCHAR(128),
        metrics JSONB DEFAULT '{}',
        status VARCHAR(30) DEFAULT 'candidate',
        champion BOOLEAN DEFAULT false,
        approved_by VARCHAR(100),
        approved_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS sensor_health_records (
        id VARCHAR(100) PRIMARY KEY,
        sensor_id VARCHAR(200) NOT NULL,
        org_id VARCHAR(100) NOT NULL DEFAULT 'default',
        health_status VARCHAR(30) NOT NULL,
        data_availability NUMERIC(5,4) DEFAULT 0,
        missing_ratio NUMERIC(5,4) DEFAULT 0,
        noise_level NUMERIC(8,4),
        drift_indicator NUMERIC(8,4),
        calibration_age_days INTEGER,
        communication_stability NUMERIC(5,4) DEFAULT 1,
        assessment_details JSONB DEFAULT '{}',
        assessed_at TIMESTAMP DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS virtual_sensor_research (
        id VARCHAR(100) PRIMARY KEY,
        org_id VARCHAR(100) NOT NULL DEFAULT 'default',
        target_variable VARCHAR(100) NOT NULL,
        sensor_type VARCHAR(20) NOT NULL,
        formula TEXT,
        input_features JSONB DEFAULT '[]',
        model_id VARCHAR(100) REFERENCES model_registry(id),
        uncertainty_method VARCHAR(50),
        validation_status VARCHAR(30) DEFAULT 'unvalidated',
        provenance VARCHAR(30) NOT NULL,
        created_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_research_experiments_org ON research_experiments (org_id, status);
      CREATE INDEX IF NOT EXISTS idx_calibration_experiments_sensor ON calibration_experiments (sensor_id, status);
      CREATE INDEX IF NOT EXISTS idx_data_quality_sensor ON data_quality_assessments (sensor_id, assessed_at DESC);
      CREATE INDEX IF NOT EXISTS idx_model_registry_target ON model_registry (target_variable, status);
      CREATE INDEX IF NOT EXISTS idx_sensor_health_sensor ON sensor_health_records (sensor_id, assessed_at DESC);
      CREATE INDEX IF NOT EXISTS idx_virtual_sensor_research_target ON virtual_sensor_research (target_variable, org_id);
    `);

    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_alert_history_stats ON alert_history(acknowledged, severity, triggered_at);
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, revoked);
      CREATE INDEX IF NOT EXISTS idx_data_retention_org ON data_retention_policies(organization_id);
    `);

    logger.info('[DB] PostgreSQL tables and indexes initialized');
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withFallback, isAvailable, initDatabase, memory, dbAvailable: () => dbAvailable };
