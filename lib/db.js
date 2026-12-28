import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS pharmacies (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('hospital','retail')),
  name TEXT NOT NULL,
  hospital_name TEXT NOT NULL DEFAULT '',
  licence_nos TEXT NOT NULL DEFAULT '',
  holder TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  pharmacist_name TEXT NOT NULL DEFAULT '',
  pharmacist_reg TEXT NOT NULL DEFAULT '',
  show_prices INTEGER NOT NULL DEFAULT 0,
  photo BLOB,
  photo_type TEXT,
  mapping TEXT NOT NULL DEFAULT '{}',
  api_key_hash TEXT UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('operator','pharmacy')),
  pharmacy_id INTEGER REFERENCES pharmacies(id),
  CHECK ((role = 'pharmacy') = (pharmacy_id IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS updates (
  id INTEGER PRIMARY KEY,
  pharmacy_id INTEGER NOT NULL REFERENCES pharmacies(id),
  status TEXT NOT NULL CHECK (status IN ('draft','published','discarded')),
  source TEXT NOT NULL,
  filename TEXT NOT NULL,
  raw TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  mapping TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  published_at INTEGER,
  published_by TEXT,
  approved_by TEXT,
  item_count INTEGER
);
CREATE INDEX IF NOT EXISTS updates_by_pharmacy ON updates(pharmacy_id, status, published_at);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY,
  update_id INTEGER NOT NULL REFERENCES updates(id),
  brand TEXT NOT NULL,
  generic TEXT NOT NULL,
  manufacturer TEXT NOT NULL,
  pack TEXT NOT NULL,
  qty REAL NOT NULL,
  mrp INTEGER,
  ptr INTEGER,
  ptc INTEGER
);
CREATE TABLE IF NOT EXISTS products (
  pharmacy_id INTEGER NOT NULL REFERENCES pharmacies(id),
  key TEXT NOT NULL,
  category TEXT NOT NULL,
  rule TEXT NOT NULL CHECK (rule IN ('open','rx','counter','ask')),
  featured INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (pharmacy_id, key)
);
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  price INTEGER NOT NULL,
  months INTEGER NOT NULL,
  about TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  pharmacy_id INTEGER NOT NULL REFERENCES pharmacies(id),
  plan_name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  paid_on TEXT NOT NULL,
  paid_until TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  recorded_by TEXT NOT NULL,
  recorded_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  pharmacy_id INTEGER NOT NULL REFERENCES pharmacies(id),
  token TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  note TEXT NOT NULL,
  lines TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','confirmed','ready','done','cancelled')),
  reply TEXT NOT NULL DEFAULT '',
  rx_checked_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_by_pharmacy ON orders(pharmacy_id, status, id);
CREATE INDEX IF NOT EXISTS items_by_update ON items(update_id, brand);
`;

// Columns added after the first version. Databases made earlier get them on the next start.
const ADDED = {
  site_on: 'INTEGER NOT NULL DEFAULT 0', orders_on: 'INTEGER NOT NULL DEFAULT 0', theme: "TEXT NOT NULL DEFAULT 'green'",
  tagline: "TEXT NOT NULL DEFAULT ''", about: "TEXT NOT NULL DEFAULT ''", whatsapp: "TEXT NOT NULL DEFAULT ''",
  hours: "TEXT NOT NULL DEFAULT ''", delivery: "TEXT NOT NULL DEFAULT ''", areas: "TEXT NOT NULL DEFAULT ''",
  live: 'INTEGER NOT NULL DEFAULT 1', domain: 'TEXT', domain_ok: 'INTEGER NOT NULL DEFAULT 0', domain_renews: 'TEXT',
  plan_id: 'INTEGER REFERENCES plans(id)', paid_until: 'TEXT', shop_photo: 'BLOB', shop_photo_type: 'TEXT',
};

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  const have = new Set(db.prepare('PRAGMA table_info(pharmacies)').all().map((c) => c.name));
  for (const [name, type] of Object.entries(ADDED)) if (!have.has(name)) db.exec(`ALTER TABLE pharmacies ADD COLUMN ${name} ${type}`);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS pharmacies_by_domain ON pharmacies(domain)');
  // Suggested starting plans. The operator changes them under Plans and prices.
  if (!db.prepare('SELECT 1 FROM plans').get()) {
    const add = db.prepare('INSERT INTO plans (name, price, months, about) VALUES (?,?,?,?)');
    add.run('Basic', 199900, 12, 'Website on your shared domain');
    add.run('Own domain', 349900, 12, 'Website on the shop\u2019s own domain, domain included');
    add.run('Managed', 100000, 1, 'You update stock and prices every week');
  }
  return db;
}

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
