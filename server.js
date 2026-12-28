import { randomBytes } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import { checkPassword, claimOperator, createUser, firstOperator, hasOperator, login, logout, setPassword, userForToken } from './lib/auth.js';
import {
  accountPage, billingPage, demoPage, detailsPage, layout, loginPage, medicineForm, medicinesPage, operatorHome, ORDER_STATUS, orderPage, ordersPage,
  pharmacyHome, plansPage, registerPage, reviewPage, setupPage, staffPage, stockPage, THEMES, uploadPage, websitePage,
} from './lib/portal-views.js';
import { isDate, PERIODS, today } from './lib/billing.js';
import { CATEGORIES, guess, matches, productKey, RULES } from './lib/catalogue.js';
import { checkDomain, cleanDomain, hostOf } from './lib/domains.js';
import { openAmplifyDb, openDb, openServerDb } from './lib/db.js';
import { DEMO_LOGINS, DEMO_PASSWORD, demoToken, publicDemoDb, sampleShop } from './lib/demo.js';
import { html } from './lib/html.js';
import { langFrom, langParams } from './lib/lang.js';
import { poster, publicPage } from './lib/public-views.js';
import { shopHome, shopList, shopMedicine, shopOrder, shopTrack } from './lib/shop-views.js';
import { decode, FIELDS, rupees, toCsv } from './lib/stock.js';
import { freshness, makeStore, priceMode } from './lib/store.js';

const PAGE_SIZE = 100;
const MAX_UPLOAD = 4 * 1024 * 1024; // Vercel refuses requests above 4.5 MB, and Amplify above 6 MB.
const COOKIE = 'sid';

const DEMO_OFF = 'This is switched off in the public demo.';
const DEMO_BAR = html`<aside class="demo-bar">Demo with made-up shops. Anyone can change it and it resets often, so do not enter real details.</aside>`;

/** An error whose message is safe to show to the person. */
class UserError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const friendly = async (fn) => {
  try { return await fn(); } catch (e) { throw e.code ? e : new UserError(e.message); } // Database errors carry a code and are not for the person.
};

function imageType(b) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  throw new UserError('The photo must be a JPG or PNG file.');
}

