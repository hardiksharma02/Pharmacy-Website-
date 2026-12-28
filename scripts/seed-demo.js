// Fills an empty database with fictional pharmacies. Never run it on a live database.
import { randomBytes } from 'node:crypto';
import { openDb } from '../lib/db.js';
import { DEMO_LOGINS, seedDemo } from '../lib/demo.js';

const db = await openDb(process.env.DB_PATH ?? 'data/pharmacy');
if (await db.one('SELECT 1 FROM users')) {
  console.log('The database already has data, so no demo data was added.');
} else {
  const password = randomBytes(6).toString('hex');
  await seedDemo(db, password);
  console.log(`Demo logins, all with password ${password}\n${DEMO_LOGINS.map(([email, who]) => `  ${email}   ${who}`).join('\n')}`);
}
await db.close();
