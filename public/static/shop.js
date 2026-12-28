// The customer's list lives only in their own browser. Nothing is sent until they press send in WhatsApp.
const key = `list:${document.body.dataset.shop}`;
const read = () => {
  try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : []; } catch { return []; }
};
let list = read();
const body = document.body.dataset;
const say = (text) => { const el = document.querySelector('[data-say]'); if (el) el.textContent = text; };
const count = () => {
  const n = list.reduce((sum, i) => sum + i.n, 0);
  for (const b of document.querySelectorAll('[data-count]')) b.textContent = n ? String(n) : '';
  const bar = document.querySelector('[data-listbar]');
  if (bar) bar.hidden = !n;
  for (const add of document.querySelectorAll('[data-add]')) showStepper(add);
};
const save = () => { try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* private window: keep it for this page */ } count(); };

/** Once a medicine is in the list, its Add button becomes minus, number, plus. */
function showStepper(add) {
  const n = list.find((i) => i.key === add.dataset.add)?.n ?? 0;
  let box = add.nextElementSibling?.matches('.stepper') ? add.nextElementSibling : null;
  add.hidden = n > 0;
  if (!n) return box?.remove();
  if (!box) {
    box = document.createElement('span');
    box.className = 'stepper';
    const button = (text, label, by) => {
      const b = document.createElement('button');
      Object.assign(b, { type: 'button', textContent: text, ariaLabel: `${label}: ${add.dataset.name}` });
      b.addEventListener('click', () => change(add, by));
      return b;
    };
    box.append(button('−', body.less, -1), document.createElement('b'), button('+', body.more, 1));
    add.after(box);
  }
  box.querySelector('b').textContent = n;
}

function change(add, by) {
  const { name, pack, rx } = add.dataset;
  const found = list.find((i) => i.key === add.dataset.add);
  if (found) found.n = Math.min(99, found.n + by);
  else list.push({ key: add.dataset.add, name, pack, rx: rx === '1', n: 1 });
  list = list.filter((i) => i.n > 0);
  save();
  const n = list.find((i) => i.key === add.dataset.add)?.n ?? 0;
  say(`${name}: ${n} ${body.inlist}`);
  // The pressed button may be gone now, so keep the keyboard where it was.
  if (!n) add.focus();
  else if (!found) add.nextElementSibling.lastElementChild.focus();
}
document.addEventListener('click', (e) => { const add = e.target.closest('[data-add]'); if (add) change(add, 1); });

const box = document.querySelector('#list');
function draw() {
  const { number, hello, remove, qty, rx } = box.dataset;
  box.hidden = !list.length;
  document.querySelector('#nolist').hidden = list.length > 0;
  box.querySelector('.order').replaceChildren(...list.map((i) => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = i.name;
    const small = document.createElement('small');
    small.textContent = [i.pack, i.rx && rx].filter(Boolean).join(' · ');
    name.append(small);
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', min: 1, max: 99, value: i.n, ariaLabel: `${qty}: ${i.name}` });
    input.addEventListener('change', () => { i.n = Math.min(99, Math.max(1, Math.round(Number(input.value)) || 1)); save(); draw(); });
    const del = document.createElement('button');
    Object.assign(del, { type: 'button', className: 'link', textContent: remove });
    del.ariaLabel = `${remove}: ${i.name}`;
    del.addEventListener('click', () => {
      const before = list;
      list = list.filter((x) => x !== i);
      save();
      draw();
      const undo = document.querySelector('[data-undo]');
      undo.hidden = false;
      const button = undo.querySelector('button');
      button.onclick = () => { list = before; save(); draw(); undo.hidden = true; document.querySelector('#main').focus(); };
      button.focus();
    });
    li.append(name, input, del);
    return li;
  }));
  const needsRx = list.some((i) => i.rx);
  box.querySelector('[data-rxnote]').hidden = !needsRx;
  const lines = list.map((i, n) => `${n + 1}. ${i.name}${i.pack ? ` (${i.pack})` : ''} x ${i.n}${i.rx ? ` [${rx}]` : ''}`);
  box.querySelector('[name=lines]').value = JSON.stringify(list.map(({ key: k, n }) => ({ key: k, n })));
  const send = box.querySelector('[data-send]');
  if (send) send.href = `https://wa.me/${number}?text=${encodeURIComponent([hello, ...lines].join('\n'))}`;
}
// Arriving on the order page means the list was sent. Drop the marker so a later visit keeps a new list.
if (document.querySelector('[data-placed]') && new URLSearchParams(location.search).has('placed')) {
  list = [];
  save();
  const url = new URL(location.href);
  url.searchParams.delete('placed');
  history.replaceState(null, '', url);
}
if (box) draw();
count();
addEventListener('storage', (e) => { if (e.key === key) { list = read(); count(); if (box) draw(); } });
