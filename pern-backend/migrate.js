const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const LOCK_ID = 0x5045524e; // 'PERN' as advisory lock

function sha256File(filePath) {
  const content = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(content).digest('hex');
}

async function ensureRegistry(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(10) PRIMARY KEY,
      name VARCHAR(200) NOT NULL,
      checksum VARCHAR(64) NOT NULL,
      applied_at TIMESTAMP DEFAULT NOW(),
      execution_ms INTEGER,
      runner_version VARCHAR(20) DEFAULT '1.0.0'
    )
  `);
}

function listMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs.readdirSync(MIGRATIONS_DIR)
    .filter(f => f.endsWith('.sql'))
    .sort()
    .map(f => {
      const version = f.split('_')[0];
      const name = f.replace(/\.sql$/, '').replace(/^(\d+_)/, '');
      return { version, name, file: f, path: path.join(MIGRATIONS_DIR, f), checksum: sha256File(path.join(MIGRATIONS_DIR, f)) };
    });
}

async function acquireLock(client) {
  const res = await client.query('SELECT pg_try_advisory_lock($1) AS acquired', [LOCK_ID]);
  if (!res.rows[0].acquired) {
    throw new Error('Could not acquire migration lock â€” another migration may be running');
  }
}

async function releaseLock(client) {
  await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]);
}

async function runMigrations(pool) {
  const client = await pool.connect();
  let lockAcquired = false;
  try {
    await acquireLock(client);
    lockAcquired = true;
    await ensureRegistry(client);

    const migrations = listMigrations();
    const { rows: applied } = await client.query('SELECT version, checksum FROM schema_migrations');
    const appliedMap = new Map(applied.map(r => [r.version, r.checksum]));

    const results = [];
    for (const m of migrations) {
      if (appliedMap.has(m.version)) {
        // Verify checksum
        if (appliedMap.get(m.version) !== m.checksum) {
          throw new Error(`Checksum mismatch for migration ${m.version} (${m.name}): expected ${appliedMap.get(m.version)}, got ${m.checksum}. Migration file was modified after application.`);
        }
        results.push({ version: m.version, name: m.name, status: 'already_applied' });
        continue;
      }

      // Apply migration
      let sql = fs.readFileSync(m.path, 'utf8');
      // Strip BOM if present
      if (sql.charCodeAt(0) === 0xFEFF) sql = sql.slice(1);
      const start = Date.now();
      try {
        await client.query('BEGIN');
        await client.query(sql);
        const executionMs = Date.now() - start;
        await client.query(
          'INSERT INTO schema_migrations (version, name, checksum, execution_ms) VALUES ($1, $2, $3, $4)',
          [m.version, m.name, m.checksum, executionMs]
        );
        await client.query('COMMIT');
        results.push({ version: m.version, name: m.name, status: 'applied', executionMs });
        console.log(`[Migrate] Applied ${m.version}: ${m.name} (${executionMs}ms)`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${m.version} (${m.name}) failed: ${err.message}`);
      }
    }

    return results;
  } finally {
    if (lockAcquired) await releaseLock(client);
    client.release();
  }
}

async function getMigrationStatus(pool) {
  const client = await pool.connect();
  try {
    const regCheck = await client.query(`SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'schema_migrations') AS exists`);
    if (!regCheck.rows[0].exists) {
      const migrations = listMigrations();
      return migrations.map(m => ({ version: m.version, name: m.name, file: m.file, checksum: m.checksum, status: 'pending', appliedAt: null, executionMs: null, checksumMatch: true, registryState: 'not_initialized' }));
    }
    const migrations = listMigrations();
    const { rows: applied } = await client.query('SELECT version, name, checksum, applied_at, execution_ms FROM schema_migrations ORDER BY version');
    const appliedMap = new Map(applied.map(r => [r.version, r]));
    return migrations.map(m => ({
      version: m.version,
      name: m.name,
      file: m.file,
      checksum: m.checksum,
      status: appliedMap.has(m.version) ? 'applied' : 'pending',
      appliedAt: appliedMap.has(m.version) ? appliedMap.get(m.version).applied_at : null,
      executionMs: appliedMap.has(m.version) ? appliedMap.get(m.version).execution_ms : null,
      checksumMatch: appliedMap.has(m.version) ? appliedMap.get(m.version).checksum === m.checksum : true,
    }));
  } finally {
    client.release();
  }
}

