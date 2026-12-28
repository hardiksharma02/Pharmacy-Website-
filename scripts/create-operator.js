// Usage: OPERATOR_PASSWORD='...' npm run create-operator -- you@example.com "Your name"
// With --sql it prints the statement instead, for a database this computer cannot open directly (see README, Amplify).
import { createUser } from '../lib/auth.js';
import { openDb } from '../lib/db.js';

const args = process.argv.slice(2);
const asSql = args.includes('--sql');
const [email, name = 'Operator'] = args.filter((a) => a !== '--sql');
const password = process.env.OPERATOR_PASSWORD;
if (!email || !password) {
  console.error('Usage: OPERATOR_PASSWORD=\'...\' npm run create-operator -- you@example.com "Your name" [--sql]');
  process.exit(1);
}
const db = await openDb(asSql ? undefined : process.env.DB_PATH ?? 'data/pharmacy');
await createUser(db, { email, name, password, role: 'operator' });
if (asSql) {
  const user = await db.one('SELECT * FROM users');
  const quote = (s) => `'${s.replaceAll("'", "''")}'`;
  console.log(`INSERT INTO users (email, name, password, role) VALUES (${[user.email, user.name, user.password, user.role].map(quote).join(', ')});`);
} else console.log(`Operator login created for ${email}.`);
await db.close();