export function createApp({ db, baseUrl, trustProxy = false, signup = true, serverIp = '', fetcher = fetch, demo = false, setup = false }) {
  const app = express();
  const store = makeStore(db);
  const secure = baseUrl.startsWith('https:');
  const sharedUrl = (p) => new URL(`/p/${p.slug}`, baseUrl).href;
  const urlFor = (p) => (p.domain_ok ? `https://${p.domain}` : sharedUrl(p));
  const marker = (p) => `pharmacy:${p.slug}`;
  const upload = multer({ storage: multer.memoryStorage(), defParamCharset: 'utf8', limits: { fileSize: MAX_UPLOAD, files: 1 },
    fileFilter: (req, file, done) => (demo && file.fieldname !== 'file' ? done(new UserError(DEMO_OFF)) : done(null, true)) });
  const tokenOf = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.get('cookie') ?? '')?.[1];
  const canManage = (user, id) => user?.role === 'operator' || (!!user && user.pharmacy_id === id);
  /** A pharmacy waiting for approval can be seen only by its own staff and the operator. */
  const publicPharmacyFor = async (req) => {
    const p = await store.bySlug(req.params.slug);
    if (!p || !(p.live || canManage(await userForToken(db, tokenOf(req)), p.id))) return undefined;
    // On the shop's own domain its pages sit at the top level.
    return { ...p, base: req.ownDomain ? '' : `/p/${p.slug}` };
  };
  /** True while this address has made fewer than `max` attempts in the period. */
  const limiter = (max, ms) => {
    const seen = new Map();
    const recent = (ip) => (seen.get(ip) ?? []).filter((t) => Date.now() - t < ms);
    return { ok: (ip) => recent(ip).length < max, hit: (ip) => { if (seen.size > 10000) seen.clear(); seen.set(ip, [...recent(ip), Date.now()]); }, clear: (ip) => seen.delete(ip) };
  };
  const send = (res, page) => res.type('html').send(demo ? page.toString().replace(/<body[^>]*>/, (tag) => tag + DEMO_BAR) : page.toString());

  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.use(async (req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
      // Shops on their own domains share paths such as /photo, so no shared cache may keep a page.
      'Cache-Control': 'private, no-cache',
      ...(secure && { 'Strict-Transport-Security': 'max-age=31536000' }),
      ...(demo && { 'X-Robots-Tag': 'noindex' }),
    });
    next();
  });
  app.use('/static', express.static(fileURLToPath(new URL('./public/static', import.meta.url)), { maxAge: '1h' }));
  // The web server asks this before it gets an HTTPS certificate, so strangers cannot point domains here and use them up.
  app.get('/domain-allowed', async (req, res) => {
    const domain = String(req.query.domain ?? '').toLowerCase();
    const known = domain === new URL(baseUrl).hostname || !!await store.byDomain(domain.replace(/^www\./, ''));
    res.status(known ? 200 : 404).send(known ? 'yes' : 'no');
  });
  // ---- Each shop's own domain: /medicines there is /p/shop/medicines here ----
  app.use(async (req, res, next) => {
    const host = hostOf(req);
    if (host === new URL(baseUrl).hostname) return next();
    const p = await store.byDomain(host.replace(/^www\./, ''));
    if (!p) return next();
    if (req.path === '/domain-check') return res.type('text').send(marker(p));
    if (host.startsWith('www.')) return res.redirect(301, `https://${p.domain}${req.url}`);
    if (/^\/(portal|login|register|setup)(\/|$)/.test(req.path)) return res.redirect(new URL('/login', baseUrl).href);
    if (/^\/api\//.test(req.path)) return res.status(404).json({ error: 'Use the main address for the API' });
    req.ownDomain = true;
    // Express matches decoded paths, so any /p/ address would reach another shop unless it is put under this one.
    req.url = `/p/${p.slug}${req.url.startsWith('/') ? req.url : `/${req.url}`}`;
    next();
  });
  // Once a shop's domain works, its old shared address leads there, so printed QR codes stay valid.
  app.get(/^\/p\/([^/]+)(\/.*)?$/, async (req, res, next) => {
    if (req.ownDomain || req.params[1] === '/poster') return next();
    const p = await store.bySlug(req.params[0]);
    if (!p?.domain_ok || !p.live) return next();
    const query = req.originalUrl.indexOf('?');
    res.redirect(302, `https://${p.domain}${req.path.slice(`/p/${req.params[0]}`.length) || '/'}${query < 0 ? '' : req.originalUrl.slice(query)}`);
  });
  app.get('/healthz', async (req, res) => { await db.one('SELECT 1'); res.send('ok'); });

  // ---- Public JSON API and the push endpoint for billing software ----
  const publicPharmacy = (p, latest) => ({
    name: p.name, type: p.type, hospital: p.hospital_name || null, licence_numbers: p.licence_nos, licence_holder: p.holder,
    address: p.address, district: p.district, pharmacist: { name: p.pharmacist_name, registration_number: p.pharmacist_reg },
    url: urlFor(p), stock_updated_at: latest ? new Date(latest.published_at).toISOString() : null,
    stock_is_late: freshness(latest?.published_at).state === 'late',
  });
  const publicItem = (priced) => (i) => ({
    brand: i.brand, generic: i.generic, manufacturer: i.manufacturer, pack: i.pack, quantity: i.qty,
    mrp: i.mrp == null ? null : rupees(i.mrp), ...(priced && { ptr: rupees(i.ptr), ptc: rupees(i.ptc) }),
  });
  const query = (req) => ({
    q: String(req.query.q ?? '').trim().slice(0, 100),
    page: Math.min(1e6, Math.max(1, Number.parseInt(req.query.page, 10) || 1)),
  });

  app.get('/api/v1/pharmacies/:slug', async (req, res) => {
    const p = await publicPharmacyFor(req);
    if (!p) return res.status(404).json({ error: 'Pharmacy not found' });
    res.json(publicPharmacy(p, await store.latest(p.id)));
  });
  app.get('/api/v1/pharmacies/:slug/stock', async (req, res) => {
    const p = await publicPharmacyFor(req);
    if (!p) return res.status(404).json({ error: 'Pharmacy not found' });
    const latest = await store.latest(p.id);
    const { q, page } = query(req);
    const { total, items } = latest ? await store.search(latest.id, q, page, PAGE_SIZE) : { total: 0, items: [] };
    res.json({ stock_updated_at: publicPharmacy(p, latest).stock_updated_at, total, page, page_size: PAGE_SIZE, items: items.map(publicItem(priceMode(p) === 'priced')) });
  });
  app.post('/api/v1/stock', async (req, res, next) => {
    req.pharmacy = await store.byApiKey(/^Bearer (\S+)$/.exec(req.get('authorization') ?? '')?.[1] ?? '');
    if (!req.pharmacy) return res.status(401).json({ error: 'Missing or wrong API key' });
    next();
  }, express.raw({ type: () => true, limit: MAX_UPLOAD }), async (req, res) => {
    if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'Send the CSV as the request body' });
    try {
      const id = await store.addDraft(req.pharmacy, { text: decode(req.body), filename: 'Sent by billing software', source: 'api', by: 'API' });
      const { errors, warnings, rowCount } = await store.review(req.pharmacy, await store.update(req.pharmacy.id, id));
      res.status(202).json({ status: 'waiting_for_review', rows: rowCount, errors, warnings });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });

  // ---- Public pages ----
  const langOf = (req) => langFrom(req.query.lang);
  /** Shop pages exist only for pharmacies that switched the full website on. */
  const shop = (path, render) => app.get(`/p/:slug${path}`, async (req, res, next) => {
    const p = await publicPharmacyFor(req);
    if (!p?.site_on) return next();
    if (path.startsWith('/order')) res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    const page = await render({ p, latest: await store.latest(p.id), products: await store.products(p.id), lang: langOf(req) }, req);
    return page ? send(res, page) : next();
  });
  const byBrand = (a, b) => (b.qty > 0) - (a.qty > 0) || a.brand.localeCompare(b.brand);
  shop('', shopHome);
  shop('/medicines', (ctx, req) => {
    const { q, page } = query(req);
    const category = CATEGORIES.some((c) => c.id === req.query.category) ? req.query.category : '';
    const found = ctx.products.filter((m) => !category || m.category === category).filter(matches(q)).sort(byBrand);
    return shopList({ ...ctx, q, category, page, total: found.length, pages: Math.ceil(found.length / 48), present: ctx.products.filter(matches(q)).reduce((n, m) => n.set(m.category, (n.get(m.category) ?? 0) + 1), new Map()), items: found.slice((page - 1) * 48, page * 48) });
  });
  shop('/medicine/:key', (ctx, req) => {
    const m = ctx.products.find((x) => x.key === req.params.key);
    const same = m?.generic ? ctx.products.filter((x) => x !== m && x.generic.toLowerCase() === m.generic.toLowerCase()).sort(byBrand).slice(0, 8) : [];
    return m && shopMedicine({ ...ctx, m, same });
  });
  shop('/list', (ctx) => ctx.p.orders_on && shopOrder(ctx));
  shop('/order/:token', async (ctx, req) => {
    const order = await store.orderByToken(ctx.p.id, req.params.token);
    return order && shopTrack({ ...ctx, order });
  });
  app.get('/p/:slug/shop-photo', async (req, res, next) => {
    const row = await publicPharmacyFor(req) && await store.shopPhoto(req.params.slug);
    if (!row) return next();
    res.set('Cache-Control', 'private, max-age=300').type(row.photo_type).send(Buffer.from(row.photo));
  });
  // The disclosure page: always at /stock, and also the home page when there is no shop website.
  app.get(['/p/:slug', '/p/:slug/stock'], async (req, res, next) => {
    const p = await publicPharmacyFor(req);
    if (!p) return next();
    const latest = await store.latest(p.id);
    const { q, page } = query(req);
    send(res, publicPage({
      p, latest, q, page, pageSize: PAGE_SIZE, lang: langOf(req),
      result: latest && await store.search(latest.id, q, page, PAGE_SIZE),
    }));
  });
  app.get('/p/:slug/photo', async (req, res, next) => {
    const row = await publicPharmacyFor(req) && await store.photo(req.params.slug);
    if (!row) return next();
    res.set('Cache-Control', 'private, max-age=300').type(row.photo_type).send(Buffer.from(row.photo));
  });
  app.get('/p/:slug/poster', async (req, res, next) => {
    const p = await publicPharmacyFor(req);
    if (!p) return next();
    const url = urlFor(p);
    send(res, poster({ p, url, qrSvg: await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }) }));
  });

  // ---- Sign in ----
  const logins = limiter(10, 15 * 60 * 1000);
  const signups = limiter(5, 60 * 60 * 1000);
  const orderLimit = limiter(10, 60 * 60 * 1000);
  const cookie = { httpOnly: true, sameSite: 'lax', secure, path: '/' };
  const form = express.urlencoded({ extended: false, limit: '50kb' });
  const text = (v, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

  // Browsers send Origin on every POST, so a form on another site cannot act for a signed-in user.
  app.use(async (req, res, next) => {
    if (req.method === 'POST') {
      let host = '';
      try { host = new URL(req.get('origin')).host; } catch { /* missing or opaque origin */ }
      if (host !== req.get('host') && (req.ownDomain || host !== new URL(baseUrl).host)) throw new UserError('This form was sent from another site.', 403);
    }
    const token = tokenOf(req);
    req.token = token;
    req.user = await userForToken(db, token);
    res.set('Cache-Control', 'no-store');
    next();
  });
  if (demo) {
    // Everyone shares these logins, so nothing here may lock others out, hold real details or call other servers.
    app.post(['/portal/account', '/portal/pharmacies', '/portal/:id/staff{/*rest}', '/portal/:id/domain{/*rest}', '/portal/:id/api-key'], () => { throw new UserError(DEMO_OFF, 403); });
    app.get('/', async (req, res) => send(res, demoPage(DEMO_LOGINS, DEMO_PASSWORD)));
  }
  app.get('/', async (req, res) => res.redirect('/portal'));
  // ---- Creates the admin login once. Only for a site that strangers cannot open yet, because the first visitor gets it ----
  const canSetUp = async () => setup && !demo && !(await hasOperator(db));
  app.get('/setup', async (req, res) => (await canSetUp() ? send(res, setupPage()) : res.redirect('/login')));
  app.post('/setup', form, async (req, res) => {
    if (!await canSetUp()) return res.redirect('/login');
    const v = { name: text(req.body?.name, 100), email: text(req.body?.email) };
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    try { await friendly(() => claimOperator(db, { ...v, password })); } catch (e) {
      if (!(e instanceof UserError)) throw e;
      res.status(400);
      return send(res, setupPage({ error: e.message, v }));
    }
    const session = await login(db, v.email, password);
    res.cookie(COOKIE, session.token, { ...cookie, maxAge: session.maxAge }).redirect('/portal');
  });
  app.get('/login', async (req, res) => (await canSetUp()) ? res.redirect('/setup') : send(res, demo ? demoPage(DEMO_LOGINS, DEMO_PASSWORD) : loginPage('', signup)));
  app.post('/login', form, async (req, res) => {
    if (!logins.ok(req.ip)) { res.status(429); return send(res, loginPage('Too many attempts. Try again in 15 minutes.')); }
    const session = await login(db, text(req.body?.email), typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '');
    if (!session) {
      logins.hit(req.ip);
      res.status(401);
      return send(res, loginPage('Wrong email or password.'));
    }
    logins.clear(req.ip);
    if (demo) session.token = demoToken(text(req.body.email).toLowerCase());
    res.cookie(COOKIE, session.token, { ...cookie, maxAge: session.maxAge }).redirect('/portal');
  });
  app.post('/logout', async (req, res) => {
    if (req.token && !demo) await logout(db, req.token);
    res.clearCookie(COOKIE, cookie).redirect('/login');
  });

  // ---- A new pharmacy registers itself; it is not public until the operator approves it ----
  app.get('/register', async (req, res, next) => (signup ? send(res, registerPage()) : next()));
  app.post('/register', form, async (req, res, next) => {
    if (!signup) return next();
    if (!signups.ok(req.ip)) throw new UserError('Too many registrations from here. Try again in an hour.', 429);
    const v = { pharmacy: text(req.body.pharmacy, 120), name: text(req.body.name, 100), email: text(req.body.email) };
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    try {
      if (!v.pharmacy) throw new Error('Enter the pharmacy name.');
      await db.transaction(async (tx) => createUser(tx, { email: v.email, name: v.name, password, role: 'pharmacy', pharmacyId: await makeStore(tx).create({ name: v.pharmacy, type: req.body.type === 'hospital' ? 'hospital' : 'retail' }, 0) }));
    } catch (e) { res.status(400); return send(res, registerPage({ error: e.message, v })); }
    signups.hit(req.ip);
    const session = await login(db, v.email, password);
    res.cookie(COOKIE, session.token, { ...cookie, maxAge: session.maxAge }).redirect('/portal');
  });

  // ---- A customer sends an order from the public website ----
  app.post('/p/:slug/order', form, async (req, res, next) => {
    const p = await publicPharmacyFor(req);
    if (!p?.site_on || !p.orders_on) return next();
    if (!orderLimit.ok(req.ip)) throw new UserError('Too many orders from here. Please call the shop.', 429);
    const name = text(req.body.name, 100);
    const phone = text(req.body.phone).replace(/\D/g, '').slice(-10);
    if (!name || !/^[6-9]\d{9}$/.test(phone)) throw new UserError('Enter your name and a 10-digit mobile number.');
    let wanted;
    try { wanted = JSON.parse(req.body.lines); } catch { wanted = null; }
    if (!Array.isArray(wanted)) throw new UserError('Your list is empty.');
    // Names, prices and rules come from the shop's own list, never from the browser.
    const products = new Map((await store.products(p.id)).map((m) => [m.key, m]));
    const lines = [...new Map(wanted.slice(0, 50).map((w) => [w?.key, w])).values()].flatMap((w) => {
      const m = products.get(w?.key);
      const n = Math.round(Number(w?.n));
      return m && ['open', 'rx'].includes(m.rule) && m.qty > 0 && n >= 1 && n <= 99 ? [{ name: m.brand, pack: m.pack, price: m.price ?? m.mrp, rx: m.rule === 'rx', n }] : [];
    });
    if (!lines.length || lines.length < wanted.length) throw new UserError('Some medicines in your list are no longer available to order. Please remove them or call the shop.');
    orderLimit.hit(req.ip);
    const token = randomBytes(16).toString('hex');
    const customer = demo ? { name: 'Demo customer', phone: '0000000000', address: '', note: '' }
      : { name, phone, address: p.delivery ? text(req.body.address) : '', note: text(req.body.note, 500) };
    await store.addOrder(p.id, { token, ...customer, lines });
    res.redirect(303, `${p.base}/order/${token}?${new URLSearchParams({ placed: '1', ...langParams(langFrom(req.body.lang)) })}`);
  });

  // ---- Portal ----
  const admin = express.Router();
  app.use('/portal', admin);
  const operatorOnly = async (req, res, next) => (req.user.role === 'operator' ? next() : next(new UserError('Page not found.', 404)));
  const NOTICES = { saved: 'Details saved.', published: 'Published. The public page now shows this list.', discarded: 'Unpublished changes removed.', login: 'Login created.', removed: 'Login removed.', password: 'Password changed.', live: 'The website is online.', paused: 'The website is offline.', plan: 'Plan saved.', paid: 'Payment recorded.', domain: 'Domain saved.', connected: 'The domain works and is switched on.', edited: 'Saved. Check and publish your changes to put them on the website.', order: 'Order updated.' };
  const notice = (req) => (Object.hasOwn(NOTICES, req.query.done ?? '') ? NOTICES[req.query.done] : '');

  admin.use(async (req, res, next) => (req.user ? next() : res.redirect('/login')));
  admin.get('/account', async (req, res) => send(res, accountPage({ user: req.user })));
  admin.post('/account', form, async (req, res) => {
    const stored = (await db.one('SELECT password FROM users WHERE id = ?', req.user.id)).password;
    try {
      if (!logins.ok(req.ip)) throw new Error('Too many attempts. Try again in 15 minutes.');
      if (!checkPassword(String(req.body.current ?? '').slice(0, 200), stored)) { logins.hit(req.ip); throw new Error('The current password is wrong.'); }
      await setPassword(db, req.user.id, String(req.body.password ?? ''));
    } catch (e) { res.status(400); return send(res, accountPage({ user: req.user, error: e.message })); }
    const session = await login(db, req.user.email, String(req.body.password));
    res.cookie(COOKIE, session.token, { ...cookie, maxAge: session.maxAge });
    send(res, accountPage({ user: req.user, notice: 'Password changed. Other devices are signed out.' }));
  });
  admin.get('/', async (req, res) => {
    if (req.user.role === 'pharmacy') return res.redirect(`/portal/${req.user.pharmacy_id}`);
    send(res, operatorHome({ user: req.user, list: await store.list(), show: req.query.show }));
  });
  admin.get('/plans', operatorOnly, async (req, res) => send(res, plansPage({ user: req.user, plans: await store.plans(), notice: req.query.done ? 'Saved.' : '' })));
  admin.post('/plans', operatorOnly, form, async (req, res) => {
    const id = req.body.id ? Number(req.body.id) : null;
    const name = text(req.body.name, 60);
    if (!name || !Object.hasOwn(PERIODS, req.body.months ?? '')) throw new UserError('Enter a plan name and how often it is paid.');
    if (id && !(await store.plans()).some((f) => f.id === id)) throw new UserError('Page not found.', 404);
    await store.savePlan({ id, name, price: rupeesIn(req.body.price, 'price'), months: Number(req.body.months), about: text(req.body.about, 200), active: req.body.active ? 1 : 0 });
    res.redirect('/portal/plans?done=1');
  });
  admin.post('/pharmacies', operatorOnly, form, async (req, res) => {
    const name = text(req.body.name, 120);
    if (!name) throw new UserError('Enter the pharmacy name.');
    const id = await store.create({ name, type: req.body.type === 'retail' ? 'retail' : 'hospital' });
    res.redirect(`/portal/${id}/details`);
  });

  // Every route below goes through this check, so one pharmacy can never open another.
  admin.param('id', async (req, res, next, id) => {
    req.pharmacy = /^\d{1,15}$/.test(id) && canManage(req.user, Number(id)) ? await store.byId(Number(id)) : undefined;
    next(req.pharmacy ? undefined : new UserError('Page not found.', 404));
  });
  admin.param('updateId', async (req, res, next, id) => {
    req.update = /^\d{1,15}$/.test(id) ? await store.update(req.pharmacy.id, Number(id)) : undefined;
    next(req.update ? undefined : new UserError('Page not found.', 404));
  });
  const undecided = async (id) => (await store.products(id)).filter((m) => !m.decided).length;
  const uploads = async (req, res, apiKey) => send(res, uploadPage({
    user: req.user, p: await store.byId(req.pharmacy.id), edit: await store.openEdit(req.pharmacy.id), history: await store.history(req.pharmacy.id), url: urlFor(req.pharmacy), apiKey,
  }));

  admin.get('/:id', async (req, res) => {
    const { id } = req.pharmacy;
    send(res, pharmacyHome({ user: req.user, p: req.pharmacy, latest: await store.latest(id), edit: await store.openEdit(id), undecided: await undecided(id), url: urlFor(req.pharmacy), notice: notice(req) }));
  });
  admin.post('/:id/approve', operatorOnly, async (req, res) => {
    await store.setLive(req.pharmacy.id, 1);
    res.redirect(`/portal/${req.pharmacy.id}?done=live`);
  });
  admin.post('/:id/pause', operatorOnly, async (req, res) => {
    await store.setLive(req.pharmacy.id, 0);
    res.redirect(`/portal/${req.pharmacy.id}/billing?done=paused`);
  });

  // ---- Plans, payments and domains: operator only ----
  const rupeesIn = (v, what) => {
    const s = text(v).replace(/[₹,\s]/g, '');
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(s)) throw new UserError(`Enter the ${what} in rupees.`);
    return Math.round(Number(s) * 100);
  };
  const dateIn = (v, { optional = false } = {}) => {
    const s = text(v);
    if (!(optional && !s) && !isDate(s)) throw new UserError('Enter a valid date.');
    return s;
  };
  const billing = async (req, res, extra) => send(res, billingPage({
    user: req.user, p: await store.byId(req.pharmacy.id), plans: await store.plans(), payments: await store.payments(req.pharmacy.id), shared: sharedUrl(req.pharmacy), server: serverIp, ...extra,
  }));
  admin.get('/:id/billing', operatorOnly, async (req, res) => billing(req, res, { notice: notice(req) }));
  admin.post('/:id/billing', operatorOnly, form, async (req, res) => {
    const plan = (await store.plans()).find((f) => String(f.id) === req.body.plan);
    await store.setBilling(req.pharmacy.id, plan?.id ?? null, dateIn(req.body.paid_until, { optional: true }));
    res.redirect(`/portal/${req.pharmacy.id}/billing?done=plan`);
  });
  admin.post('/:id/payments', operatorOnly, form, async (req, res) => {
    const paidOn = dateIn(req.body.paid_on);
    if (paidOn > today()) throw new UserError('The payment date is in the future.');
    const amount = rupeesIn(req.body.amount, 'amount');
    await friendly(async () => await store.recordPayment(req.pharmacy.id, { amount, paidOn, note: text(req.body.note, 200), by: req.user.name }));
    res.redirect(`/portal/${req.pharmacy.id}/billing?done=paid`);
  });
  admin.post('/:id/domain', operatorOnly, form, async (req, res) => {
    const renews = dateIn(req.body.renews, { optional: true });
    await friendly(async () => {
      const domain = cleanDomain(text(req.body.domain));
      if (domain && domain === new URL(baseUrl).hostname.replace(/^www\./, '')) throw new Error('That is the main address of this system.');
      await store.saveDomain(req.pharmacy.id, domain, renews);
    });
    res.redirect(`/portal/${req.pharmacy.id}/billing?done=domain`);
  });
  admin.post('/:id/domain/check', operatorOnly, async (req, res) => {
    if (!req.pharmacy.domain) throw new UserError('Save a domain first.');
    const problem = await checkDomain(req.pharmacy.domain, marker(req.pharmacy), fetcher);
    await store.setDomainOk(req.pharmacy.id, problem ? 0 : 1);
    if (problem) { res.status(400); return billing(req, res, { error: problem }); }
    res.redirect(`/portal/${req.pharmacy.id}/billing?done=connected`);
  });
  admin.get('/:id/upload', async (req, res) => uploads(req, res));

  admin.get('/:id/orders', async (req, res) => {
    const open = req.query.show !== 'closed';
    send(res, ordersPage({ user: req.user, p: req.pharmacy, open, orders: await store.orders(req.pharmacy.id, open) }));
  });
  admin.param('orderId', async (req, res, next, id) => {
    req.order = /^\d{1,15}$/.test(id) ? await store.order(req.pharmacy.id, Number(id)) : undefined;
    next(req.order ? undefined : new UserError('Page not found.', 404));
  });
  const showOrder = (req, res, extra) => send(res, orderPage({ user: req.user, p: req.pharmacy, o: req.order, trackUrl: `${urlFor(req.pharmacy)}/order/${req.order.token}`, ...extra }));
  admin.get('/:id/orders/:orderId', async (req, res) => showOrder(req, res, { notice: notice(req) }));
  admin.post('/:id/orders/:orderId', form, async (req, res) => {
    const { status } = req.body;
    if (!Object.hasOwn(ORDER_STATUS, status ?? '')) throw new UserError('Choose a status.');
    const reply = text(req.body.reply, 500);
    const needsRx = JSON.parse(req.order.lines).some((l) => l.rx) && !req.order.rx_checked_by && !req.body.rx;
    if (needsRx && ['confirmed', 'ready', 'done'].includes(status)) {
      res.status(400);
      req.order = { ...req.order, reply };
      return showOrder(req, res, { chosen: status, error: 'A registered pharmacist must check the prescription before this order is confirmed.' });
    }
    await store.setOrder(req.pharmacy.id, req.order.id, { status, reply, rxCheckedBy: req.body.rx ? req.user.name : null });
    res.redirect(`/portal/${req.pharmacy.id}/orders/${req.order.id}?done=order`);
  });

  admin.get('/:id/staff', async (req, res) => send(res, staffPage({ user: req.user, p: req.pharmacy, staff: await store.staff(req.pharmacy.id), notice: notice(req) })));
  admin.post('/:id/staff', form, async (req, res) => {
    await friendly(async () => await createUser(db, { email: text(req.body.email), name: text(req.body.name, 100), password: String(req.body.password ?? ''), role: 'pharmacy', pharmacyId: req.pharmacy.id }));
    res.redirect(`/portal/${req.pharmacy.id}/staff?done=login`);
  });
  admin.param('userId', async (req, res, next, id) => {
    req.member = (await store.staff(req.pharmacy.id)).find((s) => String(s.id) === id && s.id !== req.user.id);
    next(req.member ? undefined : new UserError('Page not found.', 404));
  });
  admin.post('/:id/staff/:userId/remove', async (req, res) => {
    await store.removeStaff(req.pharmacy.id, req.member.id);
    res.redirect(`/portal/${req.pharmacy.id}/staff?done=removed`);
  });
  admin.post('/:id/staff/:userId/password', operatorOnly, form, async (req, res) => {
    await friendly(async () => await setPassword(db, req.member.id, String(req.body.password ?? '')));
    res.redirect(`/portal/${req.pharmacy.id}/staff?done=password`);
  });

  admin.get('/:id/details', async (req, res) => send(res, detailsPage({ user: req.user, p: req.pharmacy })));
  admin.post('/:id/details', upload.single('photo'), async (req, res) => {
    const p = req.pharmacy;
    const fields = Object.fromEntries(['hospital_name', 'licence_nos', 'holder', 'address', 'district', 'phone', 'pharmacist_name', 'pharmacist_reg']
      .map((k) => [k, text(req.body[k])]));
    Object.assign(fields, {
      name: text(req.body.name, 120) || p.name, type: req.body.type === 'retail' ? 'retail' : 'hospital', show_prices: req.body.show_prices ? 1 : 0,
    });
    if (req.file) {
      if (req.file.size > 2 * 1024 * 1024) throw new UserError('The photo is larger than 2 MB.');
      await store.savePhoto(p.id, req.file.buffer, imageType(req.file.buffer));
    }
    await store.saveProfile(p.id, fields);
    res.redirect(`/portal/${p.id}?done=saved`);
  });
  admin.get('/:id/website', async (req, res) => send(res, websitePage({ user: req.user, p: req.pharmacy })));
  admin.post('/:id/website', upload.single('shop_photo'), async (req, res) => {
    const p = req.pharmacy;
    const whatsapp = text(req.body.whatsapp).replace(/\D/g, '').slice(-10);
    if (whatsapp && !/^[6-9]\d{9}$/.test(whatsapp)) throw new UserError('Enter a 10-digit WhatsApp number, or leave it empty.');
    if (req.file) {
      if (req.file.size > 4 * 1024 * 1024) throw new UserError('The photo is larger than 4 MB.');
      await store.saveShopPhoto(p.id, req.file.buffer, imageType(req.file.buffer));
    }
    await store.saveSite(p.id, {
      site_on: req.body.site_on ? 1 : 0, orders_on: req.body.orders_on ? 1 : 0, whatsapp,
      theme: Object.hasOwn(THEMES, req.body.theme ?? '') ? req.body.theme : 'green', tagline: text(req.body.tagline), hours: text(req.body.hours),
      delivery: text(req.body.delivery), about: text(req.body.about, 2000), areas: text(req.body.areas, 2000),
    });
    res.redirect(`/portal/${p.id}?done=saved`);
  });
  admin.get('/:id/medicines', async (req, res) => {
    const { q, page } = query(req);
    const found = (await store.workingRows(req.pharmacy.id)).map((r, row) => ({ ...r, row })).filter(matches(q)).sort((a, b) => a.brand.localeCompare(b.brand));
    send(res, stockPage({ user: req.user, p: req.pharmacy, edit: await store.openEdit(req.pharmacy.id), q, page, pages: Math.ceil(found.length / 50), total: found.length,
      rows: found.slice((page - 1) * 50, page * 50), undecided: await undecided(req.pharmacy.id), notice: notice(req) }));
  });
  const showMedicine = async (req, res, row, m, extra = {}) => {
    const saved = await store.product(req.pharmacy.id, productKey(m)) ?? guess(m);
    send(res, medicineForm({ user: req.user, p: req.pharmacy, row, m, category: saved.category, rule: saved.rule, featured: saved.featured, ...extra }));
  };
  const rowOf = async (req) => {
    const row = /^\d{1,6}$/.test(req.params.row) ? Number(req.params.row) : -1;
    if (!(await store.workingRows(req.pharmacy.id))[row]) throw new UserError('Page not found.', 404);
    return row;
  };
  admin.get('/:id/medicines/new', async (req, res) => showMedicine(req, res, null, { brand: '', generic: '', manufacturer: '', pack: '', qty: '', ptr: '', ptc: '', mrp: '' }));
  admin.get('/:id/medicines/:row', async (req, res) => { const row = await rowOf(req); showMedicine(req, res, row, (await store.workingRows(req.pharmacy.id))[row]); });
  admin.post('/:id/medicines/:row', form, async (req, res) => {
    const row = req.params.row === 'new' ? null : await rowOf(req);
    const priced = priceMode(req.pharmacy) === 'priced';
    const fields = Object.fromEntries(['brand', 'generic', 'manufacturer', 'pack', 'qty', 'ptc', 'mrp', ...(priced ? ['ptr'] : [])].map((k) => [k, text(req.body[k], 200)]));
    const { category, rule } = req.body;
    if (!CATEGORIES.some((c) => c.id === category) || !Object.hasOwn(RULES, rule ?? '')) throw new UserError('Choose a category and how it can be ordered.');
    const was = text(req.body.was, 200);
    try {
      await store.editRow(req.pharmacy, { row, was, fields, by: req.user.name });
    } catch (e) {
      res.status(400);
      return showMedicine(req, res, row, { ptr: '', ...fields, was }, { error: e.message, category, rule, featured: req.body.featured });
    }
    // On a new medicine the unchanged guess is not a pharmacist's decision, so it stays on the "to check" list.
    const key = productKey(fields);
    const first = await store.product(req.pharmacy.id, key) ?? guess(fields);
    const featured = req.body.featured ? 1 : 0;
    if (category !== first.category || rule !== first.rule || featured !== (first.featured ?? 0)) await store.saveProducts(req.pharmacy.id, [{ key, category, rule, featured }]);
    res.redirect(`/portal/${req.pharmacy.id}/medicines?done=edited`);
  });
  admin.post('/:id/medicines/:row/remove', form, async (req, res) => {
    await friendly(async () => await store.editRow(req.pharmacy, { row: await rowOf(req), was: text(req.body.was, 200), fields: null, by: req.user.name }));
    res.redirect(`/portal/${req.pharmacy.id}/medicines?done=edited`);
  });
  admin.get('/:id/rules', async (req, res) => {
    const { q, page } = query(req);
    const all = await store.products(req.pharmacy.id);
    const found = all.filter(matches(q)).sort((a, b) => a.decided - b.decided || a.brand.localeCompare(b.brand));
    send(res, medicinesPage({ user: req.user, p: req.pharmacy, q, page, pages: Math.ceil(found.length / 50), undecided: all.filter((m) => !m.decided).length,
      products: found.slice((page - 1) * 50, page * 50), notice: req.query.done ? 'Saved.' : '' }));
  });
  admin.post('/:id/rules', form, async (req, res) => {
    const known = new Set((await store.products(req.pharmacy.id)).map((m) => m.key));
    const rows = [];
    for (let n = 0; n < 50; n++) {
      const [key, category, rule] = ['key', 'category', 'rule'].map((f) => req.body[`${f}_${n}`]);
      if (known.has(key) && CATEGORIES.some((c) => c.id === category) && Object.hasOwn(RULES, rule ?? '')) rows.push({ key, category, rule, featured: req.body[`featured_${n}`] ? 1 : 0 });
    }
    await store.saveProducts(req.pharmacy.id, rows);
    res.redirect(`/portal/${req.pharmacy.id}/rules?done=1`);
  });
  admin.post('/:id/api-key', async (req, res) => {
    const apiKey = `ph_${randomBytes(24).toString('hex')}`;
    await store.saveApiKey(req.pharmacy.id, apiKey);
    uploads(req, res, apiKey);
  });
  admin.post('/:id/updates', upload.single('file'), async (req, res) => {
    if (!req.file) throw new UserError('Choose a stock file first.');
    const id = await friendly(async () => await store.addDraft(req.pharmacy, { text: decode(req.file.buffer), filename: req.file.originalname, source: 'upload', by: req.user.name }));
    res.redirect(`/portal/${req.pharmacy.id}/updates/${id}`);
  });
  admin.get('/:id/updates/:updateId', async (req, res) => {
    if (req.update.status !== 'draft') return res.redirect(`/portal/${req.pharmacy.id}/upload`);
    send(res, reviewPage({ user: req.user, p: req.pharmacy, update: req.update, review: await store.review(req.pharmacy, req.update) }));
  });
  admin.post('/:id/updates/:updateId/columns', form, async (req, res) => {
    await store.setMapping(req.update.id, Object.fromEntries(FIELDS.map((f) => [f.key, text(req.body[f.key])])));
    res.redirect(`/portal/${req.pharmacy.id}/updates/${req.update.id}`);
  });
  admin.post('/:id/updates/:updateId/publish', form, async (req, res) => {
    const approvedBy = text(req.body.approved_by, 100);
    if (!approvedBy || !req.body.confirm) throw new UserError('Enter who approved this list and tick the confirmation.');
    await friendly(async () => await store.publish(req.pharmacy, req.update.id, { by: req.user.name, approvedBy }));
    res.redirect(`/portal/${req.pharmacy.id}?done=published`);
  });
  admin.post('/:id/updates/:updateId/discard', async (req, res) => {
    await store.discard(req.pharmacy.id, req.update.id);
    res.redirect(`/portal/${req.pharmacy.id}?done=discarded`);
  });
  admin.get('/:id/updates/:updateId/list.csv', async (req, res) => {
    if (req.update.status !== 'published') throw new UserError('Page not found.', 404);
    const day = new Date(req.update.published_at + 5.5 * 3600e3).toISOString().slice(0, 10);
    res.attachment(`${req.pharmacy.slug}-${day}.csv`).type('text/csv').send(toCsv([
      ['Brand', 'Generic', 'Manufacturer', 'Pack', 'Stock', 'PTR', 'PTC', 'MRP'],
      ...(await store.items(req.update.id)).map((i) => [i.brand, i.generic, i.manufacturer, i.pack, i.qty, rupees(i.ptr), rupees(i.ptc), rupees(i.mrp)]),
    ]));
  });

  app.use((req, res, next) => next(new UserError('Page not found.', 404)));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status ?? (err instanceof multer.MulterError ? 400 : 500);
    if (status >= 500) console.error(err);
    const message = status >= 500 ? 'Something went wrong. Please try again.' : err.code === 'LIMIT_FILE_SIZE' ? 'That file is larger than 4 MB.' : err.message;
    res.status(status);
    if (req.path.startsWith('/api/')) return res.json({ error: message });
    send(res, layout({ title: status === 404 ? 'Page not found' : 'That did not work', user: req.user, error: status === 404 ? '' : message },
      html`<p><a href="${req.get('referer')?.startsWith(baseUrl) ? req.get('referer') : '/'}">Go back</a></p>`));
  });
  return app;
}

