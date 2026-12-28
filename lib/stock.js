// Turns a billing-software export into checked stock rows.
import { parse } from 'csv-parse/sync';

export const FIELDS = [
  { key: 'brand', label: 'Brand name', aliases: ['brand', 'brand name', 'item', 'item name', 'product', 'product name', 'medicine', 'medicine name', 'particulars', 'description'] },
  { key: 'generic', label: 'Generic name (salt)', aliases: ['generic', 'generic name', 'salt', 'salt name', 'composition', 'content', 'molecule'] },
  { key: 'manufacturer', label: 'Manufacturer', aliases: ['manufacturer', 'mfg', 'mfr', 'mfd by', 'company', 'company name', 'marketed by', 'make'] },
  { key: 'pack', label: 'Pack', aliases: ['pack', 'packing', 'pack size', 'unit'] },
  { key: 'qty', label: 'Stock quantity', aliases: ['qty', 'quantity', 'stock', 'current stock', 'closing stock', 'closing', 'balance', 'stock qty', 'available'] },
  { key: 'ptr', label: 'Purchase price (PTR)', aliases: ['ptr', 'p rate', 'purchase rate', 'purchase price', 'pur rate', 'cost', 'cost price', 'price to retailer'] },
  { key: 'ptc', label: 'Patient price (PTC)', aliases: ['ptc', 's rate', 'sale rate', 'sale price', 'selling price', 'patient price', 'price to consumer', 'price to customer'] },
  { key: 'mrp', label: 'MRP', aliases: ['mrp', 'm r p', 'max retail price', 'maximum retail price'] },
];

