import { html, raw } from './html.js';
import { when } from './public-views.js';
import { daysUntil, dueState, PERIODS, planState, showDate, today } from './billing.js';
import { CATEGORIES, RULES } from './catalogue.js';
import { FIELDS, requiredFields, rupees } from './stock.js';
import { freshness, missingDetails, priceMode } from './store.js';

const NAV = [['', 'Home'], ['/orders', 'Orders'], ['/medicines', 'Medicines'], ['/upload', 'Upload stock'], ['/website', 'Website'], ['/details', 'Licence details'], ['/staff', 'Logins']];

export const layout = ({ title, user, p, at, error, notice }, body) => html`${raw('<!doctype html>')}<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}${p && p.name !== title && ` | ${p.name}`}</title>
<meta name="theme-color" content="#ffffff"><link rel="icon" href="/static/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/static/style.css"><script src="/static/portal.js" defer></script></head><body class="portal">
<a class="skip" href="#main">Skip to content</a>
<header class="bar"><div class="wrap"><a class="home" href="${user ? '/portal' : '/'}"><svg viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="7" fill="#0b5d4e"/><path d="M12 7h4v5h5v4h-5v5h-4v-5H7v-4h5z" fill="#fff"/></svg>${!user ? 'Pharmacy portal' : user.role === 'operator' ? 'All pharmacies' : p?.name ?? 'My pharmacy'}</a>
${user && html`<form method="post" action="/logout">${user.role === 'operator' && html`<a href="/portal/plans">Plans</a>`}<a href="/portal/account">Account<span class="who">: ${user.name}</span></a><button class="link">Sign out</button></form>`}</div></header>
<div class="wrap ${p && 'frame'}">${p && html`<nav class="tabs" aria-label="Portal">${[...NAV, ...(user.role === 'operator' ? [['/billing', 'Plan and domain']] : [])].map(([path, label]) => html`<a class="${path === '/website' && 'gap'}" href="/portal/${p.id}${path}" ${raw(at === path ? 'aria-current="page"' : '')}>${label}${path === '/orders' && p.new_orders > 0 && html` <b aria-label="${p.new_orders} new">${p.new_orders}</b>`}</a>`)}<a class="gap" href="/p/${p.slug}" target="_blank">View website <span aria-hidden="true">↗</span></a></nav>`}
<main id="main" tabindex="-1" class="${!p && 'plain'}">${user?.role === 'operator' && p && title !== p.name && html`<p class="muted">${p.name}</p>`}<h1>${title}</h1>
${error && html`<p class="alert bad" role="alert">${error}</p>`}${notice && html`<p class="alert good" role="status">${notice}</p>`}
${body}</main></div></body></html>`;

export const loginPage = (error, signup) => layout({ title: 'Sign in', error }, html`<form method="post" class="narrow card">
<label>Email<input type="email" name="email" autocomplete="username" required></label>
<label>Password<input type="password" name="password" autocomplete="current-password" required></label>
<button>Sign in</button></form>${signup && html`<p>New pharmacy? <a href="/register">Register here</a></p>`}`);

export const setupPage = ({ error, v = {} } = {}) => layout({ title: 'Create the admin login', error }, html`<p>This login manages every shop on this website. You can create it only once, and this page then closes.</p>
<form method="post" class="narrow card">
<label>Your name<input name="name" value="${v.name}" maxlength="100" autocomplete="name" required></label>
<label>Email<input type="email" name="email" value="${v.email}" autocomplete="username" required></label>
<label>Password<small>At least 10 characters</small><input type="password" name="password" minlength="10" maxlength="200" autocomplete="new-password" required></label>
<button>Create login</button></form>`);

const DEMO_NOTES = {
  'pharmacy@demo.example': 'Orders, medicines, prices and website settings',
  'hospital@demo.example': 'Stock with purchase and patient prices',
  'operator@demo.example': 'All shops, plans, payments and renewals',
};
export const demoPage = (logins, password) => layout({ title: 'Pharmacy website demo' }, html`<p>One system gives every pharmacy a public website and a staff portal. Open any part of it below.</p>
<h2>What customers see</h2><div class="doors"><a href="/p/demo-medical-store">Medical store website<small>Search medicines, make a list and send an order</small></a><a href="/p/demo-medical-pune?lang=mr"><span lang="mr">मराठी वेबसाइट</span><small>A medical store in Pune, in Marathi</small></a><a href="/p/demo-hospital-pharmacy">Hospital pharmacy website<small>Search medicines, with licence details and a price list</small></a></div>
<h2>What the pharmacy and you see</h2><div class="doors">${logins.map(([email, who]) => html`<form method="post" action="/login"><input type="hidden" name="email" value="${email}"><input type="hidden" name="password" value="${password}"><button>${who}<small>${DEMO_NOTES[email]}</small></button></form>`)}</div>`);

const TYPES = html`<label>Type<select name="type"><option value="retail">Medical store</option><option value="hospital">Hospital pharmacy</option></select></label>`;
const NEW_PASSWORD = html`<label>Password<small>At least 10 characters</small><input type="password" name="password" minlength="10" maxlength="200" autocomplete="new-password" required></label>`;

