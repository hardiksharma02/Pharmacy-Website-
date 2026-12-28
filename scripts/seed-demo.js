// Fills an empty database with fictional pharmacies. Never run it on a live database.
import { randomBytes } from 'node:crypto';
import { openDb } from '../lib/db.js';
import { DEMO_LOGINS, seedDemo } from '../lib/demo.js';

const db = openDb(process.env.DB_PATH ?? 'data/pharmacy.db');
if (db.prepare('SELECT 1 FROM users').get()) {
  console.log('The database already has data, so no demo data was added.');
} else {
  const password = randomBytes(6).toString('hex');
  seedDemo(db, password);
  console.log(`Demo logins, all with password ${password}\n${DEMO_LOGINS.map(([email, who]) => `  ${email}   ${who}`).join('\n')}`);
}
db.close();
