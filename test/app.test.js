import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { createUser } from '../lib/auth.js';
import { openDb } from '../lib/db.js';
import { makeStore, WEEK_MS } from '../lib/store.js';
import { createApp } from '../server.js';

const PASSWORD = 'test-password-1';
const sample = (f) => readFileSync(new URL(`../samples/${f}`, import.meta.url));
let db, server, base, operator, staff, a, b;

const call = (path, { cookie = '', origin = base, ...o } = {}) =>
  fetch(base + path, { redirect: 'manual', ...o, headers: { cookie, ...(origin && { origin }), ...o.headers } });
const post = (path, fields, cookie, extra) => call(path, { method: 'POST', body: new URLSearchParams(fields), cookie, ...extra });
const signIn = async (email) => (await post('/login', { email, password: PASSWORD })).headers.get('set-cookie').split(';')[0];
const uploadFile = (id, content, cookie) => {
  const body = new FormData();
  body.set('file', new Blob([content]), 'stock.csv');
  return call(`/portal/${id}/updates`, { method: 'POST', body, cookie });
};
const details = (over = {}) => {
  const body = new FormData();
  Object.entries({ type: 'hospital', name: 'Alpha', licence_nos: 'L1', holder: 'H', address: 'Addr', pharmacist_name: 'P', pharmacist_reg: 'R', phone: '9000000000', ...over })
    .forEach(([k, v]) => body.set(k, v));
  body.set('photo', new Blob([sample('placeholder-photo.png')]), 'p.png');
  return body;
};

