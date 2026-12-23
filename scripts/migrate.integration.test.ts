import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Client } from 'pg';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from './migrate';

const SERVER_URL = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/postgres';
const DATABASE = 'migrate_test';
const databaseUrl = Object.assign(new URL(SERVER_URL), { pathname: `/${DATABASE}` }).toString();

let dir: string;

async function query(text: string, url = databaseUrl): Promise<Record<string, unknown>[]> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(text)).rows;
  } finally {
    await client.end();
  }
}

const add = (name: string, sql: string): void => writeFileSync(join(dir, name), sql);
const appliedNames = async (): Promise<unknown[]> =>
  (await query('SELECT name FROM schema_migrations ORDER BY name')).map((row) => row.name);

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'migrations-'));
  await query(`DROP DATABASE IF EXISTS ${DATABASE}`, SERVER_URL);
  await query(`CREATE DATABASE ${DATABASE}`, SERVER_URL);
});

afterEach(async () => {
  rmSync(dir, { recursive: true });
  await query(`DROP DATABASE IF EXISTS ${DATABASE}`, SERVER_URL);
});

describe('migrate', () => {
  it('applies each migration once, in name order', async () => {
    add('002_rename.sql', "UPDATE venues SET name = 'The Aggie Theatre'");
    add('001_create.sql', "CREATE TABLE venues (name TEXT); INSERT INTO venues VALUES ('Aggie')");
    add('notes.md', 'not a migration');
    expect(await migrate(databaseUrl, dir)).toEqual(['001_create.sql', '002_rename.sql']);
    expect(await migrate(databaseUrl, dir)).toEqual([]);

    add('003_add.sql', "INSERT INTO venues VALUES ('The HUB')");
    expect(await migrate(databaseUrl, dir)).toEqual(['003_add.sql']);
    expect(await query('SELECT name FROM venues ORDER BY name')).toEqual([
      { name: 'The Aggie Theatre' },
      { name: 'The HUB' },
    ]);
  });

  it('applies nothing when one migration fails, and says which', async () => {
    add('001_create.sql', 'CREATE TABLE venues (name TEXT)');
    await migrate(databaseUrl, dir);

    add('002_good.sql', "INSERT INTO venues VALUES ('The HUB')");
    add('003_bad.sql', "INSERT INTO venues VALUES ('Half done'); INSERT INTO nowhere VALUES (1)");
    await expect(migrate(databaseUrl, dir)).rejects.toThrow('Migration 003_bad.sql failed: relation "nowhere"');

    expect(await query('SELECT * FROM venues')).toEqual([]);
    expect(await appliedNames()).toEqual(['001_create.sql']);
  });

  it('applies a migration once when two builds run together', async () => {
    add('001_create.sql', 'SELECT pg_sleep(0.2); CREATE TABLE venues (name TEXT)');
    const runs = await Promise.all([migrate(databaseUrl, dir), migrate(databaseUrl, dir)]);
    expect(runs.flat()).toEqual(['001_create.sql']);
  });

  it('leaves a database that already has the initial schema as it was', async () => {
    await migrate(databaseUrl);
    await query(
      "INSERT INTO events (google_event_id, title, date, time) VALUES ('a', 'Show', '2026-08-15', '7:00 PM')"
    );
    await query('DROP TABLE schema_migrations');

    await migrate(databaseUrl);
    expect(await query('SELECT title FROM events')).toEqual([{ title: 'Show' }]);
  });
});

describe('the Vercel build step', () => {
  const run = (env: Record<string, string>) =>
    promisify(execFile)(process.execPath, [resolve(__dirname, 'migrate.js')], {
      env: { ...env, NODE_ENV: 'test', DATABASE_URL: databaseUrl },
    });
  const tables = () => query("SELECT 1 FROM pg_tables WHERE schemaname = 'public'");

  it('migrates in a production build of main', async () => {
    const { stdout } = await run({ VERCEL_ENV: 'production', VERCEL_GIT_COMMIT_REF: 'main' });
    expect(stdout).toContain('Migrations applied: 001_initial_schema.sql');
    expect(await appliedNames()).toContain('001_initial_schema.sql');
  });

  it.each([
    ['a preview build', 'preview', 'main'],
    ['an unmerged branch promoted to production', 'production', 'feature/x'],
  ])('leaves the database alone in %s', async (_, VERCEL_ENV, VERCEL_GIT_COMMIT_REF) => {
    const { stdout } = await run({ VERCEL_ENV, VERCEL_GIT_COMMIT_REF });
    expect(stdout).toContain(`Migrations skipped: this is a ${VERCEL_ENV} build of ${VERCEL_GIT_COMMIT_REF}`);
    expect(await tables()).toEqual([]);
  });

  it('fails the build when it cannot tell which kind it is', async () => {
    await expect(run({})).rejects.toThrow('VERCEL_ENV is not set');
    expect(await tables()).toEqual([]);
  });
});
