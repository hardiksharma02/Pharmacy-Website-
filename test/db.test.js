import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createUser, login } from '../lib/auth.js';
import { MIGRATIONS, openDb } from '../lib/db.js';
import { makeStore } from '../lib/store.js';

test('every migration file is listed, named the way Amplify needs, and closed to its public data API', async () => {
  assert.deepEqual(readdirSync(new URL('../migrations', import.meta.url)).sort(), Object.keys(MIGRATIONS));
  for (const name of Object.keys(MIGRATIONS)) assert.match(name, /^\d{14}_[a-z0-9_]+\.sql$/);
  const db = await openDb();
  const open = await db.all("SELECT relname FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace AND NOT relrowsecurity AND relname <> 'applied_migrations'");
  assert.deepEqual(open, []);
  await db.close();
});

test('data in a folder is still there after a restart, and migrations run once', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pharmacy-'));
  let db = await openDb(dir);
  await makeStore(db).create({ name: 'Kept', type: 'retail' });
  await db.close();
  db = await openDb(dir);
  assert.equal((await makeStore(db).bySlug('kept')).name, 'Kept');
  assert.equal((await makeStore(db).plans()).length, 3);
  await db.close();
  rmSync(dir, { recursive: true });
});

test('a failed step undoes the whole change, and emails ignore capitals', async () => {
  const db = await openDb();
  await assert.rejects(db.transaction(async (tx) => { await makeStore(tx).create({ name: 'Half', type: 'retail' }); throw new Error('stop'); }), /stop/);
  assert.equal(await makeStore(db).bySlug('half'), undefined);
  await createUser(db, { email: 'Op@Test.example', name: 'Op', password: 'test-password-1', role: 'operator' });
  await assert.rejects(createUser(db, { email: 'op@test.EXAMPLE', name: 'Op', password: 'test-password-1', role: 'operator' }), /already has a login/);
  assert.ok(await login(db, 'OP@test.example', 'test-password-1'));
  await db.close();
});

test('create-operator can print a statement for a remote database', async () => {
  const run = spawn(process.execPath, ['scripts/create-operator.js', '--sql', 'op@test.example', "O'Neil"], { cwd: new URL('..', import.meta.url), env: { ...process.env, OPERATOR_PASSWORD: 'test-password-1' } });
  let sql = '';
  run.stdout.on('data', (d) => { sql += d; });
  await new Promise((r) => run.once('close', r));
  assert.doesNotMatch(sql, /test-password-1/);
  const db = await openDb();
  await db.run(sql);
  assert.ok(await login(db, 'op@test.example', 'test-password-1'));
  await db.close();
});
