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

export function login(db, email, password) {
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  // Hash even when the user is unknown, so timing does not reveal which emails exist.
  const ok = checkPassword(password, user?.password ?? DUMMY);
  if (!user || !ok) return null;
  const token = randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(sha256(token), user.id, Date.now() + SESSION_MS);
  return { token, maxAge: SESSION_MS };
}

export const logout = (db, token) =>
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));

export const userForToken = (db, token) =>
  token
    ? db.prepare(`SELECT u.id, u.email, u.name, u.role, u.pharmacy_id FROM sessions s
        JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`)
        .get(sha256(token), Date.now())
    : undefined;

const checkNew = (password) => { if (password.length < 10 || password.length > 200) throw new Error('Use a password of 10 to 200 characters.'); };

/** Changing a password signs that person out everywhere. */
export function setPassword(db, userId, password) {
  checkNew(password);
  db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hashPassword(password), userId);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function createUser(db, { email, name, password, role, pharmacyId = null }) {
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email address.');
  if (!name) throw new Error('Enter a name.');
  checkNew(password);
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new Error('That email already has a login.');
  return db.prepare('INSERT INTO users (email,name,password,role,pharmacy_id) VALUES (?,?,?,?,?)')
    .run(email, name, hashPassword(password), role, pharmacyId).lastInsertRowid;
}
