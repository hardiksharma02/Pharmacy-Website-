import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../server.js';
import { openDb } from '../lib/db.js';

async function site(t, options) {
  const db = await openDb();
  const server = createApp({ db, baseUrl: 'http://localhost', ...options }).listen(0);
  await new Promise((done) => server.once('listening', done));
  const at = `http://127.0.0.1:${server.address().port}`;
  const post = (body) => fetch(`${at}/setup`, { method: 'POST', redirect: 'manual', headers: { origin: at }, body: new URLSearchParams(body) });
  t.after(async () => { server.closeAllConnections(); server.close(); await db.close(); });
  return { db, post, get: (path, headers) => fetch(at + path, { redirect: 'manual', headers }) };
}
const admin = (n, password = 'long enough 1') => ({ name: `Admin ${n}`, email: `admin${n}@example.com`, password });

test('the setup page makes one admin and then closes', async (t) => {
  const s = await site(t, { setup: true });
  assert.equal((await s.get('/login')).headers.get('location'), '/setup');
  assert.equal((await s.get('/setup')).status, 200);
  const short = await s.post(admin(0, 'short'));
  assert.equal(short.status, 400);
  assert.match(await short.text(), /10 to 200 characters/);
  const results = await Promise.all([s.post(admin(1)), s.post(admin(2))]);
  assert.equal(results.filter((r) => r.headers.get('location') === '/portal').length, 1);
  assert.equal((await s.db.all("SELECT 1 FROM users WHERE role = 'operator'")).length, 1);
  const cookie = results.find((r) => r.headers.get('location') === '/portal').headers.get('set-cookie').split(';')[0];
  assert.equal((await s.get('/portal', { cookie })).status, 200);
  assert.equal((await s.get('/setup')).headers.get('location'), '/login');
  assert.equal((await s.post(admin(3))).headers.get('location'), '/login');
  assert.equal((await s.get('/login')).status, 200);
});

test('the setup page is closed unless it is switched on', async (t) => {
  const s = await site(t, {});
  assert.equal((await s.get('/setup')).headers.get('location'), '/login');
  assert.equal((await s.post(admin(1))).headers.get('location'), '/login');
  assert.equal((await s.db.all('SELECT 1 FROM users')).length, 0);
});