/** Jobs for every start of a real site. */
async function prepare(db, env) {
  await firstOperator(db, env.OPERATOR_EMAIL, env.OPERATOR_PASSWORD).catch((e) => console.error('The first operator login was not made:', e.message));
  if (env.SAMPLE_SHOP) await sampleShop(db, env.SAMPLE_SHOP === 'on').catch((e) => console.error('The sample shop was not changed:', e.message));
  const tidy = () => makeStore(db).clearOldOrders().catch((e) => console.error('Old orders were not cleared:', e.message));
  tidy();
  setInterval(tidy, 24 * 60 * 60 * 1000).unref();
  return db;
}

/** A real site on Vercel, which keeps its data in an online PostgreSQL server. */
function vercelSite(env) {
  let inner;
  const make = async () => createApp({
    db: await prepare(await openServerDb(env.DATABASE_URL), env), baseUrl: env.BASE_URL || `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`, trustProxy: 1, signup: env.SIGNUP !== 'off', setup: env.FIRST_SETUP === 'on',
  });
  const app = express();
  app.disable('x-powered-by');
  app.use(async (req, res, next) => {
    if (!env.DATABASE_URL) return res.status(503).type('text').send('This website has no database yet. Connect one in Vercel, then deploy again.');
    // A database that is still waking up must not leave this copy broken, so the next visitor tries again.
    inner ??= make().catch((e) => { inner = undefined; throw e; });
    let ready;
    try { ready = await inner; } catch (e) {
      console.error('The site could not start:', e.message);
      return res.status(503).type('text').send('The website is starting. Please try again in a minute.');
    }
    ready(req, res, next);
  });
  return app;
}

