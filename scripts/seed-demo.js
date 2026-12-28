// Fills an empty database with fictional pharmacies. Never run it on a live database.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createUser } from '../lib/auth.js';
import { openDb } from '../lib/db.js';
import { makeStore, WEEK_MS } from '../lib/store.js';

const db = openDb(process.env.DB_PATH ?? 'data/pharmacy.db');
if (db.prepare('SELECT 1 FROM users').get()) {
  console.log('The database already has data, so no demo data was added.');
} else {
  const store = makeStore(db);
  const sample = (f) => readFileSync(new URL(`../samples/${f}`, import.meta.url));
  const day = WEEK_MS / 7;
  const add = (name, type, district, weeks, file) => {
    const id = store.create({ name, type });
    store.saveProfile(id, {
      type, name, hospital_name: type === 'hospital' ? 'Demo Hospital' : '', licence_nos: 'DEMO-20-0001, DEMO-21-0001', holder: 'Demo Licence Holder',
      address: '1 Example Road', district, phone: '', pharmacist_name: 'Demo Pharmacist', pharmacist_reg: 'DEMO-REG-0001', show_prices: 0,
    });
    store.savePhoto(id, sample('placeholder-photo.png'), 'image/png');
    weeks.forEach((daysAgo, n) => {
      const filename = file ? `${file}.csv` : `stock-week-${n + 1}.csv`;
      const text = sample(filename).toString();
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
  const password = randomBytes(6).toString('hex');
  createUser(db, { email: 'operator@demo.example', name: 'Demo Operator', password, role: 'operator' });
  createUser(db, { email: 'pharmacy@demo.example', name: 'Demo Pharmacist', password, role: 'pharmacy', pharmacyId: shop });
  createUser(db, { email: 'hospital@demo.example', name: 'Demo Pharmacist', password, role: 'pharmacy', pharmacyId: first });
  console.log(`Demo logins, all with password ${password}\n  operator@demo.example   sees every pharmacy\n  pharmacy@demo.example   medical store portal\n  hospital@demo.example   hospital pharmacy portal`);
}
db.close();
