// PostgreSQL everywhere: Amplify's database in the cloud, and PGlite (PostgreSQL inside Node) on a computer, in tests and in the demo.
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
    transaction: (fn) => lite.transaction((tx) => fn(wrap((sql, args) => tx.query(sql, args)))),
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
        const result = await fn(wrap((sql, args) => client.query(sql, args)));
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

/** The database that Amplify gives this environment. It signs in with short-lived AWS tokens, so there is no password to keep. */
export async function openAmplifyDb() {
  const [{ default: pg }, { createDatabaseConnector }] = await Promise.all([import('pg'), import('@aws-amplifygen3/db-js')]);
  const INT8 = 20;
  const types = { getTypeParser: (oid, format) => (oid === INT8 ? Number : pg.types.getTypeParser(oid, format)) };
  return poolDb(new pg.Pool({ ...(await createDatabaseConnector().pgConfig()), max: 2, types }));
}
