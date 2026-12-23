#!/usr/bin/env node
/**
 * Applies the files in db/migrations that a database hasn't had yet, in name
 * order. Vercel runs this before `next build` (buildCommand in vercel.json),
 * so merging a migration applies it to the live database. The integration and
 * E2E tests build their databases with it too.
 *
 * Everything runs in one transaction. If a migration fails, none of them are
 * applied, the build fails and the live site stays as it was.
 */
const { readdirSync, readFileSync } = require('fs');
const { join, resolve } = require('path');
const { Client } = require('pg');

const MIGRATIONS_DIR = resolve(__dirname, '../db/migrations');

/** Any fixed number: it makes two builds at once take turns */
const LOCK_ID = 7_254_091;

/** Returns the names of the migrations it applied */
async function migrate(connectionString, dir = MIGRATIONS_DIR) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID]);
    // A migration waiting for a busy table makes the site's own queries wait behind it, so give up early
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const { rows } = await client.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.name));
    const pending = readdirSync(dir)
      .filter((name) => name.endsWith('.sql') && !applied.has(name))
      .sort();

    for (const name of pending) {
      try {
        await client.query(readFileSync(join(dir, name), 'utf8'));
      } catch (error) {
        throw new Error(`Migration ${name} failed: ${error.message}`, { cause: error });
      }
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    }
    await client.query('COMMIT');
    return pending;
  } finally {
    // Closing the connection rolls back anything that wasn't committed
    await client.end();
  }
}

/**
 * Preview builds share the live database, so only a production build of main may
 * change it. Promoting an unmerged preview is a production build of its branch.
 */
async function migrateForVercelBuild() {
  const { VERCEL_ENV, VERCEL_GIT_COMMIT_REF, DATABASE_URL } = process.env;
  if (!VERCEL_ENV) throw new Error('VERCEL_ENV is not set, so this build may or may not be for production');
  if (VERCEL_ENV !== 'production' || VERCEL_GIT_COMMIT_REF !== 'main') {
    console.log(`Migrations skipped: this is a ${VERCEL_ENV} build of ${VERCEL_GIT_COMMIT_REF}`);
    return;
  }
  if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const applied = await migrate(DATABASE_URL);
  console.log(applied.length > 0 ? `Migrations applied: ${applied.join(', ')}` : 'Migrations: nothing new to apply');
}

if (require.main === module) {
  migrateForVercelBuild().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { migrate };
