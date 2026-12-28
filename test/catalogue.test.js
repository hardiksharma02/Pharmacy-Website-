import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalogue, guess } from '../lib/catalogue.js';

const rule = (generic, brand = 'X') => guess({ generic, brand }).rule;

test('restricted medicines stay at the counter, also in combinations and by brand text', () => {
  for (const g of ['Tramadol 50 mg + paracetamol', 'Cefixime 200 mg', 'Codeine syrup', 'Meropenem injection']) assert.equal(rule(g), 'counter', g);
  assert.equal(rule('', 'Alprazolam 0.25'), 'counter');
});

test('only clearly listed items are open; unknown ones wait for the shop', () => {
  assert.equal(rule('Paracetamol 500 mg'), 'open');
  assert.equal(rule('Paracetamol infusion 1 g'), 'rx');
  assert.equal(rule('Paracetamol 325 mg + ibuprofen 400 mg'), 'rx');
  assert.equal(rule('Something new'), 'ask');
});

test('batches are joined at the highest price and saved choices win', () => {
  const b = { brand: 'A', pack: '10', manufacturer: 'M', generic: 'Paracetamol 500 mg', qty: 2, mrp: 500, ptc: 400 };
  const [p, ...rest] = catalogue([b, { ...b, qty: 3, ptc: 450 }], [{ key: 'a-10-m', category: 'baby', rule: 'rx', featured: 1 }]);
  assert.equal(rest.length, 0);
  assert.deepEqual([p.qty, p.price, p.category, p.rule], [5, 450, 'baby', 'rx']);
});
