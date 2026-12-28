// Pharmacy records and stock updates. Every query here is scoped by pharmacy id.
import { sha256 } from './auth.js';
import { catalogue } from './catalogue.js';
import { nextPaidUntil } from './billing.js';
import { checkRows, chooseMapping, compare, EDIT_MAPPING, fromTable, readTable, rupees, toTable } from './stock.js';

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const priceMode = (p) => (p.type === 'hospital' || p.show_prices ? 'priced' : 'basic');

const COLUMNS = `p.id, p.slug, p.type, p.name, p.hospital_name, p.licence_nos, p.holder, p.address, p.district,
  p.phone, p.pharmacist_name, p.pharmacist_reg, p.show_prices, p.photo IS NOT NULL AS has_photo,
  p.shop_photo IS NOT NULL AS has_shop_photo, p.site_on, p.orders_on, p.theme, p.tagline, p.about, p.whatsapp, p.hours, p.delivery, p.areas, p.mapping,
  p.api_key_hash IS NOT NULL AS has_api_key, p.live, p.domain, p.domain_ok, p.domain_renews, p.plan_id, p.paid_until,
  (SELECT name FROM plans WHERE plans.id = p.plan_id) AS plan_name, (SELECT price FROM plans WHERE plans.id = p.plan_id) AS plan_price,
  (SELECT months FROM plans WHERE plans.id = p.plan_id) AS plan_months,
  (SELECT COUNT(*) FROM orders o WHERE o.pharmacy_id = p.id AND o.status = 'new') AS new_orders`;
const PROFILE = ['type', 'name', 'hospital_name', 'licence_nos', 'holder', 'address', 'district', 'phone',
  'pharmacist_name', 'pharmacist_reg', 'show_prices'];

const SITE = ['site_on', 'orders_on', 'theme', 'tagline', 'about', 'whatsapp', 'hours', 'delivery', 'areas'];

export const missingDetails = (p) => [
  ['licence_nos', 'drug licence numbers'], ['holder', 'licence holder'], ['address', 'address'],
  ['pharmacist_name', 'pharmacist name'], ['pharmacist_reg', 'pharmacist registration number'],
  ['has_photo', 'pharmacist photo'],
].filter(([k]) => !p[k]).map(([, label]) => label);

export function freshness(publishedAt, now = Date.now()) {
  if (!publishedAt) return { state: 'none' };
  const dueAt = publishedAt + WEEK_MS;
  if (now > dueAt) return { state: 'late', dueAt };
  return { state: dueAt - now < 2 * 24 * 60 * 60 * 1000 ? 'soon' : 'ok', dueAt };
}