export const registerPage = ({ error, v = {} } = {}) => layout({ title: 'Register your pharmacy', error }, html`<p>Set up your public website and manage your stock, prices and orders. Your website goes online after your licence details are checked.</p>
<form method="post" class="narrow card"><label>Pharmacy name on the drug licence<input name="pharmacy" value="${v.pharmacy}" maxlength="120" required></label>${TYPES}
<label>Your name<input name="name" value="${v.name}" maxlength="100" autocomplete="name" required></label><label>Email<input type="email" name="email" value="${v.email}" autocomplete="username" required></label>
${NEW_PASSWORD}<button>Create account</button></form><p>Already registered? <a href="/login">Sign in</a></p>`);

export const accountPage = ({ user, error, notice }) => layout({ title: 'Your account', user, error, notice }, html`<p>${user.name}, ${user.email}</p><form method="post" class="narrow card"><h2>Change password</h2>
<label>Current password<input type="password" name="current" autocomplete="current-password" required></label>${NEW_PASSWORD}<button>Change password</button></form>`);

function status(publishedAt) {
  const f = freshness(publishedAt);
  const text = { none: 'Never published', late: 'Update late', soon: 'Due soon', ok: 'Up to date' }[f.state];
  return html`<span class="tag ${f.state}">${text}</span>`;
}

/** Opens WhatsApp with the message filled in. The operator reads it and presses send. */
function whatsapp(p, label, text) {
  const phone = p.phone.replace(/\D/g, '').slice(-10);
  return /^[6-9]\d{9}$/.test(phone) && html`<a href="https://wa.me/91${phone}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${label}</a>`;
}
const stockReminder = (p) => whatsapp(p, 'Remind about stock', `Namaste, this week's stock list for ${p.name} is due. Please update it in your portal or send the stock export.`);
const renewalReminder = (p) => p.plan_price != null && p.paid_until && whatsapp(p, 'Remind about renewal',
  `Namaste, the ${p.plan_name} plan for ${p.name} ${planState(p) === 'late' ? 'ended' : 'ends'} on ${showDate(p.paid_until)}. The renewal is ₹${money(p.plan_price)} ${PERIODS[p.plan_months]}.`);

