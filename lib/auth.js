import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SESSION_MS = 12 * 60 * 60 * 1000;
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':').map((h) => Buffer.from(h, 'hex'));
  return timingSafeEqual(scryptSync(password, salt, 64), hash);
}

const DUMMY = hashPassword(randomBytes(16).toString('hex'));

export async function login(db, email, password) {
  const user = await db.one('SELECT * FROM users WHERE lower(email) = lower(?)', email);
  // Hash even when the user is unknown, so timing does not reveal which emails exist.
  const ok = checkPassword(password, user?.password ?? DUMMY);
  if (!user || !ok) return null;
  const token = randomBytes(32).toString('hex');
  await db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  await db.run('INSERT INTO sessions VALUES (?,?,?)', sha256(token), user.id, Date.now() + SESSION_MS);
  return { token, maxAge: SESSION_MS };
}

export const logout = (db, token) =>
  db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));

export const userForToken = async (db, token) =>
  token
    ? db.one(`SELECT u.id, u.email, u.name, u.role, u.pharmacy_id FROM sessions s
        JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`, sha256(token), Date.now())
    : undefined;

const checkNew = (password) => { if (password.length < 10 || password.length > 200) throw new Error('Use a password of 10 to 200 characters.'); };

/** Changing a password signs that person out everywhere. */
export async function setPassword(db, userId, password) {
  checkNew(password);
  await db.run('UPDATE users SET password = ? WHERE id = ?', hashPassword(password), userId);
  await db.run('DELETE FROM sessions WHERE user_id = ?', userId);
}

/** Makes the first operator login from the host's settings. Once any operator exists it does nothing, so a changed setting cannot take over. */
export async function firstOperator(db, email, password) {
  if (!email || !password || await hasOperator(db)) return;
  await createUser(db, { email: email.trim(), name: 'Operator', password, role: 'operator' });
}

export const hasOperator = async (db) => !!(await db.one("SELECT 1 FROM users WHERE role = 'operator'"));

/** Makes the first operator from the one-time setup page. The lock lets only one of two people win. */
export const claimOperator = (db, { email, name, password }) => db.transaction(async (tx) => {
  await tx.run('SELECT pg_advisory_xact_lock(740212)');
  if (await hasOperator(tx)) throw new Error('The admin login has already been made. Sign in instead.');
  return createUser(tx, { email, name, password, role: 'operator' });
});

export async function createUser(db, { email, name, password, role, pharmacyId = null }) {
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address.');
  if (!name) throw new Error('Enter a name.');
  checkNew(password);
  if (await db.one('SELECT 1 FROM users WHERE lower(email) = lower(?)', email)) throw new Error('That email already has a login.');
  return (await db.one('INSERT INTO users (email,name,password,role,pharmacy_id) VALUES (?,?,?,?,?) RETURNING id',
    email, name, hashPassword(password), role, pharmacyId)).id;
}
