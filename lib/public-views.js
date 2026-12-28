import { html, raw } from './html.js';
import { langField, langLinks, langParams, langQuery, LANGS } from './lang.js';
import { rupees } from './stock.js';
import { freshness, priceMode } from './store.js';

const EN = {
  skip: 'Skip to content', search: 'Search by brand, generic name or company', find: 'Search', updated: 'Stock last updated',
  late: 'This list is more than 7 days old. Please confirm at the counter.', licence: 'Drug licence no.',
  holder: 'Licence holder', address: 'Address', phone: 'Phone', pharmacist: 'Registered pharmacist', reg: 'Registration no.',
  medicine: 'Medicine', company: 'Manufacturer', pack: 'Pack', stock: 'In stock', ptr: 'Purchase price (PTR)',
  ptc: 'Patient price (PTC)', mrp: 'MRP', out: 'Out of stock', none: 'No medicine matches your search.',
  empty: 'No stock list has been published yet.', count: (n) => `${n} ${n === 1 ? 'medicine' : 'medicines'}`, prev: 'Previous', next: 'Next',
  note: 'This page is for information only. The pharmacy named above provides and is responsible for these details.',
  hospital: 'Hospital pharmacy', retail: 'Medical store', at: 'at', prices: 'Prices are in rupees for the pack shown.', home: 'Back to the shop website',
};
const HI = {
  skip: 'सीधे सामग्री पर जाएँ', search: 'ब्रांड, जेनेरिक नाम या कंपनी से खोजें', find: 'खोजें', updated: 'स्टॉक पिछली बार अपडेट हुआ',
  late: 'यह सूची 7 दिन से अधिक पुरानी है। कृपया काउंटर पर पुष्टि करें।', licence: 'औषधि लाइसेंस नंबर',
  holder: 'लाइसेंस धारक', address: 'पता', phone: 'फ़ोन', pharmacist: 'पंजीकृत फार्मासिस्ट', reg: 'पंजीकरण नंबर',
  medicine: 'दवा', company: 'निर्माता', pack: 'पैक', stock: 'स्टॉक', ptr: 'खरीद मूल्य (PTR)',
  ptc: 'मरीज़ के लिए मूल्य (PTC)', mrp: 'MRP', out: 'स्टॉक में नहीं', none: 'आपकी खोज से कोई दवा नहीं मिली।',
  empty: 'अभी तक कोई स्टॉक सूची प्रकाशित नहीं हुई है।', count: (n) => `${n} ${n === 1 ? 'दवा' : 'दवाएँ'}`, prev: 'पिछला', next: 'अगला',
  note: 'यह पेज केवल जानकारी के लिए है। ऊपर दी गई फार्मेसी ने यह जानकारी दी है और वही इसके लिए ज़िम्मेदार है।',
  hospital: 'अस्पताल फार्मेसी', retail: 'मेडिकल स्टोर', at: '·', prices: 'मूल्य दिखाए गए पैक के लिए रुपये में हैं।', home: 'दुकान की वेबसाइट पर वापस',
};
const MR = {
  skip: 'थेट मजकुराकडे जा', search: 'ब्रँड, जेनेरिक नाव किंवा कंपनीने शोधा', find: 'शोधा', updated: 'स्टॉक शेवटचा अपडेट',
  late: 'ही यादी 7 दिवसांपेक्षा जुनी आहे. कृपया काउंटरवर खात्री करा.', licence: 'औषध परवाना क्रमांक',
  holder: 'परवानाधारक', address: 'पत्ता', phone: 'फोन', pharmacist: 'नोंदणीकृत फार्मासिस्ट', reg: 'नोंदणी क्रमांक',
  medicine: 'औषध', company: 'उत्पादक', pack: 'पॅक', stock: 'स्टॉक', ptr: 'खरेदी किंमत (PTR)',
  ptc: 'रुग्णासाठी किंमत (PTC)', mrp: 'MRP', out: 'स्टॉकमध्ये नाही', none: 'तुमच्या शोधाशी जुळणारे औषध सापडले नाही.',
  empty: 'अजून स्टॉकची यादी प्रसिद्ध झालेली नाही.', count: (n) => `${n} ${n === 1 ? 'औषध' : 'औषधे'}`, prev: 'मागील', next: 'पुढील',
  note: 'हे पेज फक्त माहितीसाठी आहे. वर नाव दिलेल्या फार्मसीने ही माहिती दिली आहे आणि तीच त्यासाठी जबाबदार आहे.',
  hospital: 'हॉस्पिटल फार्मसी', retail: 'मेडिकल स्टोअर', at: '·', prices: 'किमती दाखवलेल्या पॅकसाठी रुपयांत आहेत.', home: 'दुकानाच्या वेबसाइटवर परत',
};
const TEXT = { en: EN, hi: HI, mr: MR };

