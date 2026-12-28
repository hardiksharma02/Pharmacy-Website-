// Runs only where a PostgreSQL server is given: TEST_DATABASE_URL=postgres://... npm test. It empties that database first.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';

const url = process.env.TEST_DATABASE_URL;
const PASSWORD = 'first-password-1';
const boot = async (env) => {
  const code = "const { default: app } = await import('./server.js'); const s = app.listen(0, '127.0.0.1', () => console.log(s.address().port));";
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], { cwd: new URL('..', import.meta.url), env: { PATH: process.env.PATH, VERCEL: '1', VERCEL_PROJECT_PRODUCTION_URL: 'real.example', ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  const port = await new Promise((ok) => { child.stdout.once('data', (d) => ok(Number(d))); });
  return { base: `http://127.0.0.1:${port}`, stop: () => child.kill() };
};
const signIn = (base, password) => fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { origin: 'https://real.example' }, body: new URLSearchParams({ email: 'op@test.example', password }) });

test('a real site without its database refuses to open instead of becoming the demo', async () => {
  const site = await boot({ REAL_SITE: '1' });
  try { assert.equal((await fetch(`${site.base}/login`)).status, 503); } finally { site.stop(); }
});

test('a real site on Vercel keeps its data, has no open logins and makes the first operator once', { skip: !url }, async () => {
  const { default: pg } = await import('pg');
  const admin = new pg.Client(url);
  await admin.connect();
  await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  const env = { DATABASE_URL: url, REAL_SITE: '1', OPERATOR_EMAIL: 'op@test.example', OPERATOR_PASSWORD: PASSWORD };
  // Two copies start together on an empty database.
  const sites = await Promise.all([boot(env), boot(env)]);
  try {
    assert.deepEqual(await Promise.all(sites.map(async (s) => (await fetch(`${s.base}/healthz`)).status)), [200, 200]);
    assert.doesNotMatch(await (await fetch(`${sites[0].base}/login`)).text(), /made-up shops|demo-pharmacy/);
    const ok = await signIn(sites[0].base, PASSWORD);
    assert.equal(ok.status, 302);
    const cookie = ok.headers.get('set-cookie').split(';')[0];
    assert.match(ok.headers.get('set-cookie'), /Secure/);
    const made = await fetch(`${sites[0].base}/portal/pharmacies`, { method: 'POST', redirect: 'manual', headers: { cookie, origin: 'https://real.example' }, body: new URLSearchParams({ name: 'Kept Shop', type: 'retail' }) });
    assert.equal(made.status, 302);
    assert.equal((await fetch(`${sites[1].base}/p/kept-shop`)).status, 200);
  } finally { sites.forEach((s) => s.stop()); }
  const later = await boot({ ...env, OPERATOR_EMAIL: 'other@test.example', OPERATOR_PASSWORD: 'another-password' });
  try {
    assert.equal((await fetch(`${later.base}/p/kept-shop`)).status, 200);
    assert.equal((await admin.query("SELECT 1 FROM users WHERE role = 'operator'")).rowCount, 1);
    assert.equal((await admin.query('SELECT 1 FROM plans')).rowCount, 3);
    assert.equal((await admin.query("SELECT 1 FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace AND NOT relrowsecurity")).rowCount, 0, 'every table is closed to a public data API');
  } finally { later.stop(); await admin.end(); }
});