export const money = (paise) => new Intl.NumberFormat('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paise / 100);
const planTag = (p) => {
  const date = p.paid_until;
  const s = planState(p);
  if (s === 'none') return '';
  const days = daysUntil(date);
  return html`<span class="tag ${s}">Plan ${s === 'late' ? `ended ${-days} ${days === -1 ? 'day' : 'days'} ago` : s === 'soon' ? (days === 0 ? 'ends today' : `ends in ${days} ${days === 1 ? 'day' : 'days'}`) : 'paid'}</span>`;
};
const FILTERS = { all: 'All', due: 'Payment due', domain: 'Domain renewal due', stock: 'Stock late', approve: 'To approve' };
const FILTER = {
  all: () => true, due: (p) => ['late', 'soon'].includes(planState(p)), domain: (p) => p.domain && ['late', 'soon'].includes(dueState(p.domain_renews)),
  stock: (p) => p.live && ['late', 'none'].includes(freshness(p.published_at).state), approve: (p) => !p.live,
};

export function operatorHome({ user, list, show }) {
  const now = Object.hasOwn(FILTERS, show ?? '') ? show : 'all';
  const count = (k) => list.filter(FILTER[k]).length;
  const rows = list.filter(FILTER[now]);
  const yearly = list.filter((p) => p.plan_price != null && ['ok', 'soon'].includes(planState(p))).reduce((sum, p) => sum + p.plan_price * 12 / p.plan_months, 0);
  return layout({ title: 'All pharmacies', user }, html`
<div class="stats"><a class="${count('due') > 0 && 'act'}" href="?show=due"><b>${count('due')}</b>Payments due or late</a><a href="?show=domain"><b>${count('domain')}</b>Domains to renew</a><a href="?show=stock"><b>${count('stock')}</b>Late or missing stock lists</a><a href="/portal/plans"><b>₹${money(yearly)}</b>Yearly value of paid plans</a></div>
<nav class="pills" aria-label="Filter pharmacies">${Object.entries(FILTERS).map(([k, v]) => html`<a href="?show=${k}" ${raw(k === now ? 'aria-current="true"' : '')}>${v} (${count(k)})</a>`)}</nav>
${rows.length ? html`<table class="list"><thead><tr><th>Pharmacy</th><th>Plan</th><th>Domain</th><th>Stock</th></tr></thead><tbody>
${rows.map((p) => html`<tr><td><a href="/portal/${p.id}"><strong>${p.name}</strong></a><small>${p.type === 'hospital' ? 'Hospital pharmacy' : 'Medical store'}${p.district && `, ${p.district}`}</small>${!p.live && html`<span class="tag soon">Not public</span> `}${p.new_orders > 0 && html`<span class="tag soon">${p.new_orders} new ${p.new_orders === 1 ? 'order' : 'orders'}</span>`}</td>
<td>${p.plan_name ? html`<a href="/portal/${p.id}/billing">${p.plan_name}</a><br>${planTag(p)}<small>${p.paid_until ? `Until ${showDate(p.paid_until)}` : 'Never paid'}</small>${FILTER.due(p) && renewalReminder(p)}` : html`<a href="/portal/${p.id}/billing">Choose a plan</a>`}</td>
<td>${p.domain ? html`${p.domain}<small>${p.domain_ok ? 'Working' : 'Not connected yet'}${p.domain_renews && `, renews ${showDate(p.domain_renews)}`}</small>${FILTER.domain(p) && html`<span class="tag ${dueState(p.domain_renews)}">Renew domain</span>`}` : html`<small>Shared address</small>`}</td>
<td>${status(p.published_at)}<small>${p.published_at ? when(p.published_at) : ''}</small>${freshness(p.published_at).state !== 'ok' && stockReminder(p)}</td></tr>`)}</tbody></table>`
    : html`<p class="empty">${list.length ? 'Nothing here.' : 'No pharmacies yet. Add the first one below.'}</p>`}
<section class="card narrow"><h2>Add a pharmacy</h2><form method="post" action="/portal/pharmacies">
<label>Name on the drug licence<input name="name" required maxlength="120"></label>
${TYPES}<button>Add pharmacy</button></form></section>`);
}

export const plansPage = ({ user, plans, notice }) => layout({ title: 'Plans and prices', user, notice }, html`<p>A new price applies from each pharmacy’s next payment. Payments already recorded do not change.</p>
${[...plans, { name: '', price: null, months: 12, about: '', active: 1 }].map((f) => html`<form method="post" class="card planrow"><input type="hidden" name="id" value="${f.id}">
<label>${f.id ? 'Plan' : 'New plan'}<input name="name" value="${f.name}" maxlength="60" required></label><label>Price (₹)<input name="price" value="${f.price == null ? '' : f.price / 100}" inputmode="decimal" required></label>
<label>Paid<select name="months">${Object.entries(PERIODS).map(([k, v]) => html`<option value="${k}" ${raw(Number(k) === f.months ? 'selected' : '')}>${v}</option>`)}</select></label>
<label>What it includes<input name="about" value="${f.about}" maxlength="200"></label>${f.id ? html`<label class="check"><input type="checkbox" name="active" value="1" ${raw(f.active ? 'checked' : '')}> On sale</label>` : ''}
<p><button class="${f.id && 'second'}">${f.id ? 'Save' : 'Add plan'}</button> ${f.id && html`<span class="muted">${f.used} ${f.used === 1 ? 'pharmacy' : 'pharmacies'}</span>`}</p></form>`)}`);

export function billingPage({ user, p, plans, payments, shared, server, error, notice }) {
  const base = `/portal/${p.id}`;
  return layout({ title: 'Plan and domain', user, p, at: '/billing', error, notice }, html`<div class="twocol">
<section class="card"><h2>Plan</h2><p>${p.plan_name ? html`<strong>${p.plan_name}</strong>, ₹${money(p.plan_price)} ${PERIODS[p.plan_months]}` : 'No plan yet.'} ${planTag(p)}</p>
<form method="post" action="${base}/billing"><label>Plan<select name="plan"><option value="">No plan</option>${plans.filter((f) => f.active || f.id === p.plan_id).map((f) => html`<option value="${f.id}" ${raw(f.id === p.plan_id ? 'selected' : '')}>${f.name}, ₹${money(f.price)} ${PERIODS[f.months]}</option>`)}</select></label>
<label>Paid until<small>Changes by itself when you record a payment</small><input type="date" name="paid_until" value="${p.paid_until}"></label><button class="second">Save plan</button></form></section>
<section class="card"><h2>Record a payment</h2>${p.plan_id ? html`<form method="post" action="${base}/payments"><label>Amount received (₹)<input name="amount" value="${p.plan_price / 100}" inputmode="decimal" required></label>
<label>Date received<input type="date" name="paid_on" value="${today()}" required></label><label>Note<small>For example UPI or bank reference</small><input name="note" maxlength="200"></label><button>Record payment</button></form><p class="muted">This only keeps a record. It does not collect money.</p>` : html`<p>Choose a plan first.</p>`}</section></div>
${payments.length > 0 && html`<h2>Payments</h2><table class="list"><thead><tr><th>Received</th><th>Plan</th><th>Paid until</th><th class="num">Amount</th></tr></thead><tbody>${payments.map((x) => html`<tr><td>${showDate(x.paid_on)}<small>${x.note}</small></td><td>${x.plan_name}</td><td>${showDate(x.paid_until)}</td><td class="num">₹${money(x.amount)}</td></tr>`)}</tbody></table>`}
<section class="card"><h2>Domain</h2><p>${p.domain ? (p.domain_ok ? html`<span class="tag ok">Working</span> Visitors to <a href="${shared}">the shared address</a> are sent to https://${p.domain}.` : html`<span class="tag soon">Not connected yet</span> Until it is, the website stays at <a href="${shared}">${shared}</a>.`) : html`The website is at <a href="${shared}">${shared}</a>.`}</p>
<form method="post" action="${base}/domain" class="narrow"><label>The shop’s own domain<small>For example sharmamedical.in. Leave empty to use the shared address.</small><input name="domain" value="${p.domain}" maxlength="253" autocapitalize="none" autocomplete="off" spellcheck="false" inputmode="url"></label>
<label>Domain renews on<small>The expiry date shown by the company you bought it from</small><input type="date" name="renews" value="${p.domain_renews}"></label><button class="second">Save domain</button></form>
${p.domain && !p.domain_ok && html`<h3>Connect it</h3><ol><li>Where you bought the domain, open its DNS settings.</li><li>Add an <strong>A</strong> record for <code>@</code> with ${server ? html`the value <code>${server}</code>` : 'your server’s IP address'}.</li><li>Add a <strong>CNAME</strong> record for <code>www</code> with the value <code>${p.domain}</code>.</li><li>Wait for it to start working, then check it here.</li></ol><form method="post" action="${base}/domain/check"><button>Check the domain and switch it on</button></form>`}
${p.domain_ok === 1 && html`<p>Print a new <a href="/p/${p.slug}/poster" target="_blank">QR poster</a> with the new address. Posters printed earlier keep working.</p>`}</section>
<section class="card"><h2>Website online</h2><p>${p.live ? 'Everyone can open this website.' : 'Only you and the pharmacy’s staff can open this website.'}</p><form method="post" action="${base}/${p.live ? 'pause' : 'approve'}" ${p.live && raw('data-confirm="Take this website offline? Customers will not be able to open it."')}><button class="second">${p.live ? 'Take the website offline' : 'Approve and put online'}</button></form></section>`);
}

export function pharmacyHome({ user, p, latest, edit, undecided, url, notice, error }) {
  const base = `/portal/${p.id}`;
  const missing = missingDetails(p);
  const steps = [
    [!missing.length, 'Add your licence and pharmacist details', `${base}/details`, missing.length ? `Still needed: ${missing.join(', ')}` : 'Done'],
    [!!latest, 'Publish your stock list', `${base}/upload`, latest ? 'Done' : 'Upload a file from your billing software, or add medicines one by one'],
    [!!latest && undecided === 0, 'Have your pharmacist check the prescription rules', `${base}/rules`, latest ? `${undecided} medicines still to check` : 'After you publish your stock'],
    [!!(p.hours && p.tagline), 'Set up your website', `${base}/website`, 'Headline, opening hours, colour, photo and orders'],
  ];
  const f = freshness(latest?.published_at);
  return layout({ title: p.name, user, p, at: '', notice, error }, html`
${!p.live && html`<div class="alert warn"><p><strong>Your website is not public yet.</strong> ${user.role === 'operator' ? 'Check the licence details, then put it online.' : 'It goes online after we approve it. You can prepare everything and view it yourself now.'}</p>
${user.role === 'operator' && html`<form method="post" action="${base}/approve"><button>Approve and put online</button></form>`}</div>`}
${edit && html`<p class="alert warn">You have changes that are not on the website yet. <a href="${base}/updates/${edit.id}">Check and publish them</a></p>`}
<div class="stats"><a class="${p.new_orders > 0 && 'act'}" href="${base}/orders"><b>${p.new_orders}</b>New ${p.new_orders === 1 ? 'order' : 'orders'}</a><a href="${base}/medicines"><b>${latest?.item_count ?? 0}</b>Medicines listed</a>
<a href="${base}/upload"><b>${{ none: 'Not yet', late: 'Late', soon: 'Due soon', ok: 'On time' }[f.state]}</b>${latest ? `Stock updated ${when(latest.published_at)}` : 'No stock published'}</a></div>
${steps.some(([ok]) => !ok) && html`<section class="card"><h2>Finish setting up <span class="muted">${steps.filter(([ok]) => ok).length} of ${steps.length} done</span></h2><ul class="todo">${steps.map(([ok, label, href, note]) => html`<li class="${ok && 'ok'}"><a href="${href}">${label}</a><small>${ok ? 'Done' : note}</small></li>`)}</ul></section>`}
<section class="card"><h2>Your website address</h2><p><a href="/p/${p.slug}" target="_blank">${url}</a></p><p><a href="/p/${p.slug}/poster" target="_blank">Print the QR poster for your counter</a></p>
${p.plan_name && html`<p>Plan: ${p.plan_name}${p.paid_until && `, paid until ${showDate(p.paid_until)}`}</p>`}</section>`);
}

export function uploadPage({ user, p, edit, history, url, apiKey }) {
  const base = `/portal/${p.id}`;
  return layout({ title: 'Upload stock', user, p, at: '/upload' }, html`
${apiKey && html`<div class="alert good"><strong>New API key, shown only once:</strong><br><code>${apiKey}</code></div>`}
<section class="card"><p>Export the current stock from your billing software as CSV. You will see a check before anything goes public.</p>
${edit && html`<p class="alert warn">You have unpublished changes made in the portal. Publishing a new file replaces them.</p>`}
<form method="post" action="${base}/updates" enctype="multipart/form-data" class="inline">
<input type="file" name="file" accept=".csv,.txt,.tsv,text/csv" required aria-label="Stock file"><button>Check file</button></form>
<p>No file? <a href="${base}/medicines/new">Add medicines one by one</a></p></section>
<section><h2>Update record</h2>${history.length ? html`<table class="list"><thead><tr><th>Date</th><th>Update</th><th>Approved by</th><th><span class="sr">Actions</span></th></tr></thead><tbody>
${history.map((h) => html`<tr><td>${when(h.published_at ?? h.created_at)}</td>
<td>${h.filename}<small>${h.status === 'draft' ? 'Not published yet' : `${h.item_count} medicines, published by ${h.published_by}`}</small></td>
<td>${h.approved_by ?? '–'}</td><td>${h.status === 'draft' ? html`<a href="${base}/updates/${h.id}">Review</a>` : html`<a href="${base}/updates/${h.id}/list.csv">Download list</a>`}</td></tr>`)}
</tbody></table>` : html`<p class="empty">Nothing published yet.</p>`}</section>
<details class="card"><summary>Connect billing software (API)</summary>
<p>Send the same CSV to <code>POST ${new URL('/api/v1/stock', url).href}</code> with the header <code>Authorization: Bearer YOUR_KEY</code>. It arrives here as an update to review.</p>
<form method="post" action="${base}/api-key" ${p.has_api_key && raw('data-confirm="Replace the API key? The old key stops working at once."')}><button class="second">${p.has_api_key ? 'Replace API key' : 'Create API key'}</button></form></details>`);
}

const pager = (q, page, pages) => pages > 1 && html`<nav class="pages">${page > 1 && html`<a href="?${new URLSearchParams({ q, page: page - 1 })}">Previous</a>`}<span>${page} / ${pages}</span>${page < pages && html`<a href="?${new URLSearchParams({ q, page: page + 1 })}">Next</a>`}</nav>`;
const searchBox = (q) => html`<form class="search" role="search"><input type="search" name="q" value="${q}" aria-label="Search medicines" placeholder="Brand, generic name or company…" autocomplete="off" spellcheck="false"><button>Search</button></form>`;

export function stockPage({ user, p, edit, rows, total, q, page, pages, undecided, notice }) {
  const base = `/portal/${p.id}`;
  const priced = priceMode(p) === 'priced';
  return layout({ title: 'Medicines', user, p, at: '/medicines', notice }, html`
${edit && html`<p class="alert warn">These changes are not on the website yet. <a href="${base}/updates/${edit.id}">Check and publish them</a></p>`}
<p class="links"><a class="button" href="${base}/medicines/new">Add a medicine</a><a href="${base}/rules">Categories and prescription rules${undecided > 0 && ` (${undecided} to check)`}</a></p>
${searchBox(q)}${rows.length ? html`<p class="muted">${total} medicines</p><table class="list"><thead><tr><th>Medicine</th><th>Pack</th><th class="num">Stock</th>${priced && html`<th class="num">Purchase price</th>`}<th class="num">Selling price</th><th class="num">MRP</th><th><span class="sr">Actions</span></th></tr></thead><tbody>
${rows.map((r) => html`<tr><td><strong>${r.brand}</strong><small>${r.generic}</small></td><td>${r.pack}</td><td class="num">${Number(r.qty) > 0 ? r.qty : html`<span class="out">Out</span>`}</td>${priced && html`<td class="num">${r.ptr}</td>`}<td class="num">${r.ptc || '–'}</td><td class="num">${r.mrp || '–'}</td><td><a href="${base}/medicines/${r.row}" aria-label="Edit ${r.brand}">Edit</a></td></tr>`)}</tbody></table>${pager(q, page, pages)}`
    : html`<p class="empty">${q ? 'No medicine matches.' : 'No medicines yet. Add one, or upload a stock file.'}</p>`}`);
}

export function medicineForm({ user, p, row, m, category, rule, featured, error }) {
  const base = `/portal/${p.id}/medicines`;
  const priced = priceMode(p) === 'priced';
  const input = (name, label, attrs = '') => html`<label>${label}<input name="${name}" value="${m[name]}" maxlength="200" ${raw(attrs)}></label>`;
  const money = 'inputmode="decimal"';
  return layout({ title: row == null ? 'Add a medicine' : m.brand, user, p, at: '/medicines', error }, html`<form method="post" action="${base}/${row ?? 'new'}" class="card narrow">
<input type="hidden" name="was" value="${m.was ?? m.brand}">${input('brand', 'Brand name', 'required')}${input('generic', 'Generic name (salt)')}${input('manufacturer', 'Manufacturer', priced ? 'required' : '')}${input('pack', 'Pack, for example 10 tablets')}
<div class="pair">${input('qty', 'Stock', 'required inputmode="decimal"')}${input('mrp', 'MRP (₹)', money)}${input('ptc', 'Selling price (₹)', `${money} ${priced ? 'required' : ''}`)}${priced && input('ptr', 'Purchase price (₹)', `${money} required`)}</div>
<label>Category<select name="category">${CATEGORIES.map((c) => html`<option value="${c.id}" ${raw(c.id === category ? 'selected' : '')}>${c.en}</option>`)}</select></label>
<label>How it can be ordered<select name="rule">${Object.entries(RULES).map(([k, v]) => html`<option value="${k}" ${raw(k === rule ? 'selected' : '')}>${v}</option>`)}</select></label>
<label class="check"><input type="checkbox" name="featured" value="1" ${raw(featured ? 'checked' : '')}><span>Show on the home page<small>Only works for medicines that need no prescription</small></span></label>
<p class="actions"><button>Save medicine</button><a href="${base}">Cancel</a></p></form>
${row != null && html`<form method="post" action="${base}/${row}/remove" data-confirm="Remove ${m.brand} from the list?"><input type="hidden" name="was" value="${m.was ?? m.brand}"><button class="link danger">Remove from the list</button></form>`}`);
}

export const ORDER_STATUS = { new: 'New', confirmed: 'Confirmed', ready: 'Ready', done: 'Completed', cancelled: 'Cancelled' };
const orderTag = (s) => html`<span class="tag ${{ new: 'late', confirmed: 'soon', ready: 'ok' }[s]}">${ORDER_STATUS[s]}</span>`;

export const ordersPage = ({ user, p, orders, open }) => layout({ title: 'Orders', user, p, at: '/orders' }, html`
${!p.orders_on && html`<p class="alert warn">Orders are switched off. You can turn them on under <a href="/portal/${p.id}/website">Website</a>.</p>`}
<nav class="pills" aria-label="Filter orders"><a href="?" ${raw(open ? 'aria-current="true"' : '')}>Open orders</a><a href="?show=closed" ${raw(open ? '' : 'aria-current="true"')}>Completed and cancelled</a></nav>
${orders.length ? html`<table class="list"><thead><tr><th>Order</th><th>Customer</th><th>Items</th></tr></thead><tbody>${orders.map((o) => { const lines = JSON.parse(o.lines); return html`<tr><td><a href="/portal/${p.id}/orders/${o.id}"><strong>No. ${o.id}</strong></a> ${orderTag(o.status)}<small>${when(o.created_at)}</small></td><td>${o.name}<small>${o.phone}</small></td><td>${lines.length}${lines.some((l) => l.rx) && html`<small>Prescription needed</small>`}</td></tr>`; })}</tbody></table>` : html`<p class="empty">No orders here.</p>`}
<p class="muted">Orders are deleted 90 days after their last change. Keep the bills and prescription records the law requires in your own system.</p>`);

export function orderPage({ user, p, o, chosen = o.status, trackUrl, error, notice }) {
  const lines = JSON.parse(o.lines);
  const rx = lines.some((l) => l.rx);
  const known = lines.every((l) => l.price != null);
  const total = lines.reduce((sum, l) => sum + (l.price ?? 0) * l.n, 0);
  return layout({ title: `Order no. ${o.id}`, user, p, at: '/orders', error, notice }, html`<p>${orderTag(o.status)} Received ${when(o.created_at)}</p>
<div class="twocol"><section class="card"><h2>${o.name}</h2><p><a href="tel:+91${o.phone}">Call ${o.phone}</a><br><a href="https://wa.me/91${o.phone}?text=${encodeURIComponent(`Hello, this is ${p.name} about your order no. ${o.id}. See its status here: ${trackUrl}`)}" target="_blank" rel="noopener">Message on WhatsApp</a></p>
<p>${o.address ? html`<strong>Deliver to:</strong> ${o.address}` : 'Customer will collect from the shop.'}</p>${o.note && html`<p><strong>Note:</strong> ${o.note}</p>`}</section>
<form method="post" class="card"><h2>Update this order</h2><label>Status<select name="status">${Object.entries(ORDER_STATUS).map(([k, v]) => html`<option value="${k}" ${raw(k === chosen ? 'selected' : '')}>${v}</option>`)}</select></label>
<label>Message to the customer<small>Shown on their order page, for example the final price or delivery time</small><textarea name="reply" rows="3" maxlength="500">${o.reply}</textarea></label>
${rx && (o.rx_checked_by ? html`<p class="alert good">Prescription checked by ${o.rx_checked_by}.</p>` : html`<label class="check"><input type="checkbox" name="rx" value="1"><span>A registered pharmacist has checked a valid prescription<small>Needed before this order can be confirmed</small></span></label>`)}<button>Save order</button></form></div>
<table class="list"><thead><tr><th>Medicine</th><th>Pack</th><th class="num">Quantity</th><th class="num">Price each</th></tr></thead><tbody>${lines.map((l) => html`<tr><td><strong>${l.name}</strong>${l.rx && html`<small>Prescription needed</small>`}</td><td>${l.pack}</td><td class="num">${l.n}</td><td class="num">${l.price == null ? '–' : `₹${rupees(l.price)}`}</td></tr>`)}</tbody></table>
<p><strong>${known ? `Listed total: ₹${rupees(total)}` : 'Some prices are not listed. Tell the customer the total.'}</strong></p>`);
}

export const staffPage = ({ user, p, staff, error, notice }) => layout({ title: 'Logins', user, p, at: '/staff', error, notice }, html`<p>Everyone here can change this pharmacy’s stock, orders and website.</p>
${staff.length ? html`<table class="list"><thead><tr><th>Name</th><th>Email</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${staff.map((s) => html`<tr><td>${s.name}</td><td>${s.email}</td><td>${s.id === user.id ? 'You' : html`<form method="post" action="/portal/${p.id}/staff/${s.id}/remove" data-confirm="Remove the login for ${s.name}? They will be signed out."><button class="link danger">Remove</button></form>${user.role === 'operator' && html`<form method="post" action="/portal/${p.id}/staff/${s.id}/password" class="inline"><input type="password" name="password" minlength="10" placeholder="New password…" aria-label="New password for ${s.name}" autocomplete="new-password" required><button class="second">Reset password</button></form>`}`}</td></tr>`)}</tbody></table>` : html`<p class="empty">No logins yet.</p>`}
<form method="post" class="card narrow"><h2>Add a login</h2><label>Name<input name="name" maxlength="100" required></label><label>Email<input type="email" name="email" required></label>${NEW_PASSWORD}<button>Add login</button></form>`);

export function detailsPage({ user, p, error }) {
  const input = (name, label, hint = '') => html`<label>${label}${hint && html`<small>${hint}</small>`}<input name="${name}" value="${p[name]}" maxlength="300"></label>`;
  return layout({ title: 'Licence details', user, p, at: '/details', error }, html`<form method="post" enctype="multipart/form-data" class="card narrow">
<label>Type<select name="type"><option value="hospital" ${raw(p.type === 'hospital' ? 'selected' : '')}>Hospital pharmacy</option><option value="retail" ${raw(p.type === 'retail' ? 'selected' : '')}>Medical store</option></select></label>
<h2>Drug licence</h2>${input('name', 'Name on the drug licence')}${input('hospital_name', 'Hospital name', 'Leave empty for a medical store')}
${input('licence_nos', 'Drug licence numbers', 'For example Form 20 and Form 21 numbers')}${input('holder', 'Licence holder')}
${input('address', 'Address of the licensed premises')}${input('district', 'District')}${input('phone', 'Phone', 'Shown publicly and used for WhatsApp reminders')}
<h2>Pharmacist</h2>${input('pharmacist_name', 'Registered pharmacist')}${input('pharmacist_reg', 'Pharmacist registration number')}
<label>Pharmacist photo<small>${p.has_photo ? 'Already added. Choose a file only to replace it.' : 'JPG or PNG, up to 2 MB'}</small><input type="file" name="photo" accept="image/jpeg,image/png"></label>
<h2>Prices</h2><label class="check"><input type="checkbox" name="show_prices" value="1" ${raw(p.show_prices ? 'checked' : '')}> Medical store: also publish purchase and patient prices</label>
<p class="muted">Hospital pharmacies always publish both prices.</p>
<p class="actions"><button>Save details</button><a href="/portal/${p.id}">Cancel</a></p></form>`);
}

export function reviewPage({ user, p, update, review, error }) {
  const { errors, warnings, headers, mapping, items, changes, rowCount } = review;
  const base = `/portal/${p.id}/updates/${update.id}`;
  const required = requiredFields(priceMode(p));
  const missing = missingDetails(p);
  const notes = (list) => html`<ul class="notes">${list.slice(0, 50).map((n) => html`<li>${n.line && html`<b>Line ${n.line}</b> `}${n.text}</li>`)}</ul>
    ${list.length > 50 && html`<p class="muted">And ${list.length - 50} more.</p>`}`;
  const names = (list) => `${list.slice(0, 8).map((i) => i.brand).join(', ')}${list.length > 8 ? ` and ${list.length - 8} more` : ''}`;
  return layout({ title: 'Check before publishing', user, p, at: update.source === 'edit' ? '/medicines' : '/upload', error }, html`
<p><strong>${update.filename}</strong> for ${p.name}: ${rowCount} rows, ${errors.length} to fix, ${warnings.length} to look at.</p>
${errors.length > 0 && html`<section class="alert bad"><h2>Fix these first</h2>${notes(errors)}<p>${update.source === 'edit' ? 'Open the medicine and correct it.' : 'Correct the file and upload it again, or change the columns below.'}</p></section>`}
${warnings.length > 0 && html`<section class="alert warn"><h2>Worth a look</h2>${notes(warnings)}</section>`}
${changes && html`<section class="card"><h2>Changes since the last list</h2><dl class="changes">
<div><dt>Added</dt><dd>${changes.added.length ? `${changes.added.length}: ${names(changes.added)}` : 'None'}</dd></div>
<div><dt>No longer listed</dt><dd>${changes.removed.length ? `${changes.removed.length}: ${names(changes.removed)}` : 'None'}</dd></div>
<div><dt>Price changed</dt><dd>${changes.repriced.length ? html`${changes.repriced.length}: ${changes.repriced.slice(0, 8).map((c, n) => `${n ? ', ' : ''}${c.brand} ₹${rupees(c.from)} to ₹${rupees(c.to)}`)}` : 'None'}</dd></div>
<div><dt>Stock changed</dt><dd>${changes.restocked.length ? `${changes.restocked.length}: ${changes.restocked.slice(0, 8).map((c) => `${c.brand} ${c.from} to ${c.to}`).join(', ')}${changes.restocked.length > 8 ? ' and more' : ''}` : 'None'}</dd></div></dl></section>`}
${update.source !== 'edit' && html`<details class="card" ${raw(items.length ? '' : 'open')}><summary>Columns used from the file</summary>
<form method="post" action="${base}/columns" class="columns">${FIELDS.map((f) => html`<label>${f.label}${required.includes(f.key) && ' (needed)'}
<select name="${f.key}"><option value="">Not in this file</option>${headers.map((h) => h && html`<option ${raw(h === mapping[f.key] ? 'selected' : '')}>${h}</option>`)}</select></label>`)}
<button class="second">Use these columns</button></form><p class="muted">Your choice is remembered for next week.</p></details>`}
${items.length > 0 && html`<h2>First rows</h2><table class="list"><thead><tr><th>Medicine</th><th>Manufacturer</th><th class="num">Stock</th>${priceMode(p) === 'priced' && html`<th class="num">PTR</th><th class="num">PTC</th>`}<th class="num">MRP</th></tr></thead>
<tbody>${items.slice(0, 10).map((i) => html`<tr><td>${i.brand}<small>${i.generic}</small></td><td>${i.manufacturer}</td><td class="num">${i.qty}</td>${priceMode(p) === 'priced' && html`<td class="num">${rupees(i.ptr)}</td><td class="num">${rupees(i.ptc)}</td>`}<td class="num">${rupees(i.mrp)}</td></tr>`)}</tbody></table>`}
${missing.length > 0 && html`<p class="alert warn">Before publishing, <a href="/portal/${p.id}/details">add</a>: ${missing.join(', ')}.</p>`}
${!errors.length && !missing.length && html`<form method="post" action="${base}/publish" class="card narrow"><h2>Publish</h2>
<label>Approved by (person at the pharmacy)<input name="approved_by" required maxlength="100" value="${user.role === 'pharmacy' && user.name}"></label>
<label class="check"><input type="checkbox" name="confirm" value="1" required> The pharmacy has confirmed this stock and these prices.</label><button>Publish ${items.length} medicines</button></form>`}
<form method="post" action="${base}/discard" data-confirm="${update.source === 'edit' ? 'Undo every change that is not published yet?' : 'Discard this file?'}"><button class="link danger">${update.source === 'edit' ? 'Undo all unpublished changes' : 'Discard this file'}</button></form>`);
}

export const THEMES = { green: 'Green', blue: 'Blue', maroon: 'Maroon', violet: 'Violet' };

export function websitePage({ user, p }) {
  const check = (name, label, note) => html`<label class="check"><input type="checkbox" name="${name}" value="1" ${raw(p[name] ? 'checked' : '')}><span>${label}<small>${note}</small></span></label>`;
  const input = (name, label, hint) => html`<label>${label}<small>${hint}</small><input name="${name}" value="${p[name]}" maxlength="300"></label>`;
  const area = (name, label, hint) => html`<label>${label}<small>${hint}</small><textarea name="${name}" rows="4" maxlength="2000">${p[name]}</textarea></label>`;
  return layout({ title: 'Website', user, p, at: '/website' }, html`<form method="post" enctype="multipart/form-data" class="card narrow">
<h2>Look</h2>
${check('site_on', 'Show the full website', 'When off, the address shows only the licence details and stock list.')}
${input('tagline', 'Headline', 'For example: Medicines for the family, close to home')}
<fieldset class="swatches"><legend>Colour</legend>${Object.entries(THEMES).map(([k, v]) => html`<label><input type="radio" name="theme" value="${k}" ${raw(p.theme === k ? 'checked' : '')}><span class="dot ${k}"></span>${v}</label>`)}</fieldset>
<label>Photo of the shop front<small>${p.has_shop_photo ? 'Already added. Choose a file only to replace it.' : 'JPG or PNG, up to 4 MB. A drawing with your shop name is shown until you add one.'}</small><input type="file" name="shop_photo" accept="image/jpeg,image/png"></label>
<h2>About your shop</h2>
${input('hours', 'Opening hours', 'For example: Every day, 9 am to 10 pm')}
${area('about', 'About the shop', 'Write only what is true, such as how long you have been open')}
<h2>Orders and delivery</h2>
${check('orders_on', 'Take order requests', 'Customers send a list from your website. It arrives under Orders, and you confirm the prescription, price and address before selling.')}
<p class="alert warn">Before switching this on, ask your drugs licensing office in writing. The 2020 home delivery order reportedly names paper and email prescriptions, not websites or WhatsApp, and limits delivery to your own district. Schedule H1, X and narcotic medicines cannot be ordered here.</p>
${input('whatsapp', 'WhatsApp number', '10 digits. Optional: lets customers message you a prescription.')}
${input('delivery', 'Delivery promise', 'For example: Same day for orders before 6 pm. Leave empty for collection at the shop.')}
${area('areas', 'Delivery areas', 'One on each line, inside your own district')}
<p class="actions"><button>Save website</button><a href="/portal/${p.id}">Cancel</a></p></form>`);
}

export function medicinesPage({ user, p, products, q, page, pages, undecided, notice }) {
  const options = (list, now) => list.map(([k, v]) => html`<option value="${k}" ${raw(k === now ? 'selected' : '')}>${v}</option>`);
  return layout({ title: 'Categories and prescription rules', user, p, at: '/medicines', notice }, html`
<p>The category and prescription rule below are guesses until you save them. <strong>Ask your pharmacist to check each one.</strong> ${undecided} still to check.</p>
${searchBox(q)}
${products.length ? html`<form method="post"><table class="list"><thead><tr><th>Medicine</th><th>Category</th><th>How it can be requested</th><th>On home page</th></tr></thead><tbody>
${products.map((m, n) => html`<tr><td><input type="hidden" name="key_${n}" value="${m.key}"><strong>${m.brand}</strong><small>${m.generic}${!m.decided && ' (not checked)'}</small></td>
<td><select name="category_${n}" aria-label="Category for ${m.brand}">${options(CATEGORIES.map((c) => [c.id, c.en]), m.category)}</select></td>
<td><select name="rule_${n}" aria-label="Rule for ${m.brand}">${options(Object.entries(RULES), m.rule)}</select></td>
<td><input type="checkbox" name="featured_${n}" value="1" aria-label="Show ${m.brand} on the home page" ${raw(m.featured ? 'checked' : '')}></td></tr>`)}</tbody></table>
<p class="muted">Only medicines that need no prescription appear on the home page, even if ticked.</p><button>Save these ${products.length} as checked</button></form>` : html`<p class="empty">No medicines found.</p>`}
${pager(q, page, pages)}
<p><a href="/portal/${p.id}/medicines">Back to medicines</a></p>`);
}