export const when = (ms, lang = 'en') => new Intl.DateTimeFormat(LANGS[lang].locale, {
  timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit',
}).format(ms);

const price = (p) => (p == null ? '–' : `₹${rupees(p)}`);

export function publicPage({ p, latest, result, q, page, pageSize, lang }) {
  const t = TEXT[lang];
  const priced = priceMode(p) === 'priced';
  const link = (params) => `?${new URLSearchParams({ ...langParams(lang), ...(q && { q }), ...params })}`;
  const row = (k, v) => v && html`<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const pages = Math.ceil((result?.total ?? 0) / pageSize);
  return html`${raw('<!doctype html>')}<html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${p.name}</title>
<meta name="description" content="${p.name}, ${p.address}">
<link rel="icon" href="/static/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/static/style.css"></head><body class="public">
<a class="skip" href="#main">${t.skip}</a>
<header class="shop"><div class="wrap">
  <span class="langs">${langLinks(lang, '')}</span>
  ${p.site_on === 1 && html`<a class="back" href="${p.base}/${langQuery(lang)}">${t.home}</a>`}
  <h1>${p.name}</h1>
  <p>${p.type === 'hospital' ? t.hospital : t.retail}${p.hospital_name && ` ${t.at} ${p.hospital_name}`}${p.district && `, ${p.district}`}</p>
</div></header>
<main class="wrap" id="main" tabindex="-1">
<section class="facts card">
  <dl>${row(t.licence, p.licence_nos)}${row(t.holder, p.holder)}${row(t.address, p.address)}${row(t.phone, p.phone)}</dl>
  <div class="person">${p.has_photo ? html`<img src="${p.base}/photo" alt="${p.pharmacist_name}" width="88" height="104">` : ''}
    <dl>${row(t.pharmacist, p.pharmacist_name)}${row(t.reg, p.pharmacist_reg)}</dl></div>
</section>
${latest ? html`
<p class="updated ${freshness(latest.published_at).state === 'late' && 'late'}"><strong>${t.updated}: ${when(latest.published_at, lang)}</strong>
  ${freshness(latest.published_at).state === 'late' && html`<br>${t.late}`}</p>
<form class="search" role="search"><input type="search" name="q" value="${q}" aria-label="${t.search}" placeholder="${t.search}…" autocomplete="off" spellcheck="false">
  ${langField(lang)}<button>${t.find}</button></form>
<p class="muted">${t.count(result.total)}. ${priced && t.prices}</p>
${result.items.length ? html`<table class="stock"><thead><tr><th>${t.medicine}</th><th>${t.company}</th><th>${t.pack}</th>
  <th class="num">${t.stock}</th>${priced && html`<th class="num">${t.ptr}</th><th class="num">${t.ptc}</th>`}<th class="num">${t.mrp}</th></tr></thead>
<tbody>${result.items.map((i) => html`<tr>
  <td><strong translate="no">${i.brand}</strong><small>${i.generic}</small></td>
  <td data-label="${t.company}">${i.manufacturer || '–'}</td><td data-label="${t.pack}">${i.pack || '–'}</td>
  <td class="num" data-label="${t.stock}">${i.qty > 0 ? i.qty : html`<span class="out">${t.out}</span>`}</td>
  ${priced && html`<td class="num" data-label="${t.ptr}">${price(i.ptr)}</td><td class="num key" data-label="${t.ptc}">${price(i.ptc)}</td>`}
  <td class="num" data-label="${t.mrp}">${price(i.mrp)}</td></tr>`)}</tbody></table>` : html`<p class="empty">${t.none}</p>`}
${pages > 1 && html`<nav class="pages">${page > 1 && html`<a href="${link({ page: page - 1 })}">${t.prev}</a>`}
  <span>${page} / ${pages}</span>${page < pages && html`<a href="${link({ page: page + 1 })}">${t.next}</a>`}</nav>`}`
    : html`<p class="empty">${t.empty}</p>`}
<footer>${t.note}</footer>
</main></body></html>`;
}

export const poster = ({ p, url, qrSvg }) => html`${raw('<!doctype html>')}<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Counter poster: ${p.name}</title>
<link rel="icon" href="/static/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/static/style.css"></head><body class="poster">
<p class="noprint">Print this page on A4 and put it at the counter.</p>
<article><h1>${p.name}</h1>${p.hospital_name && html`<p>${p.hospital_name}</p>`}
<h2 lang="hi">दवाओं का स्टॉक${priceMode(p) === 'priced' && ' और मूल्य'} देखने के लिए स्कैन करें</h2>
<h2>Scan to see medicine stock${priceMode(p) === 'priced' && ' and prices'}</h2>
<div class="qr">${raw(qrSvg)}</div><p class="url">${url.replace(/^https?:\/\//, '')}</p>
<p>Drug licence no. ${p.licence_nos}</p></article></body></html>`;
