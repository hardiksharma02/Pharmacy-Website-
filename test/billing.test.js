import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { addMonths, dueState, isDate, nextPaidUntil, planState } from '../lib/billing.js';
import { createUser } from '../lib/auth.js';
import { openDb } from '../lib/db.js';
import { cleanDomain } from '../lib/domains.js';
import { makeStore } from '../lib/store.js';
import { createApp } from '../server.js';

const PASSWORD = 'test-password-1';
let db, store, server, port, operator, staff, a, b;
let answer = async () => { throw new Error('unreachable'); };

/** node's fetch cannot set Host, and these tests are about Host. */
const call = (path, { host = 'main.example', cookie = '', fields, origin = `https://${host}` } = {}) => new Promise((ok, no) => {
  const body = fields && new URLSearchParams(fields).toString();
  const req = http.request({ port, path, method: body == null ? 'GET' : 'POST', headers: { host, cookie, ...(body != null && { origin, 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body) }) } }, (res) => {
    let text = '';
    res.setEncoding('utf8').on('data', (d) => { text += d; }).on('end', () => ok({ status: res.statusCode, text, to: res.headers.location, cookie: res.headers['set-cookie']?.[0].split(';')[0] }));
  });
  req.on('error', no).end(body);
});
const at = (id, path = '') => `/portal/${id}${path}`;

before(async () => {
  db = await openDb();
  store = makeStore(db);
  a = await store.create({ name: 'Alpha', type: 'retail' });
  b = await store.create({ name: 'Beta', type: 'retail' });
  await createUser(db, { email: 'op@test.example', name: 'Op', password: PASSWORD, role: 'operator' });
  await createUser(db, { email: 'staff@test.example', name: 'Staff', password: PASSWORD, role: 'pharmacy', pharmacyId: a });
  server = await new Promise((ok) => { const s = createApp({ db, baseUrl: 'https://main.example', fetcher: (...x) => answer(...x) }).listen(0, '127.0.0.1', () => ok(s)); });
  port = server.address().port;
  operator = (await call('/login', { fields: { email: 'op@test.example', password: PASSWORD } })).cookie;
  staff = (await call('/login', { fields: { email: 'staff@test.example', password: PASSWORD } })).cookie;
});
after(() => server.close());

test('renewal dates handle short months, early and late payment', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
  assert.equal(addMonths('2026-12-28', 1), '2027-01-28');
  assert.equal(nextPaidUntil('2027-03-01', '2027-02-10', 12), '2028-03-01');
  assert.equal(nextPaidUntil('2027-01-01', '2027-02-10', 12), '2028-02-10');
  assert.equal(nextPaidUntil(null, '2027-02-10', 1), '2027-03-10');
  assert.deepEqual(['2027-01-09', '2027-01-10', '2027-02-09', '2027-02-10', null].map((d) => dueState(d, '2027-01-10')), ['late', 'soon', 'soon', 'ok', 'none']);
  assert.equal(planState({ paid_until: '2027-01-30', plan_months: 1 }, '2027-01-10'), 'ok');
  assert.equal(planState({ paid_until: '2027-01-30', plan_months: 12 }, '2027-01-10'), 'soon');
  assert.equal(isDate('2027-02-30'), false);
});

test('domains are cleaned and bad ones refused', () => {
  assert.equal(cleanDomain(' https://WWW.Sharma-Medical.in/home '), 'sharma-medical.in');
  assert.equal(cleanDomain(''), '');
  for (const bad of ['localhost', '10.0.0.1', 'a b.in', 'x.in:80', '-a.in']) assert.throws(() => cleanDomain(bad), undefined, bad);
});

test('a payment extends the plan and later price changes leave it alone', async () => {
  const plan = (await store.plans()).find((p) => p.name === 'Own domain');
  assert.equal((await call(at(a, '/payments'), { cookie: operator, fields: { amount: '3499', paid_on: '2026-12-01' } })).status, 400);
  await call(at(a, '/billing'), { cookie: operator, fields: { plan: plan.id, paid_until: '' } });
  assert.equal((await call(at(a, '/payments'), { cookie: operator, fields: { amount: '₹3,499', paid_on: '2020-12-01', note: 'UPI' } })).status, 302);
  assert.equal((await store.byId(a)).paid_until, '2021-12-01');
  assert.equal((await call(at(a, '/payments'), { cookie: operator, fields: { amount: '1', paid_on: '2999-01-01' } })).status, 400);
  await call('/portal/plans', { cookie: operator, fields: { id: plan.id, name: 'Own domain', price: '4000', months: '12', active: '1' } });
  assert.equal((await store.payments(a))[0].amount, 349900);
  assert.equal((await store.byId(a)).plan_price, 400000);
  const due = await call('/portal?show=due', { cookie: operator });
  assert.match(due.text, /Alpha/);
  assert.doesNotMatch(due.text, /Beta/);
});