async function verifySchema(pool) {
  const client = await pool.connect();
  try {
    const regCheck = await client.query(`SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'schema_migrations') AS exists`);
    if (!regCheck.rows[0].exists) {
      return { registryState: 'not_initialized', tables: [], columns: {}, indexes: {} };
    }
    const { rows: tables } = await client.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`);
    const columns = {};
    for (const t of tables) {
      const { rows: cols } = await client.query(`SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position`, [t.table_name]);
      columns[t.table_name] = cols;
    }
    const { rows: indexes } = await client.query(`SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY tablename, indexname`);
    return { registryState: 'initialized', tables: tables.map(r => r.table_name), columns, indexes: indexes.map(r => ({ table: r.tablename, name: r.indexname, def: r.indexdef })) };
  } finally {
    client.release();
  }
}

// Capture the full schema of a database as a normalized manifest
async function captureSchema(client) {
  const { rows: tables } = await client.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name != 'schema_migrations' ORDER BY table_name`);
  const columns = {};
  for (const t of tables) {
    const { rows: cols } = await client.query(`SELECT column_name, data_type, character_maximum_length, numeric_precision, numeric_scale, is_nullable, column_default FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position`, [t.table_name]);
    columns[t.table_name] = cols;
  }
  const { rows: pks } = await client.query(`SELECT tc.table_name, kcu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY' ORDER BY tc.table_name, kcu.ordinal_position`);
  const { rows: fks } = await client.query(`SELECT tc.table_name, kcu.column_name, ccu.table_name AS ref_table, ccu.column_name AS ref_column, rc.update_rule, rc.delete_rule FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema JOIN information_schema.referential_constraints rc ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.table_schema WHERE tc.table_schema = 'public' AND tc.constraint_type = 'FOREIGN KEY' ORDER BY tc.table_name, kcu.column_name`);
  const { rows: uniques } = await client.query(`SELECT tc.table_name, kcu.column_name FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema WHERE tc.table_schema = 'public' AND tc.constraint_type = 'UNIQUE' ORDER BY tc.table_name, kcu.column_name`);
  const { rows: indexes } = await client.query(`SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname NOT LIKE '%_pkey' ORDER BY tablename, indexname`);
  return { tables: tables.map(r => r.table_name), columns, primaryKeys: pks, foreignKeys: fks, uniqueConstraints: uniques, indexes };
}

