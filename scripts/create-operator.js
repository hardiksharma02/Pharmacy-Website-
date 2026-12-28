// Usage: OPERATOR_PASSWORD='...' npm run create-operator -- you@example.com "Your name"
import { createUser } from '../lib/auth.js';
import { openDb } from '../lib/db.js';

const [email, name = 'Operator'] = process.argv.slice(2);
const password = process.env.OPERATOR_PASSWORD;
if (!email || !password) {
  console.error('Usage: OPERATOR_PASSWORD=\'...\' npm run create-operator -- you@example.com "Your name"');
  process.exit(1);
}
createUser(openDb(process.env.DB_PATH ?? 'data/pharmacy.db'), { email, name, password, role: 'operator' });
console.log(`Operator login created for ${email}.`);
