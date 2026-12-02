import pg from 'pg'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export function requireDatabaseUrl(env = process.env) {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL is required')
  if (/CHANGE_ME|change-me|replace-/i.test(env.DATABASE_URL)) {
    throw new Error('DATABASE_URL contains a placeholder password')
  }
  return env.DATABASE_URL
}

export async function runMigrations(databaseUrl = requireDatabaseUrl()) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 3 })
  const migrationDir = path.join(__dirname, 'migrations')
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `)
    const applied = await pool.query('SELECT name FROM schema_migrations')
    const appliedNames = new Set(applied.rows.map(row => row.name))
    const files = (await fs.readdir(migrationDir)).filter(file => file.endsWith('.sql')).sort()
    for (const file of files) {
      if (appliedNames.has(file)) continue
      const sql = await fs.readFile(path.join(migrationDir, file), 'utf8')
      await pool.query('BEGIN')
      try {
        await pool.query(sql)
        await pool.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file])
        await pool.query('COMMIT')
        console.log(`Applied migration ${file}`)
      } catch (error) {
        await pool.query('ROLLBACK')
        throw error
      }
    }

    if (process.env.RUN_SEEDS === 'true') {
      const seedPath = path.join(__dirname, 'seeds', 'demo.sql')
      await pool.query(await fs.readFile(seedPath, 'utf8'))
      console.log('Applied demo seed')
    }
  } finally {
    await pool.end()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations().catch(error => {
    console.error(`Migration failed: ${error.message}`)
    process.exit(1)
  })
}