function compareSchemas(actual, expected) {
  const differences = [];
  // Check tables
  const actualTables = new Set(actual.tables);
  const expectedTables = new Set(expected.tables);
  for (const t of expectedTables) {
    if (!actualTables.has(t)) differences.push(`missing_table: ${t}`);
  }
  for (const t of actualTables) {
    if (!expectedTables.has(t)) differences.push(`unexpected_table: ${t}`);
  }
  // Check columns for each expected table
  for (const table of expectedTables) {
    if (!actualTables.has(table)) continue;
    const actualCols = actual.columns[table] || [];
    const expectedCols = expected.columns[table] || [];
    const actualColMap = new Map(actualCols.map(c => [c.column_name, c]));
    const expectedColMap = new Map(expectedCols.map(c => [c.column_name, c]));
    for (const [name, col] of expectedColMap) {
      if (!actualColMap.has(name)) {
        differences.push(`missing_column: ${table}.${name}`);
        continue;
      }
      const ac = actualColMap.get(name);
      if (ac.data_type !== col.data_type) differences.push(`column_type_mismatch: ${table}.${name} (expected ${col.data_type}, got ${ac.data_type})`);
      if (ac.is_nullable !== col.is_nullable) differences.push(`nullability_mismatch: ${table}.${name} (expected ${col.is_nullable}, got ${ac.is_nullable})`);
      if (ac.column_default !== col.column_default) differences.push(`default_mismatch: ${table}.${name} (expected ${col.column_default}, got ${ac.column_default})`);
    }
    for (const [name] of actualColMap) {
      if (!expectedColMap.has(name)) differences.push(`unexpected_column: ${table}.${name}`);
    }
  }
  // Check foreign keys
  const actualFkKeys = new Set(actual.foreignKeys.map(fk => `${fk.table_name}.${fk.column_name}->${fk.ref_table}.${fk.ref_column}`));
  const expectedFkKeys = new Set(expected.foreignKeys.map(fk => `${fk.table_name}.${fk.column_name}->${fk.ref_table}.${fk.ref_column}`));
  for (const fk of expectedFkKeys) {
    if (!actualFkKeys.has(fk)) differences.push(`missing_foreign_key: ${fk}`);
  }
  for (const fk of actualFkKeys) {
    if (!expectedFkKeys.has(fk)) differences.push(`unexpected_foreign_key: ${fk}`);
  }
  // Check unique constraints
  const actualUqKeys = new Set(actual.uniqueConstraints.map(u => `${u.table_name}.${u.column_name}`));
  const expectedUqKeys = new Set(expected.uniqueConstraints.map(u => `${u.table_name}.${u.column_name}`));
  for (const uq of expectedUqKeys) {
    if (!actualUqKeys.has(uq)) differences.push(`missing_unique_constraint: ${uq}`);
  }
  for (const uq of actualUqKeys) {
    if (!expectedUqKeys.has(uq)) differences.push(`unexpected_unique_constraint: ${uq}`);
  }
  // Check primary keys
  const actualPkKeys = new Set(actual.primaryKeys.map(pk => `${pk.table_name}.${pk.column_name}`));
  const expectedPkKeys = new Set(expected.primaryKeys.map(pk => `${pk.table_name}.${pk.column_name}`));
  for (const pk of expectedPkKeys) {
    if (!actualPkKeys.has(pk)) differences.push(`missing_primary_key: ${pk}`);
  }
  for (const pk of actualPkKeys) {
    if (!expectedPkKeys.has(pk)) differences.push(`unexpected_primary_key: ${pk}`);
  }
  return differences;
}

