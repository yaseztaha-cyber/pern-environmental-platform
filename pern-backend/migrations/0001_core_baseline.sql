-- Migration 0001: Core baseline schema
-- Creates all core PERN tables from the existing initDatabase() implementation.
-- Migration version: 0001
-- Depends on: none

CREATE TABLE IF NOT EXISTS organizations (
  id VARCHAR(100) PRIMARY KEY,
  name VARCHAR(200),
  description TEXT,
  owner_id VARCHAR(100),
  settings JSONB DEFAULT '{}',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(100) PRIMARY KEY,
  email VARCHAR(200) UNIQUE,
  name VARCHAR(200),
  role VARCHAR(20) DEFAULT 'viewer',
  organization_id VARCHAR(100),
  last_login TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  password_hash VARCHAR(200),
  email_verified BOOLEAN DEFAULT false,
  verification_token VARCHAR(200),
  reset_token VARCHAR(200),
  reset_token_expires TIMESTAMP
);

CREATE TABLE IF NOT EXISTS team_members (
  id SERIAL PRIMARY KEY,
  organization_id VARCHAR(100) REFERENCES organizations(id),
  user_id VARCHAR(100),
  name VARCHAR(200),
  email VARCHAR(200),
  role VARCHAR(20) DEFAULT 'member',
  joined_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(organization_id, user_id)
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

CREATE TABLE IF NOT EXISTS sensor_readings (
  id SERIAL PRIMARY KEY,
  device_id VARCHAR(100),
  timestamp BIGINT,
  sensors JSONB,
  created_at TIMESTAMP DEFAULT NOW(),
  provenance VARCHAR(50) DEFAULT 'unknown',
  source VARCHAR(50) DEFAULT ''
);

CREATE TABLE IF NOT EXISTS device_readings (
  id SERIAL PRIMARY KEY,
  device_id VARCHAR(100),
  sensors JSONB,
  recorded_at TIMESTAMP DEFAULT NOW(),
  provenance VARCHAR(50) DEFAULT 'unknown',
  source VARCHAR(50) DEFAULT ''
);

CREATE TABLE IF NOT EXISTS ehi_history (
  id SERIAL PRIMARY KEY,
  device_id VARCHAR(100),
  ehi NUMERIC,
  category VARCHAR(20),
  recorded_at TIMESTAMP DEFAULT NOW()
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

CREATE TABLE IF NOT EXISTS alert_rules (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(100),
  sensor VARCHAR(50),
  operator VARCHAR(5),
  threshold NUMERIC,
  severity VARCHAR(20) DEFAULT 'warning',
  notification_channels JSONB DEFAULT '["ntfy"]',
  enabled BOOLEAN DEFAULT true,
  organization_id VARCHAR(100),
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

CREATE TABLE IF NOT EXISTS automation_rules (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(100),
  sensor VARCHAR(50),
  operator VARCHAR(5),
  threshold NUMERIC,
  action TEXT,
  enabled BOOLEAN DEFAULT true,
  organization_id VARCHAR(100),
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

CREATE TABLE IF NOT EXISTS actuator_commands (
  id SERIAL PRIMARY KEY,
  device_id VARCHAR(100),
  actuator VARCHAR(50),
  command VARCHAR(10),
  params JSONB,
  user_id VARCHAR(100),
  organization_id VARCHAR(100),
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

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(100) PRIMARY KEY,
  email VARCHAR(200) UNIQUE,
  name VARCHAR(200),
  role VARCHAR(20) DEFAULT 'viewer',
  organization_id VARCHAR(100),
  last_login TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  password_hash VARCHAR(200),
  email_verified BOOLEAN DEFAULT false,
  verification_token VARCHAR(200),
  reset_token VARCHAR(200),
  reset_token_expires TIMESTAMP
);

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
  organization_id VARCHAR(100),
  sensor VARCHAR(50),
  retention_days INTEGER DEFAULT 90,
  enabled BOOLEAN DEFAULT true,
  UNIQUE(organization_id, sensor)
);

CREATE TABLE IF NOT EXISTS ai_conversations (
  id VARCHAR(100) PRIMARY KEY,
  title VARCHAR(200) DEFAULT 'New Chat',
  user_id VARCHAR(100) DEFAULT 'anonymous',
  organization_id VARCHAR(100),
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
  last_reading_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  CONSTRAINT uq_virtual_sensors_src_cell UNIQUE (source_type, grid_cell)
);

CREATE TABLE IF NOT EXISTS external_readings (
  id SERIAL PRIMARY KEY,
  virtual_sensor_id INTEGER,
  source_type VARCHAR(50),
  timestamp TIMESTAMP,
  data JSONB,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wind_trajectories (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS compliance_frameworks (
  id SERIAL PRIMARY KEY,
  pollutant VARCHAR(50),
  standard VARCHAR(50),
  threshold NUMERIC,
  unit VARCHAR(20),
  description TEXT
);

CREATE TABLE IF NOT EXISTS sensor_confidence_scores (
  sensor_id VARCHAR(100) PRIMARY KEY,
  confidence NUMERIC(4,3),
  last_updated TIMESTAMP DEFAULT NOW()
);

-- Migration registry
CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(10) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  checksum VARCHAR(64) NOT NULL,
  applied_at TIMESTAMP DEFAULT NOW(),
  execution_ms INTEGER,
  runner_version VARCHAR(20) DEFAULT '1.0.0'
);
