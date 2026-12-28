// PostgreSQL everywhere: an online server or Amplify's database for real shops, and PGlite (PostgreSQL inside Node) on a computer, in tests and in the demo.
import { mkdirSync, readFileSync } from 'node:fs';

// Listed one by one so that hosts which copy only the files a server needs can see them. Amplify applies the folder by itself.
export const MIGRATIONS = {
  '20261228190000_start.sql': new URL('../migrations/20261228190000_start.sql', import.meta.url),
};

/** Queries are written with ? and get PostgreSQL's $1, $2 here. PostgreSQL text cannot hold a zero byte, so it is dropped. */
function wrap(query) {
  const all = async (sql, ...args) => {
    let n = 0;
    return (await query(sql.replace(/\?/g, () => `$${++n}`), args.map((a) => (typeof a === 'string' ? a.replaceAll('\0', '') : a)))).rows;
  };
  return { all, one: async (...a) => (await all(...a))[0], run: all };
}

/** Inside a transaction, a further one simply joins it, so everything is kept or undone together. */
function wrapTx(query) {
  const tx = { ...wrap(query), transaction: (fn) => fn(tx) };
  return tx;
}

/** The database in a folder on this computer, or in memory when no folder is given. */
export async function openDb(dir) {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) mkdirSync(dir, { recursive: true });
  const lite = await PGlite.create(dir);
  await lite.exec('CREATE TABLE IF NOT EXISTS applied_migrations (name TEXT PRIMARY KEY)');
  const done = new Set((await lite.query('SELECT name FROM applied_migrations')).rows.map((r) => r.name));
  for (const [name, file] of Object.entries(MIGRATIONS)) {
    if (done.has(name)) continue;
    await lite.transaction(async (tx) => {
      await tx.exec(readFileSync(file, 'utf8'));
      await tx.query('INSERT INTO applied_migrations VALUES ($1)', [name]);
    });
  }
  return {
    ...wrap((sql, args) => lite.query(sql, args)),
    transaction: (fn) => lite.transaction((tx) => fn(wrapTx((sql, args) => tx.query(sql, args)))),
    close: () => lite.close(),
  };
}

/** Any PostgreSQL server, through a node-postgres pool. */
export function poolDb(pool) {
  pool.on('error', (e) => console.error('Idle database connection closed:', e.message));
  return {
    ...wrap((sql, args) => pool.query(sql, args)),
    async transaction(fn) {
      const client = await pool.connect();
      let broken;
      try {
        await client.query('BEGIN');
        const result = await fn(wrapTx((sql, args) => client.query(sql, args)));
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK').catch((err) => { broken = err; });
        throw e;
      } finally { client.release(broken); }
    },
    close: () => pool.end(),
  };
}

/** node-postgres returns 64-bit numbers as text. Every one stored here fits in a JavaScript number. */
const numbers = (pg) => ({ getTypeParser: (oid, format) => (oid === 20 ? Number : pg.types.getTypeParser(oid, format)) });

/** An online PostgreSQL server such as Neon, from its connection address. New migrations are applied here, by one copy of the app at a time. */
export async function openServerDb(connectionString) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString, max: 3, connectionTimeoutMillis: 15000, types: numbers(pg) });
  const db = poolDb(pool);
  try {
    await db.transaction(async (tx) => {
      await tx.run('SELECT pg_advisory_xact_lock(740211)');
      await tx.run('CREATE TABLE IF NOT EXISTS applied_migrations (name TEXT PRIMARY KEY)');
      const done = new Set((await tx.all('SELECT name FROM applied_migrations')).map((r) => r.name));
      // Hosts such as Neon can offer the public schema over the web. Row security without a policy keeps this table out too.
      if (!done.size) await tx.run('ALTER TABLE applied_migrations ENABLE ROW LEVEL SECURITY');
      for (const [name, file] of Object.entries(MIGRATIONS)) {
        if (done.has(name)) continue;
        await tx.run(readFileSync(file, 'utf8'));
        await tx.run('INSERT INTO applied_migrations VALUES (?)', name);
      }
    });
  } catch (e) { await pool.end(); throw e; }
  return db;
}

/** The database that Amplify gives this environment. It signs in with short-lived AWS tokens, so there is no password to keep. */
export async function openAmplifyDb() {
  const [{ default: pg }, { createDatabaseConnector }] = await Promise.all([import('pg'), import('@aws-amplifygen3/db-js')]);
  return poolDb(new pg.Pool({ ...(await createDatabaseConnector().pgConfig()), max: 2, types: numbers(pg) }));
}