const REQUIRED = {
  priced: ['brand', 'generic', 'manufacturer', 'qty', 'ptr', 'ptc'],
  basic: ['brand', 'qty'],
};
export const requiredFields = (mode) => REQUIRED[mode];
export const MAX_ROWS = 20000;

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function decode(buffer) {
  if (buffer.includes(0)) {
    throw new Error('This looks like an Excel or other binary file. Open it in Excel, choose Save As, and pick CSV.');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

/** Finds the header row (exports often start with title lines) and returns {headers, rows}. */
export function readTable(text) {
  const firstLines = text.split(/\r?\n/, 15).join('\n');
  const count = (ch) => firstLines.split(ch).length;
  const delimiter = [',', '\t', ';', '|'].reduce((a, b) => (count(b) > count(a) ? b : a));
  let records;
  try {
    records = parse(text, {
      bom: true, delimiter, relax_column_count: true, relax_quotes: true,
      skip_empty_lines: true, trim: true, info: true,
    });
  } catch {
    throw new Error('Could not read this file as a table. Export it again as CSV.');
  }
  const known = new Set(FIELDS.flatMap((f) => f.aliases));
  const score = (r) => r.record.filter((c) => known.has(norm(c))).length;
  let headerAt = 0;
  records.slice(0, 15).forEach((r, i) => { if (score(r) > score(records[headerAt])) headerAt = i; });
  if (!records[headerAt] || records[headerAt].record.length < 2) {
    throw new Error('No table found in this file. It needs a heading row and one medicine per row.');
  }
  const rows = records.slice(headerAt + 1)
    .filter((r) => r.record.some((c) => c !== ''))
    .map((r) => ({ line: r.info.lines, cells: r.record }));
  if (!rows.length) throw new Error('The file has a heading row but no medicines.');
  if (rows.length > MAX_ROWS) throw new Error(`The file has more than ${MAX_ROWS} rows.`);
  return { headers: records[headerAt].record, rows };
}

/** Field → header text. A mapping saved from last week wins over the guess. */
export function chooseMapping(headers, saved = {}) {
  const mapping = {};
  for (const f of FIELDS) {
    if (saved[f.key] === '') { mapping[f.key] = ''; continue; }
    if (headers.includes(saved[f.key])) { mapping[f.key] = saved[f.key]; continue; }
    mapping[f.key] = f.aliases.map((a) => headers.find((h) => norm(h) === a)).find(Boolean) ?? '';
  }
  return mapping;
}

function toPaise(text) {
  const s = text.replace(/₹|rs\.?|inr|,|\s/gi, '');
  return /^\d+(\.\d+)?$/.test(s) ? Math.round(Number(s) * 100) : NaN;
}

/** The published list as a table again, so staff can change single medicines and publish through the same checks. */
export const EDIT_MAPPING = { brand: 'Brand', generic: 'Generic', manufacturer: 'Manufacturer', pack: 'Pack', qty: 'Stock', ptr: 'PTR', ptc: 'PTC', mrp: 'MRP' };
const quote = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ')}"`;
export const toTable = (rows) => [Object.values(EDIT_MAPPING), ...rows.map((r) => Object.keys(EDIT_MAPPING).map((k) => r[k]))]
  .map((r) => r.map(quote).join(',')).join('\n') + '\n';
export function fromTable(text) {
  const { headers, rows } = readTable(text);
  return rows.map(({ cells }) => Object.fromEntries(Object.entries(EDIT_MAPPING).map(([k, h]) => [k, cells[headers.indexOf(h)] ?? ''])));
}

const itemKey = (i) => [i.brand, i.pack, i.manufacturer].map(norm).join('|');
export const rupees = (p) => (p == null ? '' : (p / 100).toFixed(2));

/** Checks every row. Errors block publishing; warnings only need a look. */
export function checkRows({ headers, rows }, mapping, mode) {
  const errors = [];
  const warnings = [];
  const items = [];
  const label = (key) => FIELDS.find((f) => f.key === key).label;
  for (const key of requiredFields(mode)) {
    if (!headers.includes(mapping[key])) errors.push({ line: null, text: `Choose the column for ${label(key)}.` });
  }
  if (errors.length) return { items, errors, warnings };

  const at = Object.fromEntries(FIELDS.map((f) => [f.key, headers.indexOf(mapping[f.key])]));
  const seen = new Map();
  for (const { line, cells } of rows) {
    const get = (key) => (at[key] < 0 ? '' : (cells[at[key]] ?? '').trim());
    const item = { brand: get('brand'), generic: get('generic'), manufacturer: get('manufacturer'), pack: get('pack') };
    const bad = (text) => errors.push({ line, text });
    const warn = (text) => warnings.push({ line, text });
    const name = item.brand || 'This row';
    const before = errors.length;

    for (const key of requiredFields(mode)) {
      if (get(key)) continue;
      // The order's price list also covers devices and nutraceuticals, which may have no generic name.
      if (key === 'generic') warn(`${name}: generic name is empty. Fine for a device or supplement, but add it for a medicine.`);
      else bad(`${name}: ${label(key)} is empty.`);
    }
    const qty = Number(get('qty').replace(/,/g, ''));
    if (get('qty') && !Number.isFinite(qty)) bad(`${name}: stock quantity “${get('qty')}” is not a number.`);
    if (qty < 0) warn(`${name}: stock is negative (${qty}), so it will be shown as 0.`);
    item.qty = Math.max(0, qty);
    for (const key of ['mrp', 'ptr', 'ptc']) {
      const text = get(key);
      item[key] = text ? toPaise(text) : null;
      if (Number.isNaN(item[key])) bad(`${name}: ${label(key)} “${text}” is not a price.`);
    }
    if (item.mrp != null && item.ptc > item.mrp) bad(`${name}: patient price ₹${rupees(item.ptc)} is above MRP ₹${rupees(item.mrp)}.`);
    if (item.ptr != null && item.ptc != null && item.ptc < item.ptr) warn(`${name}: patient price ₹${rupees(item.ptc)} is below purchase price ₹${rupees(item.ptr)}.`);
    if (seen.has(itemKey(item)) && item.brand) warn(`${name}: also on line ${seen.get(itemKey(item))}. Fine if these are different batches.`);
    seen.set(itemKey(item), line);
    if (errors.length === before) items.push(item);
  }
  return { items, errors, warnings };
}

/** What changed since the last published list. */
export function compare(previous, next) {
  const old = new Map(previous.map((i) => [itemKey(i), i]));
  const now = new Map(next.map((i) => [itemKey(i), i]));
  const kept = [...now].filter(([k]) => old.has(k));
  const priceField = next.some((i) => i.ptc != null) ? 'ptc' : 'mrp';
  return {
    added: [...now].filter(([k]) => !old.has(k)).map(([, i]) => i),
    removed: [...old].filter(([k]) => !now.has(k)).map(([, i]) => i),
    restocked: kept.filter(([k, i]) => old.get(k).qty !== i.qty).map(([k, i]) => ({ brand: i.brand, from: old.get(k).qty, to: i.qty })),
    repriced: kept.filter(([k, i]) => old.get(k)[priceField] !== i[priceField])
      .map(([k, i]) => ({ brand: i.brand, from: old.get(k)[priceField], to: i[priceField] })),
  };
}

/** A leading = + - @ would run as a formula when the CSV is opened in Excel. */
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows) => '\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
