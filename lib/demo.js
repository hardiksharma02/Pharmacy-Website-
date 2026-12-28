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
  ['pharmacy@demo.example', 'Medical store staff'],
  ['hospital@demo.example', 'Hospital pharmacy staff'],
  ['operator@demo.example', 'You, looking after every pharmacy'],
];
/** Open to everyone on purpose. It opens only the public demo, which holds made-up data. */
export const DEMO_PASSWORD = 'demo-pharmacy';
/** The same on every copy of the demo, so a visitor stays signed in when Vercel starts another copy. */
export const demoToken = (email) => sha256(`public demo ${email}`);

export function seedDemo(db, password) {
  const store = makeStore(db);
  const day = WEEK_MS / 7;
  const add = (name, type, district, weeks, file) => {
    const id = store.create({ name, type });
    store.saveProfile(id, {
      type, name, hospital_name: type === 'hospital' ? 'Demo Hospital' : '', licence_nos: 'DEMO-20-0001, DEMO-21-0001', holder: 'Demo Licence Holder',
      address: '1 Example Road', district, phone: '', pharmacist_name: 'Demo Pharmacist', pharmacist_reg: 'DEMO-REG-0001', show_prices: 0,
    });
    store.savePhoto(id, readFileSync(SAMPLES['placeholder-photo.png']), 'image/png');
    weeks.forEach((daysAgo, n) => {
      const filename = file ? `${file}.csv` : `stock-week-${n + 1}.csv`;
      const text = readFileSync(SAMPLES[filename], 'utf8');
      const u = store.addDraft(store.byId(id), { text, filename, source: 'upload', by: 'Demo Operator' });
      store.publish(store.byId(id), u, { by: 'Demo Operator', approvedBy: 'Demo Pharmacist' });
      const at = Math.round(Date.now() - daysAgo * day);
      db.prepare('UPDATE updates SET created_at = ?, published_at = ? WHERE id = ?').run(at, at, u);
    });
    return id;
  };
  const first = add('Demo Hospital Pharmacy', 'hospital', 'Lucknow', [8, 1]);
  store.saveSite(first, {
    site_on: 1, orders_on: 0, theme: 'green', whatsapp: '', tagline: 'Medicines for patients and families', hours: '24 hours, every day', delivery: '', areas: '',
    about: 'This is a sample hospital pharmacy on the ground floor. Purchase and patient prices are in the stock list.',
  });
  add('Demo Care Pharmacy', 'hospital', 'Rampur', [10]);
  const shop = add('Demo Medical Store', 'retail', 'Amroha', [5.5], 'shop-stock');
  store.saveSite(shop, {
    site_on: 1, orders_on: 1, theme: 'blue', whatsapp: '0000000000', tagline: 'Medicines for the family, close to home', hours: 'Every day, 9 am to 10 pm',
    delivery: 'Same day for orders before 6 pm.', areas: 'Example Nagar\nStation Road\nCivil Lines\nGandhi Colony\nOld Market',
    about: 'This is a sample shop. Your own story goes here: how long you have been open, who runs the counter, and what customers come to you for.',
  });
  // Orders use phone numbers of zeros so nobody real can be called.
  const stock = store.products(shop);
  const line = (re, n) => { const m = stock.find((x) => re.test(x.brand)); return { name: m.brand, pack: m.pack, price: m.price, rx: m.rule === 'rx', n }; };
  const order = (name, lines, more = {}) => store.addOrder(shop, { token: randomBytes(16).toString('hex'), name, phone: '0000000000', address: '', note: '', lines, ...more });
  const done = order('Sample Customer One', [line(/ORS/, 4)]);
  store.setOrder(shop, done, { status: 'done', reply: '', rxCheckedBy: null });
  const ready = order('Sample Customer Two', [line(/Telmisartan/, 2), line(/Metformin/, 2)], { address: '12 Station Road' });
  store.setOrder(shop, ready, { status: 'ready', reply: 'Out for delivery at 5 pm. Total ₹280.66.', rxCheckedBy: 'Demo Pharmacist' });
  order('Sample Customer Three', [line(/Amlodipine/, 1), line(/Thermometer/, 1)], { address: '4 Civil Lines', note: 'Please call before coming' });
  order('Sample Customer Four', [line(/Cotton/, 1), line(/Bandage/, 3)]);
  // Plans and renewals in different states, so the control panel has something to show.
  const plan = (n) => store.plans().find((f) => f.name === n);
  const pay = (id, name, daysAgo) => {
    store.setBilling(id, plan(name).id, '');
    const paidOn = new Date(Date.now() - daysAgo * day).toISOString().slice(0, 10);
    store.recordPayment(id, { amount: plan(name).price, paidOn, note: 'Demo payment', by: 'Demo Operator' });
  };
  pay(first, 'Managed', 10);
  pay(shop, 'Own domain', 345);
  store.saveDomain(shop, 'demo-medical-store.example', new Date(Date.now() + 18 * day).toISOString().slice(0, 10));
  pay(2, 'Managed', 40);
  createUser(db, { email: 'operator@demo.example', name: 'Demo Operator', password, role: 'operator' });
  createUser(db, { email: 'pharmacy@demo.example', name: 'Demo Pharmacist', password, role: 'pharmacy', pharmacyId: shop });
  createUser(db, { email: 'hospital@demo.example', name: 'Demo Pharmacist', password, role: 'pharmacy', pharmacyId: first });
}

/** A fresh demo database in memory, with every demo login already signed in. */
export function publicDemoDb() {
  const db = openDb(':memory:');
  seedDemo(db, DEMO_PASSWORD);
  for (const [email] of DEMO_LOGINS) {
    db.prepare('INSERT INTO sessions SELECT ?, id, ? FROM users WHERE email = ?').run(sha256(demoToken(email)), Date.now() + 7 * 24 * 60 * 60 * 1000, email);
  }
  return db;
}
