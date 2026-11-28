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

async function baselineAdopt(pool, version, confirmExisting) {
  if (!version) throw new Error('Baseline version is required (e.g., --version=0001)');
  if (!confirmExisting) throw new Error('Must confirm existing schema with --confirm-existing-schema flag');

  const client = await pool.connect();
  let lockAcquired = false;
  try {
    await acquireLock(client);
    lockAcquired = true;
    await ensureRegistry(client);

    const { rows } = await client.query('SELECT COUNT(*) as count FROM schema_migrations');
    if (parseInt(rows[0].count) > 0) {
      throw new Error('Baseline already adopted — schema_migrations has entries');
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
