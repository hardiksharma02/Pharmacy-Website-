// The customer's list lives only in their own browser. Nothing is sent until they press send in WhatsApp.
const key = `list:${document.body.dataset.shop}`;
const read = () => {
  try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : []; } catch { return []; }
};
let list = read();
const count = () => {
  const n = list.reduce((sum, i) => sum + i.n, 0);
  for (const b of document.querySelectorAll('[data-count]')) b.textContent = n ? String(n) : '';
};
const save = () => { try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* private window: keep it for this page */ } count(); };

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-add]');
  if (!b) return;
  const { add, name, pack, rx } = b.dataset;
  const found = list.find((i) => i.key === add);
  if (found) found.n = Math.min(99, found.n + 1);
  else list.push({ key: add, name, pack, rx: rx === '1', n: 1 });
  save();
  const label = b.dataset.label ?? b.textContent;
  b.dataset.label = label;
  b.textContent = `${label} ✓ ${list.find((i) => i.key === add).n}`;
});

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
    del.addEventListener('click', () => { list = list.filter((x) => x !== i); save(); draw(); });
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