test('pharmacy staff cannot reach plans, payments, domains or approval', async () => {
  assert.equal((await call('/portal/plans', { cookie: staff })).status, 404);
  assert.equal((await call(at(a, '/billing'), { cookie: staff })).status, 404);
  for (const path of ['/billing', '/payments', '/domain', '/domain/check', '/pause', '/approve']) assert.equal((await call(at(a, path), { cookie: staff, fields: { x: '1' } })).status, 404, path);
});

test('a domain is switched on only after it reaches this shop, then serves only this shop', async () => {
  const save = (id, domain) => call(at(id, '/domain'), { cookie: operator, fields: { domain, renews: '2027-05-01' } });
  assert.equal((await save(a, 'main.example')).status, 400);
  assert.equal((await save(a, 'www.alpha.example')).status, 302);
  assert.equal((await save(b, 'alpha.example')).status, 400);
  const check = () => call(at(a, '/domain/check'), { cookie: operator, fields: {} });
  assert.equal((await check()).status, 400);
  answer = async () => new Response('pharmacy:beta');
  assert.equal((await check()).status, 400);
  assert.equal((await call('/p/alpha')).status, 200);
  answer = async (url) => { const u = new URL(url); const r = await call(u.pathname, { host: u.host }); return new Response(r.text, { status: r.status }); };
  assert.equal((await check()).status, 302);

  assert.equal((await call('/p/alpha/medicines?q=x')).to, 'https://alpha.example/medicines?q=x');
  assert.equal((await call('/p/alpha/poster')).status, 200);
  const own = (path, more) => call(path, { host: 'alpha.example', ...more });
  const home = await own('/');
  assert.equal(home.status, 200);
  assert.doesNotMatch(home.text, /\/p\/alpha/);
  assert.match(home.text, /href="\/medicines"/);
  assert.equal((await own('/medicines')).status, 200);
  assert.equal((await own('/stock')).status, 200);
  assert.equal((await own('/static/shop.css')).status, 200);
  for (const path of ['/p/beta', '/p/alpha', '//p/beta', '/%70/beta', '/api/v1/pharmacies/beta']) assert.equal((await own(path)).status, 404, path);
  assert.equal((await own('/portal')).to, 'https://main.example/login');
  assert.equal((await call('/medicines', { host: 'www.alpha.example' })).to, 'https://alpha.example/medicines');
  assert.equal((await own('/order', { fields: { name: 'x' }, origin: 'https://beta.example' })).status, 403);

  await call(at(a, '/pause'), { cookie: operator, fields: {} });
  assert.equal((await own('/')).status, 404);
  await call(at(a, '/approve'), { cookie: operator, fields: {} });
  await save(a, 'new.example');
  assert.equal((await store.byId(a)).domain_ok, 0);
  assert.equal((await call('/p/alpha')).status, 200);
});

test('an order on an own domain keeps its address', async () => {
  await db.run("UPDATE pharmacies SET domain = 'alpha.example', domain_ok = 1, orders_on = 1 WHERE id = ?", a);
  const u = (await db.one("INSERT INTO updates (pharmacy_id,status,source,filename,raw,sha256,created_at,created_by,published_at,item_count) VALUES (?,'published','upload','f','','',1,'x',1,1) RETURNING id", a)).id;
  await db.run("INSERT INTO items (update_id,brand,generic,manufacturer,pack,qty,mrp) VALUES (?,'ORS','ORS sachet','','',5,100)", u);
  const res = await call('/order', { host: 'alpha.example', fields: { name: 'A', phone: '9123456780', lines: JSON.stringify([{ key: (await store.products(a))[0].key, n: 1 }]) } });
  assert.equal(res.status, 303);
  assert.match(res.to, /^\/order\/[a-f0-9]{32}\?placed=1$/);
  assert.equal((await call(res.to, { host: 'alpha.example' })).status, 200);
});

test('certificates are allowed only for domains in use', async () => {
  const ask = async (d) => (await call(`/domain-allowed?domain=${d}`, { host: 'app' })).status;
  assert.deepEqual([await ask('main.example'), await ask('www.alpha.example'), await ask('stranger.example')], [200, 200, 404]);
});
