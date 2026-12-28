import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createUser } from '../lib/auth.js';
import { openDb } from '../lib/db.js';
import { sampleShop } from '../lib/demo.js';
import { makeStore } from '../lib/store.js';

test('the sample shop is added once and removed without touching a real shop', async (t) => {
  const db = await openDb();
  t.after(() => db.close());
  const store = makeStore(db);
  const real = await store.create({ name: 'Real Shop', type: 'retail' });
  await createUser(db, { email: 'real@example.com', name: 'Real', password: 'long enough 1', role: 'pharmacy', pharmacyId: real });
  await sampleShop(db, true);
  await sampleShop(db, true);
  assert.equal((await store.list()).length, 2);
  const shop = await store.bySlug('demo-medical-store');
  assert.equal(shop.live, 1);
  assert.ok((await store.products(shop.id)).length > 25);
  assert.equal((await db.all('SELECT 1 FROM orders')).length, 4);
  await createUser(db, { email: 'staff@example.com', name: 'Staff', password: 'long enough 1', role: 'pharmacy', pharmacyId: shop.id });
  await sampleShop(db, false);
  await sampleShop(db, false);
  assert.deepEqual((await store.list()).map((p) => p.name), ['Real Shop']);
  assert.equal((await db.all('SELECT 1 FROM users')).length, 1);
  for (const table of ['items', 'updates', 'products', 'orders']) assert.equal((await db.all(`SELECT 1 FROM ${table}`)).length, 0, table);
});

test('a real shop that only shares the sample name is never removed', async (t) => {
  const db = await openDb();
  t.after(() => db.close());
  await makeStore(db).create({ name: 'Demo Medical Store', type: 'retail' });
  await sampleShop(db, false);
  assert.equal((await makeStore(db).list()).length, 1);
});