async function generateExpectedSchema(pool, targetVersion) {
  // Create a disposable database
  const dbName = 'pern_schema_ref_' + Date.now();
  const adminPool = new (require('pg').Pool)({ connectionString: pool.options.connectionString.replace(/\/[^/]+$/, '/postgres') });
  try {
    await adminPool.query(`CREATE DATABASE ${dbName}`);
    const refPool = new (require('pg').Pool)({ connectionString: pool.options.connectionString.replace(/\/[^/]+$/, '/' + dbName) });
    try {
      // Run migrations up to target version
      const client = await refPool.connect();
      try {
        await client.query('BEGIN');
        const migrations = listMigrations().filter(m => m.version <= targetVersion);
        for (const m of migrations) {
          let sql = fs.readFileSync(m.path, 'utf8');
          if (sql.charCodeAt(0) === 0xFEFF) sql = sql.slice(1);
          await client.query(sql);
        }
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
      // Capture schema
      const refClient = await refPool.connect();
      try {
        const schema = await captureSchema(refClient);
        return schema;
      } finally {
        refClient.release();
      }
    } finally {
      await refPool.end();
    }
  } finally {
    await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await adminPool.end();
  }
}

async function baselineAdopt(pool, version, confirmExisting) {
  if (!version) throw new Error('Baseline version is required (e.g., --version=0001)');
  if (!confirmExisting) throw new Error('Must confirm existing schema with --confirm-existing-schema flag');

  const client = await pool.connect();
  let lockAcquired = false;
  try {
    await acquireLock(client);
    lockAcquired = true;

    // Check registry state (read-only, don't create)
    const regCheck = await client.query(`SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'schema_migrations') AS exists`);
    const registryExists = regCheck.rows[0].exists;

    if (registryExists) {
      const { rows } = await client.query('SELECT COUNT(*) as count FROM schema_migrations');
      if (parseInt(rows[0].count) > 0) {
        throw new Error('Baseline already adopted — schema_migrations has entries');
      }
    }

    const migrations = listMigrations();
    const targetIdx = migrations.findIndex(m => m.version === version);
    if (targetIdx === -1) throw new Error('Migration version ' + version + ' not found');
    const targetMigrations = migrations.slice(0, targetIdx + 1);

    // Reject empty database
    const { rows: tableRows } = await client.query(`SELECT COUNT(*) as count FROM information_schema.tables WHERE table_schema = 'public' AND table_name != 'schema_migrations'`);
    if (parseInt(tableRows[0].count) === 0) {
      throw new Error('Cannot adopt baseline on an empty database — use migrate instead');
    }

    // Generate expected schema from disposable database (independent reference)
    const expectedSchema = await generateExpectedSchema(pool, version);

    // Capture actual schema
    const actualSchema = await captureSchema(client);

    // Compare schemas — reject before any mutation
    const differences = compareSchemas(actualSchema, expectedSchema);
    if (differences.length > 0) {
      throw new Error('Schema mismatch — baseline adoption rejected:\n' + differences.join('\n'));
    }

    // Only after successful comparison, create registry and record migrations
    await ensureRegistry(client);
    for (const m of targetMigrations) {
      await client.query('INSERT INTO schema_migrations (version, name, checksum, execution_ms) VALUES ($1, $2, $3, $4)', [m.version, m.name, m.checksum, 0]);
    }
    console.log('[Migrate] Baseline adopted: ' + targetMigrations.length + ' migrations recorded (through ' + version + ')');
    return { adopted: targetMigrations.length, version };
  } finally {
    if (lockAcquired) await releaseLock(client);
    client.release();
  }
}

async function main() {
  const command = process.argv[2] || 'status';
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('[Migrate] ERROR: DATABASE_URL environment variable is required');
    console.error('[Migrate] Set it in pern-backend/.env or as an environment variable');
    process.exit(1);
  }
  const pool = new Pool({ connectionString });

  try {
    if (command === 'migrate') {
      console.log('[Migrate] Running pending migrations...');
      const results = await runMigrations(pool);
      console.log('[Migrate] Results:', JSON.stringify(results, null, 2));
    } else if (command === 'status') {
      const status = await getMigrationStatus(pool);
      console.log('[Migrate] Status:');
      status.forEach(s => console.log(`  ${s.version} ${s.name}: ${s.status}${s.checksumMatch ? '' : ' (CHECKSUM MISMATCH)'}`));
    } else if (command === 'verify') {
      const result = await verifySchema(pool);
      console.log('[Migrate] Registry state:', result.registryState);
      console.log('[Migrate] Tables in database:', result.tables.length);
      result.tables.forEach(t => console.log('  ' + t));
    } else if (command === 'baseline') {
      const version = process.argv.find(a => a.startsWith('--version='))?.split('=')[1];
      const confirm = process.argv.includes('--confirm-existing-schema');
      const result = await baselineAdopt(pool, version, confirm);
      console.log('[Migrate] Baseline adopted:', result.adopted, 'migrations (through', result.version + ')');
    } else {
      console.log('Usage: node migrate.js [migrate|status|verify|baseline]');
    }
  } catch (err) {
    console.error('[Migrate] Error:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main();
}

module.exports = { runMigrations, getMigrationStatus, verifySchema, baselineAdopt, listMigrations, sha256File };
