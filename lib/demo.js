// Fictional pharmacies for trying the product, and the public demo that Vercel runs.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createUser, sha256 } from './auth.js';
import { openDb } from './db.js';
import { makeStore, WEEK_MS } from './store.js';

// Written out one by one so that Vercel sees which files the server needs.
const SAMPLES = {
  'placeholder-photo.png': new URL('../samples/placeholder-photo.png', import.meta.url),
  'stock-week-1.csv': new URL('../samples/stock-week-1.csv', import.meta.url),
  'stock-week-2.csv': new URL('../samples/stock-week-2.csv', import.meta.url),
  'shop-stock.csv': new URL('../samples/shop-stock.csv', import.meta.url),
};

export const DEMO_LOGINS = [
  ['pharmacy@demo.example', 'Medical store staff portal'],
  ['hospital@demo.example', 'Hospital pharmacy staff portal'],
  ['operator@demo.example', 'Your control panel'],
];
/** Open to everyone on purpose. It opens only the public demo, which holds made-up data. */
export const DEMO_PASSWORD = 'demo-pharmacy';
/** The same on every copy of the demo, so a visitor stays signed in when Vercel starts another copy. */
export const demoToken = (email) => sha256(`public demo ${email}`);

export async function seedDemo(db, password) {
  const store = makeStore(db);
  const day = WEEK_MS / 7;
  const add = async (name, type, district, weeks, file) => {
    const id = await store.create({ name, type });
    await store.saveProfile(id, {
      type, name, hospital_name: type === 'hospital' ? 'Demo Hospital' : '', licence_nos: 'DEMO-20-0001, DEMO-21-0001', holder: 'Demo Licence Holder',
      address: '1 Example Road', district, phone: '', pharmacist_name: 'Demo Pharmacist', pharmacist_reg: 'DEMO-REG-0001', show_prices: 0,
    });
    await store.savePhoto(id, readFileSync(SAMPLES['placeholder-photo.png']), 'image/png');
    for (const [n, daysAgo] of weeks.entries()) {
      const filename = file ? `${file}.csv` : `stock-week-${n + 1}.csv`;
      const text = readFileSync(SAMPLES[filename], 'utf8');
      const u = await store.addDraft(await store.byId(id), { text, filename, source: 'upload', by: 'Demo Operator' });
      await store.publish(await store.byId(id), u, { by: 'Demo Operator', approvedBy: 'Demo Pharmacist' });
      const at = Math.round(Date.now() - daysAgo * day);
      await db.run('UPDATE updates SET created_at = ?, published_at = ? WHERE id = ?', at, at, u);
    }
    return id;
  };
  const first = await add('Demo Hospital Pharmacy', 'hospital', 'Lucknow', [8, 1]);
  await store.saveSite(first, {
    site_on: 1, orders_on: 0, theme: 'green', whatsapp: '', tagline: 'Medicines for patients and families', hours: '24 hours, every day', delivery: '', areas: '',
    about: 'This is a sample hospital pharmacy on the ground floor. Purchase and patient prices are in the stock list.',
  });
  await add('Demo Care Pharmacy', 'hospital', 'Rampur', [10]);
  const shop = await add('Demo Medical Store', 'retail', 'Amroha', [5.5], 'shop-stock');
  await store.saveSite(shop, {
    site_on: 1, orders_on: 1, theme: 'blue', whatsapp: '0000000000', tagline: 'Medicines for the family, close to home', hours: 'Every day, 9 am to 10 pm',
    delivery: 'Same day for orders before 6 pm.', areas: 'Example Nagar\nStation Road\nCivil Lines\nGandhi Colony\nOld Market',
    about: 'This is a sample shop. Your own story goes here: how long you have been open, who runs the counter, and what customers come to you for.',
  });
  // Orders use phone numbers of zeros so nobody real can be called.
  const stock = await store.products(shop);
  const line = (re, n) => { const m = stock.find((x) => re.test(x.brand)); return { name: m.brand, pack: m.pack, price: m.price, rx: m.rule === 'rx', n }; };
  const order = (name, lines, more = {}) => store.addOrder(shop, { token: randomBytes(16).toString('hex'), name, phone: '0000000000', address: '', note: '', lines, ...more });
  const done = await order('Sample Customer One', [line(/ORS/, 4)]);
  await store.setOrder(shop, done, { status: 'done', reply: '', rxCheckedBy: null });
  const ready = await order('Sample Customer Two', [line(/Telmisartan/, 2), line(/Metformin/, 2)], { address: '12 Station Road' });
  await store.setOrder(shop, ready, { status: 'ready', reply: 'Out for delivery at 5 pm. Total ₹280.66.', rxCheckedBy: 'Demo Pharmacist' });
  await order('Sample Customer Three', [line(/Amlodipine/, 1), line(/Thermometer/, 1)], { address: '4 Civil Lines', note: 'Please call before coming' });
  await order('Sample Customer Four', [line(/Cotton/, 1), line(/Bandage/, 3)]);
  // Plans and renewals in different states, so the control panel has something to show.
  const plan = async (n) => (await store.plans()).find((f) => f.name === n);
  const pay = async (id, name, daysAgo) => {
    await store.setBilling(id, (await plan(name)).id, '');
    const paidOn = new Date(Date.now() - daysAgo * day).toISOString().slice(0, 10);
    await store.recordPayment(id, { amount: (await plan(name)).price, paidOn, note: 'Demo payment', by: 'Demo Operator' });
  };
  await pay(first, 'Managed', 10);
  await pay(shop, 'Own domain', 345);
  await store.saveDomain(shop, 'demo-medical-store.example', new Date(Date.now() + 18 * day).toISOString().slice(0, 10));
  await pay(2, 'Managed', 40);
  await createUser(db, { email: 'operator@demo.example', name: 'Demo Operator', password, role: 'operator' });
  await createUser(db, { email: 'pharmacy@demo.example', name: 'Demo Pharmacist', password, role: 'pharmacy', pharmacyId: shop });
  await createUser(db, { email: 'hospital@demo.example', name: 'Demo Pharmacist', password, role: 'pharmacy', pharmacyId: first });
}

/** A fresh demo database in memory, with every demo login already signed in. */
export async function publicDemoDb() {
  const db = await openDb();
  await seedDemo(db, DEMO_PASSWORD);
  for (const [email] of DEMO_LOGINS) {
    await db.run('INSERT INTO sessions SELECT ?::text, id, ?::bigint FROM users WHERE email = ?', sha256(demoToken(email)), Date.now() + 7 * 24 * 60 * 60 * 1000, email);
  }
  return db;
}