before(async () => {
  db = await openDb();
  await createUser(db, { email: 'op@test.example', name: 'Op', password: PASSWORD, role: 'operator' });
  const store = makeStore(db);
  a = await store.create({ name: 'Alpha', type: 'hospital' });
  b = await store.create({ name: 'Alpha', type: 'retail' });
  await createUser(db, { email: 'staff@test.example', name: 'Staff', password: PASSWORD, role: 'pharmacy', pharmacyId: a });
  server = await new Promise((ok) => { const s = createApp({ db, baseUrl: 'https://pharmacy.example' }).listen(0, () => ok(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
  operator = await signIn('op@test.example');
  staff = await signIn('staff@test.example');
});
after(() => server.close());

test('two pharmacies with one name get different addresses', async () => {
  assert.equal((await call('/p/alpha')).status, 200);
  assert.equal((await call('/p/alpha-2')).status, 200);
});

test('publishing needs the details, then puts stock and prices on the page and API', async () => {
  const draft = (await uploadFile(a, sample('stock-week-1.csv'), staff)).headers.get('location');
  const early = await post(`${draft}/publish`, { approved_by: 'P', confirm: '1' }, staff);
  assert.equal(early.status, 400);
  assert.match(await early.text(), /pharmacist photo/);

  assert.equal((await call(`/portal/${a}/details`, { method: 'POST', body: details(), cookie: staff })).status, 302);
  assert.equal((await post(`${draft}/publish`, { approved_by: 'P' }, staff)).status, 400);
  assert.equal((await post(`${draft}/publish`, { approved_by: 'P', confirm: '1' }, staff)).status, 302);
  assert.equal((await post(`${draft}/publish`, { approved_by: 'P', confirm: '1' }, staff)).status, 400);

  const page = await (await call('/p/alpha/stock?q=ceftriaxone')).text();
  assert.match(page, /Demo Ceftriaxone/);
  assert.match(page, /Purchase price \(PTR\)/);
  const api = await (await call('/api/v1/pharmacies/alpha/stock')).json();
  assert.equal(api.total, 34);
  assert.equal(api.items.every((i) => i.ptr && i.ptc), true);
  assert.match(await (await call(`${draft}/list.csv`, { cookie: staff })).text(), /Demo Ceftriaxone/);
});

test('a file with errors cannot be published and the live list stays', async () => {
  const draft = (await uploadFile(a, sample('stock-with-errors.csv'), staff)).headers.get('location');
  assert.match(await (await call(draft, { cookie: staff })).text(), /above MRP/);
  assert.equal((await post(`${draft}/publish`, { approved_by: 'P', confirm: '1' }, staff)).status, 400);
  assert.equal((await (await call('/api/v1/pharmacies/alpha/stock')).json()).total, 34);
});

test('a medical store does not leak purchase prices unless it chooses to', async () => {
  await call(`/portal/${b}/details`, { method: 'POST', body: details({ type: 'retail' }), cookie: operator });
  const go = async () => {
    const draft = (await uploadFile(b, sample('stock-week-1.csv'), operator)).headers.get('location');
    await post(`${draft}/publish`, { approved_by: 'P', confirm: '1' }, operator);
    return (await (await call('/api/v1/pharmacies/alpha-2/stock')).json()).items[0];
  };
  assert.equal('ptr' in (await go()), false);
  assert.equal((await db.one(`SELECT COUNT(ptr) AS n FROM items i JOIN updates u ON u.id = i.update_id WHERE u.pharmacy_id = ?`, b)).n, 0);
  await call(`/portal/${b}/details`, { method: 'POST', body: details({ type: 'retail', show_prices: '1' }), cookie: operator });
  assert.ok((await go()).ptr);
});

test('pharmacy staff cannot reach another pharmacy or operator actions', async () => {
  const other = (await db.one('SELECT id FROM updates WHERE pharmacy_id = ?', b)).id;
  for (const path of [`/portal/${b}`, `/portal/${b}/details`, `/portal/${a}/updates/${other}/list.csv`]) {
    assert.equal((await call(path, { cookie: staff })).status, 404, path);
  }
  assert.equal((await post('/portal/pharmacies', { name: 'X' }, staff)).status, 404);
  assert.equal((await post(`/portal/${b}/staff`, { name: 'X', email: 'x@y.zz', password: PASSWORD }, staff)).status, 404);
  assert.equal((await post(`/portal/${a}/approve`, {}, staff)).status, 404);
  assert.equal((await call(`/portal/${a}`)).headers.get('location'), '/login');
});

test('a shop website shows selling prices but never purchase prices, and guards restricted medicines', async () => {
  const store = makeStore(db);
  const id = await store.create({ name: 'Corner Store', type: 'retail' });
  await call(`/portal/${id}/details`, { method: 'POST', body: details({ type: 'retail', name: 'Corner Store' }), cookie: operator });
  const site = (over) => {
    const body = new FormData();
    Object.entries({ site_on: '1', theme: 'blue', areas: '<b>Area</b>', delivery: 'Same day', ...over }).forEach(([k, v]) => body.set(k, v));
    return call(`/portal/${id}/website`, { method: 'POST', body, cookie: operator });
  };
  assert.equal((await site({ orders_on: '1', whatsapp: '123' })).status, 400);
  assert.equal((await site({})).status, 302);
  const draft = (await uploadFile(id, sample('shop-stock.csv'), operator)).headers.get('location');
  await post(`${draft}/publish`, { approved_by: 'P', confirm: '1' }, operator);
  assert.equal((await db.one('SELECT COUNT(ptr) AS n FROM items i JOIN updates u ON u.id = i.update_id WHERE u.pharmacy_id = ?', id)).n, 0);

  const page = async (path) => (await call(`/p/corner-store${path}`)).text();
  assert.doesNotMatch(await page('/medicines'), /data-add/);
  assert.equal((await call('/p/corner-store/list')).status, 404);
  await site({ orders_on: '1', whatsapp: '98765 43210' });
  const home = await page('');
  assert.match(home, /&#60;b&#62;Area/);
  assert.doesNotMatch(home, /class="badge (rx|counter)"/);
  assert.match(await page('/medicines?q=metformin'), /data-rx="1"/);
  for (const q of ['alprazolam', 'cefixime']) assert.doesNotMatch(await page(`/medicines?q=${q}`), /data-add/);
  assert.match(await page('/stock'), /Drug licence no/);

  const key = (await store.products(id)).find((m) => /Metformin/.test(m.brand)).key;
  await post(`/portal/${id}/rules`, { key_0: key, category_0: 'diabetes', rule_0: 'counter' }, operator);
  assert.doesNotMatch(await page('/medicines?q=metformin'), /data-add/);
  assert.match(await page(`/medicine/${key}`), /cannot be ordered online/);
  assert.equal((await call(`/portal/${id}/website`, { cookie: staff })).status, 404);
});

test('a customer order uses the shop list, reaches only that shop, and needs a prescription check', async () => {
  const store = makeStore(db);
  const p = await store.bySlug('corner-store');
  const find = async (re) => (await store.products(p.id)).find((m) => re.test(m.brand)).key;
  const order = (lines, over = {}) => post('/p/corner-store/order', { name: '<i>Asha</i>', phone: '+91 91234 56780', lines: JSON.stringify(lines), ...over });
  await post(`/portal/${p.id}/rules`, { key_0: await find(/Metformin/), category_0: 'diabetes', rule_0: 'rx' }, operator);
  const good = [{ key: await find(/Metformin/), n: 2, price: 1, name: 'fake' }, { key: await find(/ORS/), n: 1 }];
  assert.equal((await order(good, { phone: '12' })).status, 400);
  assert.equal((await order([{ key: await find(/Alprazolam/), n: 1 }])).status, 400);
  assert.equal((await order([null, { key: 'x', n: 1 }])).status, 400);
  assert.equal((await order(good, {}, '')).status, 303);
  const o = (await store.orders(p.id, true))[0];
  assert.equal(o.phone, '9123456780');
  assert.match(JSON.parse(o.lines)[0].name, /Metformin/);
  assert.ok(JSON.parse(o.lines)[0].price > 1);

  const track = `/p/corner-store/order/${o.token}`;
  const customer = await (await call(track)).text();
  assert.match(customer, /Waiting for the shop/);
  assert.doesNotMatch(customer, /9123456780|Asha/);
  assert.equal((await call(track.replace('corner-store', 'alpha'))).status, 404);
  const path = `/portal/${p.id}/orders/${o.id}`;
  assert.equal((await call(path, { cookie: staff })).status, 404);
  assert.equal((await call(`/portal/${a}/orders/${o.id}`, { cookie: staff })).status, 404);
  assert.match(await (await call(path, { cookie: operator })).text(), /&#60;i&#62;Asha/);
  assert.equal((await post(path, { status: 'confirmed' }, operator)).status, 400);
  assert.equal((await post(path, { status: 'confirmed', rx: '1', reply: 'Ready at 5 pm' }, operator)).status, 302);
  assert.match(await (await call(track)).text(), /Ready at 5 pm/);

  await db.run('UPDATE orders SET updated_at = 0 WHERE id = ?', o.id);
  assert.equal((await store.clearOldOrders()), 1);
});

test('single changes collect until published, and go through the same checks', async () => {
  const store = makeStore(db);
  const p = await store.bySlug('corner-store');
  const before = await store.latest(p.id);
  const rows = await store.workingRows(p.id);
  const row = rows.findIndex((r) => /ORS/.test(r.brand));
  const base = `/portal/${p.id}/medicines`;
  const same = { ...Object.fromEntries(['brand', 'generic', 'manufacturer', 'pack', 'mrp'].map((k) => [k, rows[row][k]])), was: rows[row].brand, category: 'digestion', rule: 'open' };
  assert.equal((await post(`${base}/${row}`, { ...same, qty: '5', ptc: '999' }, operator)).status, 400);
  assert.equal((await post(`${base}/${row}`, { ...same, was: 'Other', qty: '5', ptc: '20' }, operator)).status, 400);
  assert.equal((await post(`${base}/${row}`, { ...same, qty: '5', ptc: '20' }, operator)).status, 302);
  assert.equal((await post(`${base}/new`, { brand: '=New, "one"', pack: '1', qty: '3', ptc: '', mrp: '', generic: '', manufacturer: '', category: 'other', rule: 'ask' }, operator)).status, 302);
  assert.equal((await store.latest(p.id)).id, before.id);
  const edit = await store.openEdit(p.id);
  assert.equal((await post(`/portal/${p.id}/updates/${edit.id}/publish`, { approved_by: 'P', confirm: '1' }, operator)).status, 302);
  const now = await store.products(p.id);
  assert.equal(now.find((m) => /ORS/.test(m.brand)).price, 2000);
  assert.ok(now.some((m) => m.brand === '=New, "one"'));
  assert.equal(now.length, rows.length + 1);
  assert.equal((await store.items(before.id)).length, before.item_count);
  assert.equal((await store.openEdit(p.id)), undefined);
});

test('a pharmacy can register, but is public only after approval', async () => {
  const fields = { pharmacy: 'Fresh Chemist', name: 'Ravi', email: 'ravi@test.example', type: 'retail', password: PASSWORD };
  assert.equal((await post('/register', { ...fields, password: 'short' })).status, 400);
  assert.equal((await makeStore(db).bySlug('fresh-chemist')), undefined);
  const res = await post('/register', fields);
  assert.equal(res.status, 302);
  assert.equal((await post('/register', fields)).status, 400);
  const own = res.headers.get('set-cookie').split(';')[0];
  const { id } = await makeStore(db).bySlug('fresh-chemist');
  for (const path of ['', '/stock', '/medicines', '/poster']) assert.equal((await call(`/p/fresh-chemist${path}`)).status, 404, path);
  assert.equal((await call('/api/v1/pharmacies/fresh-chemist')).status, 404);
  assert.equal((await call('/p/fresh-chemist', { cookie: own })).status, 200);
  assert.equal((await call('/p/fresh-chemist', { cookie: staff })).status, 404);
  for (const path of ['', '/orders', '/medicines', '/medicines/new', '/upload', '/website', '/details', '/staff', '/rules']) assert.equal((await call(`/portal/${id}${path}`, { cookie: own })).status, 200, path);
  assert.equal((await post(`/portal/${id}/approve`, {}, own)).status, 404);
  await post(`/portal/${id}/approve`, {}, operator);
  assert.equal((await call('/p/fresh-chemist')).status, 200);
});

test('a login can be removed or change its password, which ends other sessions', async () => {
  await post(`/portal/${a}/staff`, { name: 'Two', email: 'two@test.example', password: PASSWORD }, staff);
  const two = await signIn('two@test.example');
  const other = await signIn('two@test.example');
  assert.equal((await post('/portal/account', { current: 'wrong', password: 'another-pass-1' }, two)).status, 400);
  assert.equal((await post('/portal/account', { current: PASSWORD, password: 'another-pass-1' }, two)).status, 200);
  assert.equal((await call(`/portal/${a}`, { cookie: other })).headers.get('location'), '/login');
  const member = (await makeStore(db).staff(a)).find((s) => s.email === 'two@test.example');
  assert.equal((await post(`/portal/${b}/staff/${member.id}/remove`, {}, operator)).status, 404);
  assert.equal((await post(`/portal/${a}/staff/${member.id}/remove`, {}, staff)).status, 302);
  assert.equal((await makeStore(db).staff(a)).length, 1);
});

test('forms from other sites are refused', async () => {
  for (const origin of ['https://evil.example', '', 'null']) {
    assert.equal((await post('/portal/pharmacies', { name: 'X' }, operator, { origin })).status, 403);
  }
});

test('the API key only creates an update to review', async () => {
  const page = await (await post(`/portal/${a}/api-key`, {}, staff)).text();
  const key = /ph_[a-f0-9]{48}/.exec(page)[0];
  const push = (k) => call('/api/v1/stock', { method: 'POST', origin: '', headers: { authorization: `Bearer ${k}` }, body: sample('stock-week-2.csv') });
  assert.equal((await push('ph_wrong')).status, 401);
  const res = await push(key);
  assert.equal(res.status, 202);
  assert.deepEqual((await res.json()).errors, []);
  assert.equal((await (await call('/api/v1/pharmacies/alpha/stock')).json()).total, 34);
});

test('text from pharmacies and files is escaped', async () => {
  await call(`/portal/${b}/details`, { method: 'POST', body: details({ type: 'retail', name: '<script>x</script>' }), cookie: operator });
  assert.doesNotMatch(await (await call('/p/alpha-2')).text(), /<script>x/);
});

test('a list older than seven days is marked late', async () => {
  await db.run(`UPDATE updates SET published_at = ? WHERE status = 'published' AND pharmacy_id = ?`, Date.now() - WEEK_MS - 1000, a);
  assert.match(await (await call('/p/alpha/stock')).text(), /more than 7 days old/);
  assert.match(await (await call('/p/alpha/stock?lang=hi')).text(), /7 दिन से अधिक/);
  assert.match(await (await call('/portal', { cookie: operator })).text(), /Update late/);
});

test('the QR poster points at the public address', async () => {
  const page = await (await call('/p/alpha/poster')).text();
  assert.match(page, /pharmacy\.example\/p\/alpha/);
  assert.match(page, /<svg/);
});

test('repeated wrong passwords are slowed down', async () => {
  let last;
  for (let i = 0; i < 11; i++) last = await post('/login', { email: 'op@test.example', password: 'wrong' });
  assert.equal(last.status, 429);
});