/** Without a database of its own, a site on Vercel can only be a demo, because Vercel keeps no files between runs. Each copy starts again from the sample data every hour. */
function vercelDemo() {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL ?? 'localhost';
  let inner, madeAt = 0;
  const fresh = async () => createApp({ db: await publicDemoDb(), baseUrl: `https://${host}`, trustProxy: 1, signup: false, demo: true });
  const app = express();
  app.disable('x-powered-by');
  app.use(async (req, res, next) => {
    if (Date.now() - madeAt > 60 * 60 * 1000) {
      madeAt = Date.now();
      inner = fresh();
      inner.catch(() => { madeAt = 0; });
    }
    (await inner)(req, res, next);
  });
  return app;
}

// REAL_SITE keeps a real site from turning into an open demo if its database is ever disconnected.
const realSite = !!(process.env.DATABASE_URL || process.env.REAL_SITE);
export default !process.env.VERCEL ? undefined : realSite ? vercelSite(process.env) : vercelDemo();

/** Starts the real app: on Amplify with its database, anywhere else with DATABASE_URL or a database folder on this computer. */
export async function start() {
  const { env } = process;
  const onAmplify = !!env.AMPLIFY_DATABASE_HOST;
  const port = Number(env.PORT ?? 3000);
  const baseUrl = env.BASE_URL || env.AMPLIFY_APP_URL || `http://localhost:${port}`;
  const db = await prepare(onAmplify ? await openAmplifyDb() : env.DATABASE_URL ? await openServerDb(env.DATABASE_URL) : await openDb(env.DB_PATH ?? 'data/pharmacy'), env);
  // Amplify puts four proxies in front of the app, so the visitor's address is the fourth from the end.
  createApp({ db, baseUrl, trustProxy: onAmplify ? 4 : env.TRUST_PROXY === '1' ? 1 : false, signup: env.SIGNUP !== 'off', serverIp: env.SERVER_IP ?? '' })
    .listen(port, env.HOST ?? '127.0.0.1', () => console.log(`Running at ${baseUrl}`));
}

if (!process.env.VERCEL && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await start();
