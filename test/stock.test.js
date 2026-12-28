import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkRows, chooseMapping, compare, decode, readTable, toCsv } from '../lib/stock.js';

const HEAD = 'Item Name,Salt,Company,Closing Stock,P.Rate,S.Rate,M.R.P.\n';
const check = (text, mode = 'priced') => {
  const t = readTable(text);
  return checkRows(t, chooseMapping(t.headers), mode);
};

test('finds the headings under title lines and reads prices exactly', () => {
  const r = check(`My Pharmacy\nStock as on today\n\n${HEAD}Aaa,aa,Co,"1,200",₹10.10,"Rs. 1,019.99",1020\n`);
  assert.deepEqual(r.errors, []);
  assert.equal(r.items[0].qty, 1200);
  assert.equal(r.items[0].ptr, 1010);
  assert.equal(r.items[0].ptc, 101999);
});

test('blocks missing details, bad numbers and a price above MRP, with file line numbers', () => {
  const r = check(`${HEAD}A,a,,5,1,2,3\nB,b,Co,x,1,2,3\nC,c,Co,1,1,4,3\nD,d,Co,1,free,2,3\n`);
  assert.deepEqual(r.errors.map((e) => e.line), [2, 3, 4, 5]);
  assert.match(r.errors[2].text, /above MRP/);
  assert.equal(r.items.length, 0);
});

test('warns on negative stock and shows zero', () => {
  const r = check(`${HEAD}A,a,Co,-4,1,2,3\n`);
  assert.equal(r.items[0].qty, 0);
  assert.equal(r.warnings.length, 1);
});

test('a device without a generic name is allowed with a warning', () => {
  const r = check(`${HEAD}IV cannula,,Co,5,1,2,3\n`);
  assert.equal(r.items.length, 1);
  assert.match(r.warnings[0].text, /generic name/);
});

test('a medical store needs only name and stock; a hospital needs every column', () => {
  assert.equal(check('Product;Qty\nA;1\n', 'basic').items.length, 1);
  assert.equal(check('Product;Qty\nA;1\n').errors.length, 4);
});

test('a saved mapping wins, including a column deliberately left out', () => {
  const m = chooseMapping(['Item', 'MRP', 'Rate X'], { ptc: 'Rate X', mrp: '' });
  assert.equal(m.ptc, 'Rate X');
  assert.equal(m.mrp, '');
  assert.equal(m.brand, 'Item');
});

test('reports added, removed and repriced medicines', () => {
  const i = (brand, ptc) => ({ brand, pack: '', manufacturer: '', ptc });
  const c = compare([i('A', 1), i('B', 1)], [i('B', 2), i('C', 1)]);
  assert.deepEqual([c.added[0].brand, c.removed[0].brand, c.repriced[0].to], ['C', 'A', 2]);
});

test('rejects Excel files and defuses formulas in downloads', () => {
  assert.throws(() => decode(Buffer.from('PK\x03\x04\0\0')), /CSV/);
  assert.match(toCsv([['=1+1', 'a,b']]), /'=1\+1,"a,b"/);
});
