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

const day = WEEK_MS / 7;

/** `weeks` lists how many days ago each stock list was published. */
async function addShop(db, name, type, district, weeks, file, details = {}) {
  const store = makeStore(db);
  const id = await store.create({ name, type });
  await store.saveProfile(id, {
    type, name, hospital_name: type === 'hospital' ? 'Demo Hospital' : '', licence_nos: 'DEMO-20-0001, DEMO-21-0001', holder: 'Demo Licence Holder',
    address: '1 Example Road', district, phone: '', pharmacist_name: 'Demo Pharmacist', pharmacist_reg: 'DEMO-REG-0001', show_prices: 0, ...details,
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
}

/** The sample medical store with its website, medicines, prices and orders. */
async function addMedicalStore(db, daysAgo) {
  const store = makeStore(db);
  const shop = await addShop(db, 'Demo Medical Store', 'retail', 'Amroha', [daysAgo], 'shop-stock');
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
  return shop;
}

const SAMPLE = "slug = 'demo-medical-store' AND licence_nos LIKE 'DEMO-%'";

/** Puts the sample medical store into a real database, or takes it out again. A real shop is never touched, because no real licence number starts with DEMO-. */
export const sampleShop = (db, wanted) => db.transaction(async (tx) => {
  await tx.run('SELECT pg_advisory_xact_lock(740213)');
  const there = await tx.one(`SELECT id FROM pharmacies WHERE ${SAMPLE}`);
  if (wanted && !there) await addMedicalStore(tx, 0);
  if (wanted || !there) return;
  await tx.run('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE pharmacy_id = ?)', there.id);
  await tx.run('DELETE FROM items WHERE update_id IN (SELECT id FROM updates WHERE pharmacy_id = ?)', there.id);
  for (const table of ['users', 'updates', 'products', 'payments', 'orders']) await tx.run(`DELETE FROM ${table} WHERE pharmacy_id = ?`, there.id);
  await tx.run('DELETE FROM pharmacies WHERE id = ?', there.id);
});

export async function seedDemo(db, password) {
  const store = makeStore(db);
  const first = await addShop(db, 'Demo Hospital Pharmacy', 'hospital', 'Lucknow', [8, 1]);
  await store.saveSite(first, {
    site_on: 1, orders_on: 0, theme: 'green', whatsapp: '', tagline: 'Medicines for patients and families', hours: '24 hours, every day', delivery: '', areas: '',
    about: 'This is a sample hospital pharmacy on the ground floor. Purchase and patient prices are in the stock list.',
  });
  await addShop(db, 'Demo Care Pharmacy', 'hospital', 'Rampur', [10]);
  const shop = await addMedicalStore(db, 5.5);
  // A shop in Maharashtra whose own text is in Marathi.
  const pune = await addShop(db, 'Demo Medical Pune', 'retail', 'पुणे', [2], 'shop-stock', { address: '1 उदाहरण रोड', holder: 'डेमो परवानाधारक', pharmacist_name: 'डेमो फार्मासिस्ट' });
  await store.saveSite(pune, {
    site_on: 1, orders_on: 1, theme: 'green', whatsapp: '0000000000', tagline: 'घराजवळचे तुमचे विश्वासाचे मेडिकल', hours: 'दररोज सकाळी 9 ते रात्री 10',
    delivery: 'संध्याकाळी 6 पूर्वीच्या ऑर्डर त्याच दिवशी.', areas: 'उदाहरण नगर\nस्टेशन रोड\nगांधी चौक\nजुना बाजार',
    about: 'हे एक नमुना दुकान आहे. येथे तुमच्या दुकानाची माहिती येईल: दुकान कधीपासून आहे, काउंटरवर कोण असते आणि ग्राहक तुमच्याकडे का येतात.',
  });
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