export function makeStore(db) {
  const { one, all, run } = db;
  const insert = async (sql, ...a) => (await one(`${sql} RETURNING id`, ...a)).id;
  /** Runs the steps together. Holding the pharmacy's row makes two people changing one pharmacy take turns. */
  const together = (id, fn) => db.transaction(async (tx) => {
    await tx.one('SELECT 1 FROM pharmacies WHERE id = ? FOR UPDATE', id);
    return fn(makeStore(tx), tx);
  });

  const store = {
    byId: (id) => one(`SELECT ${COLUMNS} FROM pharmacies p WHERE p.id = ?`, id),
    bySlug: (slug) => one(`SELECT ${COLUMNS} FROM pharmacies p WHERE p.slug = ?`, slug),
    byApiKey: (key) => one(`SELECT ${COLUMNS} FROM pharmacies p WHERE p.api_key_hash = ?`, sha256(key)),
    photo: (slug) => one('SELECT photo, photo_type FROM pharmacies WHERE slug = ? AND photo IS NOT NULL', slug),

    list: () => all(`SELECT ${COLUMNS},
        (SELECT MAX(published_at) FROM updates u WHERE u.pharmacy_id = p.id AND u.status = 'published') AS published_at,
        (SELECT COUNT(*) FROM updates u WHERE u.pharmacy_id = p.id AND u.status = 'draft') AS drafts
      FROM pharmacies p ORDER BY published_at NULLS FIRST, p.name`),

    async create(fields, live = 1) {
      const base = fields.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'pharmacy';
      let slug = base;
      for (let n = 2; await one('SELECT 1 FROM pharmacies WHERE slug = ?', slug); n++) slug = `${base}-${n}`;
      return insert('INSERT INTO pharmacies (slug,type,name,created_at,site_on,live) VALUES (?,?,?,?,1,?)',
        slug, fields.type, fields.name, Date.now(), live);
    },
    // The slug never changes: it is printed in the QR code on the counter.
    saveProfile: (id, f) => run(`UPDATE pharmacies SET ${PROFILE.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
      ...PROFILE.map((k) => f[k]), id),
    savePhoto: (id, buffer, type) => run('UPDATE pharmacies SET photo = ?, photo_type = ? WHERE id = ?', buffer, type, id),
    saveSite: (id, f) => run(`UPDATE pharmacies SET ${SITE.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...SITE.map((k) => f[k]), id),
    saveShopPhoto: (id, buffer, type) => run('UPDATE pharmacies SET shop_photo = ?, shop_photo_type = ? WHERE id = ?', buffer, type, id),
    shopPhoto: (slug) => one('SELECT shop_photo AS photo, shop_photo_type AS photo_type FROM pharmacies WHERE slug = ? AND shop_photo IS NOT NULL', slug),
    async products(id) {
      const last = await store.latest(id);
      return last ? catalogue(...await Promise.all([store.items(last.id), all('SELECT * FROM products WHERE pharmacy_id = ?', id)])) : [];
    },
    product: (id, key) => one('SELECT * FROM products WHERE pharmacy_id = ? AND key = ?', id, key),
    setLive: (id, live) => run('UPDATE pharmacies SET live = ? WHERE id = ?', live, id),

    byDomain: (domain) => one(`SELECT ${COLUMNS} FROM pharmacies p WHERE p.domain = ?`, domain),
    /** A changed domain has to be checked again before anyone is sent to it. */
    async saveDomain(id, domain, renews) {
      const other = domain && await one('SELECT name FROM pharmacies WHERE domain = ? AND id != ?', domain, id);
      if (other) throw new Error(`${other.name} already uses that domain.`);
      await run('UPDATE pharmacies SET domain_ok = CASE WHEN domain IS NOT DISTINCT FROM ?::text THEN domain_ok ELSE 0 END, domain = ?, domain_renews = ? WHERE id = ?', domain || null, domain || null, renews || null, id);
    },
    setDomainOk: (id, ok) => run('UPDATE pharmacies SET domain_ok = ? WHERE id = ?', ok, id),

    plans: () => all('SELECT *, (SELECT COUNT(*) FROM pharmacies p WHERE p.plan_id = plans.id) AS used FROM plans ORDER BY active DESC, id'),
    savePlan: (f) => (f.id
      ? run('UPDATE plans SET name = ?, price = ?, months = ?, about = ?, active = ? WHERE id = ?', f.name, f.price, f.months, f.about, f.active, f.id)
      : run('INSERT INTO plans (name, price, months, about) VALUES (?,?,?,?)', f.name, f.price, f.months, f.about)),
    setBilling: (id, planId, paidUntil) => run('UPDATE pharmacies SET plan_id = ?, paid_until = ? WHERE id = ?', planId, paidUntil || null, id),
    payments: (id) => all('SELECT * FROM payments WHERE pharmacy_id = ? ORDER BY id DESC', id),
    recordPayment: (id, { amount, paidOn, note, by }) => together(id, async (s, tx) => {
      const p = await s.byId(id);
      if (!p.plan_id) throw new Error('Choose a plan first.');
      const until = nextPaidUntil(p.paid_until, paidOn, p.plan_months);
      await tx.run('INSERT INTO payments (pharmacy_id,plan_name,amount,paid_on,paid_until,note,recorded_by,recorded_at) VALUES (?,?,?,?,?,?,?,?)', id, p.plan_name, amount, paidOn, until, note, by, Date.now());
      await tx.run('UPDATE pharmacies SET paid_until = ? WHERE id = ?', until, id);
    }),

    staff: (id) => all('SELECT id, name, email FROM users WHERE pharmacy_id = ? ORDER BY id', id),
    removeStaff: (id, userId) => together(id, async (s, tx) => {
      if (!await tx.one('SELECT 1 FROM users WHERE id = ? AND pharmacy_id = ?', userId, id)) return;
      await tx.run('DELETE FROM sessions WHERE user_id = ?', userId);
      await tx.run('DELETE FROM users WHERE id = ?', userId);
    }),

    // ---- Changing single medicines: edits collect in one unpublished list ----
    openEdit: (id) => one("SELECT * FROM updates WHERE pharmacy_id = ? AND status = 'draft' AND source = 'edit' ORDER BY id DESC LIMIT 1", id),
    async workingRows(id) {
      const edit = await store.openEdit(id);
      if (edit) return fromTable(edit.raw);
      const last = await store.latest(id);
      return last ? (await store.items(last.id)).map((i) => ({ ...i, qty: String(i.qty), ptr: rupees(i.ptr), ptc: rupees(i.ptc), mrp: rupees(i.mrp) })) : [];
    },
    /** row: position in the list, or null for a new medicine. fields: null removes it. was: brand shown when the form opened. */
    editRow: (pharmacy, { row, was, fields, by }) => together(pharmacy.id, async (s, tx) => {
      const rows = await s.workingRows(pharmacy.id);
      if (row != null && rows[row]?.brand !== was) throw new Error('The list changed while you were editing. Open the medicine again.');
      if (row == null) rows.push(fields);
      else if (fields) rows[row] = { ...rows[row], ...fields };
      else rows.splice(row, 1);
      if (!rows.length) throw new Error('The list needs at least one medicine. Set its stock to 0 instead.');
      const text = toTable(rows);
      const { errors } = checkRows(readTable(toTable(fields ? [fields] : rows.slice(0, 1))), EDIT_MAPPING, priceMode(pharmacy));
      if (fields && errors.length) throw new Error(errors.map((e) => e.text).join(' '));
      const edit = await s.openEdit(pharmacy.id);
      if (edit) await tx.run('UPDATE updates SET raw = ?, sha256 = ? WHERE id = ?', text, sha256(text), edit.id);
      else {
        await tx.run(`INSERT INTO updates (pharmacy_id,status,source,filename,raw,sha256,mapping,created_at,created_by)
          VALUES (?,'draft','edit','Changes made in the portal',?,?,?,?,?)`, pharmacy.id, text, sha256(text), JSON.stringify(EDIT_MAPPING), Date.now(), by);
      }
    }),

    // ---- Orders ----
    addOrder: (id, o) => insert('INSERT INTO orders (pharmacy_id,token,name,phone,address,note,lines,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      id, o.token, o.name, o.phone, o.address, o.note, JSON.stringify(o.lines), Date.now(), Date.now()),
    orders: (id, open) => all(`SELECT * FROM orders WHERE pharmacy_id = ? AND status ${open ? '' : 'NOT'} IN ('new','confirmed','ready') ORDER BY id DESC LIMIT 200`, id),
    order: (id, orderId) => one('SELECT * FROM orders WHERE id = ? AND pharmacy_id = ?', orderId, id),
    orderByToken: (id, token) => one('SELECT * FROM orders WHERE token = ? AND pharmacy_id = ?', token, id),
    setOrder: (id, orderId, { status, reply, rxCheckedBy }) => run(`UPDATE orders SET status = ?, reply = ?,
      rx_checked_by = COALESCE(rx_checked_by, ?), updated_at = ? WHERE id = ? AND pharmacy_id = ?`, status, reply, rxCheckedBy, Date.now(), orderId, id),
    /** Orders hold names, phone numbers and medicines, so they are not kept for ever. */
    clearOldOrders: async (days = 90) => (await run('DELETE FROM orders WHERE updated_at < ? RETURNING id', Date.now() - days * 24 * 60 * 60 * 1000)).length,
    saveProducts: (id, rows) => run(`INSERT INTO products (pharmacy_id,key,category,rule,featured)
        SELECT ?::bigint, key, category, rule, featured FROM jsonb_to_recordset(?::jsonb) AS r(key text, category text, rule text, featured bigint)
      ON CONFLICT (pharmacy_id, key) DO UPDATE SET category = excluded.category, rule = excluded.rule, featured = excluded.featured`,
      id, JSON.stringify([...new Map(rows.map((r) => [r.key, r])).values()])),
    saveApiKey: (id, key) => run('UPDATE pharmacies SET api_key_hash = ? WHERE id = ?', sha256(key), id),

    latest: (id) => one(`SELECT id, published_at, item_count FROM updates
      WHERE pharmacy_id = ? AND status = 'published' ORDER BY published_at DESC, id DESC LIMIT 1`, id),
    history: (id) => all(`SELECT id, status, source, filename, sha256, created_at, created_by, published_at,
        published_by, approved_by, item_count FROM updates
      WHERE pharmacy_id = ? AND status != 'discarded' ORDER BY id DESC LIMIT 200`, id),
    update: (id, updateId) => one('SELECT * FROM updates WHERE id = ? AND pharmacy_id = ?', updateId, id),
    items: (updateId) => all('SELECT * FROM items WHERE update_id = ? ORDER BY lower(brand), id', updateId),

    async search(updateId, q, page, size) {
      const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      const where = `update_id = ? AND (brand ILIKE ? OR generic ILIKE ? OR manufacturer ILIKE ?)`;
      const args = [updateId, like, like, like];
      const [count, items] = await Promise.all([
        one(`SELECT COUNT(*) AS n FROM items WHERE ${where}`, ...args),
        all(`SELECT * FROM items WHERE ${where} ORDER BY lower(brand), id LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size),
      ]);
      return { total: count.n, items };
    },

    async addDraft(pharmacy, { text, filename, source, by }) {
      const { headers } = readTable(text);
      const mapping = chooseMapping(headers, JSON.parse(pharmacy.mapping));
      return insert(`INSERT INTO updates (pharmacy_id,status,source,filename,raw,sha256,mapping,created_at,created_by)
          VALUES (?,'draft',?,?,?,?,?,?,?)`,
        pharmacy.id, source, filename.slice(0, 200), text, sha256(text), JSON.stringify(mapping), Date.now(), by);
    },
    setMapping: (updateId, mapping) => run(`UPDATE updates SET mapping = ? WHERE id = ? AND status = 'draft'`,
      JSON.stringify(mapping), updateId),
    discard: (id, updateId) => run(`UPDATE updates SET status = 'discarded', raw = ''
      WHERE id = ? AND pharmacy_id = ? AND status = 'draft'`, updateId, id),

    async review(pharmacy, update) {
      const table = readTable(update.raw);
      const mapping = JSON.parse(update.mapping);
      const result = checkRows(table, mapping, priceMode(pharmacy));
      const last = await store.latest(pharmacy.id);
      // Rows with errors are left out of items, so comparing then would report them as removed.
      const changes = last && !result.errors.length ? compare(await store.items(last.id), result.items) : null;
      return { ...result, headers: table.headers, mapping, rowCount: table.rows.length, changes };
    },

    publish(pharmacy, updateId, { by, approvedBy }) {
      return together(pharmacy.id, async (s, tx) => {
        const update = await s.update(pharmacy.id, updateId);
        if (update?.status !== 'draft') throw new Error('This update has already been published or discarded.');
        const missing = missingDetails(pharmacy);
        if (missing.length) throw new Error(`Add these details first: ${missing.join(', ')}.`);
        const { items, errors, mapping } = await s.review(pharmacy, update);
        if (errors.length) throw new Error('Fix the errors in this file before publishing.');
        // Without a price list, purchase prices must never be stored. A shop website may show its selling price.
        const priced = priceMode(pharmacy) === 'priced';
        await tx.run(`INSERT INTO items (update_id,brand,generic,manufacturer,pack,qty,mrp,ptr,ptc)
          SELECT ?::bigint, brand, generic, manufacturer, pack, qty, mrp, ptr, ptc FROM jsonb_to_recordset(?::jsonb)
            AS r(brand text, generic text, manufacturer text, pack text, qty double precision, mrp bigint, ptr bigint, ptc bigint)`,
          updateId, JSON.stringify(items.map((i) => ({ ...i, ptr: priced ? i.ptr : null, ptc: priced || pharmacy.site_on ? i.ptc : null }))));
        await tx.run(`UPDATE updates SET status = 'published', published_at = ?, published_by = ?, approved_by = ?, item_count = ? WHERE id = ?`,
          Date.now(), by, approvedBy, items.length, updateId);
        if (update.source !== 'edit') await tx.run('UPDATE pharmacies SET mapping = ? WHERE id = ?', JSON.stringify(mapping), pharmacy.id);
        // Unpublished single edits were based on the old list, so a newer list replaces them.
        await tx.run("UPDATE updates SET status = 'discarded', raw = '' WHERE pharmacy_id = ? AND status = 'draft' AND source = 'edit' AND id != ?", pharmacy.id, updateId);
        return items.length;
      });
    },
  };
  return store;
}
