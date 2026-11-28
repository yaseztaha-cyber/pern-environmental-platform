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
    throw new Error('Could not acquire migration lock — another migration may be running');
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
    await ensureRegistry(client);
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
    const { rows } = await client.query(`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name
    `);
    return rows.map(r => r.table_name);
  } finally {
    client.release();
  }
}

async function baselineAdopt(pool) {
  const client = await pool.connect();
  let lockAcquired = false;
  try {
    await acquireLock(client);
    lockAcquired = true;
    await ensureRegistry(client);

    // Check if any migrations are already applied
    const { rows } = await client.query('SELECT COUNT(*) as count FROM schema_migrations');
    if (parseInt(rows[0].count) > 0) {
      throw new Error('Baseline already adopted — schema_migrations has entries');
    }

    // Record all existing migrations as applied (baseline adoption)
    const migrations = listMigrations();
    for (const m of migrations) {
      await client.query(
        'INSERT INTO schema_migrations (version, name, checksum, execution_ms) VALUES ($1, $2, $3, $4)',
        [m.version, m.name, m.checksum, 0]
      );
    }
    console.log(`[Migrate] Baseline adopted: ${migrations.length} migrations recorded`);
    return { adopted: migrations.length };
  } finally {
    if (lockAcquired) await releaseLock(client);
    client.release();
  }
}

// CLI interface
async function main() {
  const command = process.argv[2] || 'status';
  const connectionString = process.env.DATABASE_URL || 'postgresql://pern:pern_secret@localhost:5432/pern_db';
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
      const tables = await verifySchema(pool);
      console.log('[Migrate] Tables in database:', tables.length);
      tables.forEach(t => console.log('  ' + t));
    } else if (command === 'baseline') {
      const result = await baselineAdopt(pool);
      console.log('[Migrate] Baseline adopted:', result.adopted, 'migrations');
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
