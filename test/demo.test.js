import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

let server, base, port;
before(async () => {
  process.env.VERCEL = '1';
  process.env.VERCEL_PROJECT_PRODUCTION_URL = 'demo.example';
  const { default: app } = await import('../server.js');
  server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  ({ port } = server.address());
  base = `http://127.0.0.1:${port}`;
});
after(() => { server.close(); delete process.env.VERCEL; });

const get = (path, cookie = '') => fetch(base + path, { redirect: 'manual', headers: { cookie } });
const post = (path, fields, cookie = '') => fetch(base + path, { method: 'POST', redirect: 'manual', headers: { cookie, origin: base }, body: new URLSearchParams(fields) });
const signIn = async (email) => (await post('/login', { email, password: 'demo-pharmacy' })).headers.get('set-cookie').split(';')[0];

test('the Vercel demo opens every side of the product without a database file', async () => {
  for (const path of ['/', '/p/demo-medical-store', '/p/demo-medical-store/medicines', '/p/demo-hospital-pharmacy/stock', '/static/shop.css', '/healthz']) assert.equal((await get(path)).status, 200, path);
  assert.match(await (await get('/p/demo-medical-store')).text(), /made-up shops/);
  const op = await signIn('operator@demo.example');
  assert.equal((await get('/portal', op)).status, 200);
  await post('/logout', {}, op);
  assert.equal((await get('/portal', op)).status, 200, 'one visitor signing out does not sign out the others');
});

test('the demo refuses anything that could lock others out, hold details or reach other servers', async () => {
  const op = await signIn('operator@demo.example');
  for (const path of ['/portal/account', '/portal/pharmacies', '/portal/3/staff', '/portal/3/staff/2/password', '/portal/3/domain', '/portal/3/domain/check', '/portal/3/api-key']) assert.equal((await post(path, {}, op)).status, 403, path);
  assert.equal((await get('/register')).status, 404);
  const body = new FormData();
  body.set('shop_photo', new Blob(['x']), 'a.png');
  assert.equal((await fetch(`${base}/portal/3/website`, { method: 'POST', headers: { cookie: op, origin: base }, body })).status, 400);
});

test('the demo does not keep what a customer types', async () => {
  const list = await (await get('/api/v1/pharmacies/demo-medical-store/stock')).json();
  assert.ok(list);
  const page = await (await get('/p/demo-medical-store/medicines?q=ORS')).text();
  const key = /data-add="([^"]+)"/.exec(page)?.[1];
  assert.ok(key);
  const res = await post('/p/demo-medical-store/order', { name: 'Real Person', phone: '9123456780', address: 'Real Street', note: 'Real note', lines: JSON.stringify([{ key, n: 1 }]) });
  assert.equal(res.status, 303);
  const staff = await signIn('pharmacy@demo.example');
  const orders = await (await get('/portal/3/orders', staff)).text();
  assert.match(orders, /Demo customer/);
  assert.doesNotMatch(orders, /Real Person|9123456780/);
});
