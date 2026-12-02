import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { randomBytes } from 'node:crypto'
import { requireDatabaseUrl, runMigrations } from './migrate.js'

test('requires a real database URL', () => {
  assert.throws(() => requireDatabaseUrl({}), /DATABASE_URL is required/)
  assert.throws(() => requireDatabaseUrl({ DATABASE_URL: 'postgresql://lifelink_app:CHANGE_ME@localhost/lifelink' }), /placeholder/)
})

test('applies numbered migrations and records them', async () => {
  const databaseUrl = process.env.TEST_DATABASE_URL
  if (!databaseUrl) throw new Error('TEST_DATABASE_URL is required')
  const admin = new pg.Pool({ connectionString: databaseUrl })
  const dbName = `lifelink_migration_${randomBytes(6).toString('hex')}`
  await admin.query(`CREATE DATABASE ${dbName}`)
  await admin.end()

  const url = new URL(databaseUrl)
  url.pathname = `/${dbName}`
  await runMigrations(url.toString())

  const verification = new pg.Pool({ connectionString: url.toString() })
  const tables = await verification.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema='public' AND table_name IN ('schema_migrations','donor_responses')
  `)
  assert.equal(tables.rows.length, 2)
  await verification.query('DROP TABLE IF EXISTS donor_responses CASCADE')
  await verification.end()

  const cleanup = new pg.Pool({ connectionString: databaseUrl })
  await cleanup.query(`DROP DATABASE ${dbName} WITH (FORCE)`)
  await cleanup.end()
})
