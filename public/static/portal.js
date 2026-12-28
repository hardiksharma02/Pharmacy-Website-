// Small helpers for the staff portal. Every page also works without them.
for (const table of document.querySelectorAll('table.list')) {
  const heads = [...table.querySelectorAll('thead th')].map((th) => (th.querySelector('.sr') ? '' : th.textContent.trim()));
  for (const row of table.tBodies[0].rows) [...row.cells].forEach((cell, n) => { if (n) cell.dataset.label = heads[n] ?? ''; });
  table.classList.add('stack');
}

const tab = document.querySelector('.tabs [aria-current]');
if (tab) tab.parentElement.scrollLeft = tab.offsetLeft - 60;

const problem = document.querySelector('.alert[role=alert]');
if (problem) { problem.tabIndex = -1; problem.focus(); }

// Leaving a half-filled form asks first.
let unsaved = false;
document.addEventListener('input', (e) => { if (e.target.closest('form[method=post]')) unsaved = true; });
addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); });

document.addEventListener('submit', (e) => {
  const form = e.target;
  if (form.method !== 'post') return;
  const button = form.querySelector('button:not([type=button])');
  if (button?.getAttribute('aria-busy') === 'true') return e.preventDefault();
  if (form.dataset.confirm && !confirm(form.dataset.confirm)) return e.preventDefault();
  unsaved = false;
  button?.setAttribute('aria-busy', 'true');
});
// Coming back with the Back button shows the page as it was, so its buttons must work again.
addEventListener('pageshow', () => document.querySelectorAll('[aria-busy]').forEach((b) => b.removeAttribute('aria-busy')));

for (const input of document.querySelectorAll('input[type=password]')) {
  const show = document.createElement('button');
  Object.assign(show, { type: 'button', className: 'link show', textContent: 'Show password' });
  show.addEventListener('click', () => {
    const hidden = input.type === 'password';
    input.type = hidden ? 'text' : 'password';
    show.textContent = hidden ? 'Hide password' : 'Show password';
  });
  (input.closest('label') ?? input).after(show);
}
