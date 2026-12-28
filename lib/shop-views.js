// The customer-facing website of a medical store.
import { CATEGORIES } from './catalogue.js';
import { html, raw } from './html.js';
import { langField, langLinks, langParams, langQuery } from './lang.js';
import { when } from './public-views.js';
import { rupees } from './stock.js';
import { freshness } from './store.js';

const EN = {
  medicines: 'Medicines', stock: 'Licence and stock', visit: 'Visit us', list: 'My list', added: 'in your list', less: 'One less', more: 'One more', undo: 'Undo', removed: 'Removed from your list', viewList: 'View my list', skip: 'Skip to content', filter: 'Categories', found: (q) => `Results for “${q}”`, search: 'Search a medicine or salt', find: 'Search',
  headline: 'Your neighbourhood medical store', headlineH: 'Your hospital pharmacy', order: 'Order medicines', yourName: 'Your name', phone: 'Mobile number', where: 'Delivery address (leave empty to collect from the shop)', note: 'Note for the shop (optional)', place: 'Send order to the shop', consent: 'The shop uses these details only to handle your order. They are deleted 90 days after the last update.', or: 'or',
  orderNo: 'Order no.', placed: 'Your order has reached the shop. Keep this page to see its status.', shopSays: 'Message from the shop', bring: 'This order needs a valid prescription. Show it at the shop or send it on WhatsApp.', bring2: 'This order needs a valid prescription. Show it to the shop before it can be confirmed.', status: { new: 'Waiting for the shop to confirm', confirmed: 'Confirmed by the shop', ready: 'Ready', done: 'Completed', cancelled: 'Cancelled' }, call: 'Call', send: 'Send prescription on WhatsApp', ask: 'Ask on WhatsApp', browse: 'See all medicines',
  open: 'No prescription needed', rx: 'Prescription needed', counter: 'At the shop only', undecided: 'Ask the pharmacist',
  how: 'How to order', steps: [['Send your list', 'Add medicines to your list and send it to the shop from this website.'], ['We check it', 'The pharmacist checks the prescription and stock, and confirms the price with you.'], ['Get your medicines', '']],
  collect: 'Collect them from the shop with a bill.', delivered: (d) => `Home delivery with a bill. ${d}`,
  categories: 'What do you need?', popular: 'Everyday items', areas: 'Where we deliver', about: 'About the shop', faq: 'Common questions',
  add: 'Add to list', out: 'Out of stock', inStock: 'In stock', price: 'Price', mrp: 'MRP', same: 'Same generic name in this shop', sameNote: 'Do not change a prescribed medicine without asking your doctor.',
  maker: 'Manufacturer', pack: 'Pack', none: 'No medicine matches', noneTip: 'Check the spelling, or search by the salt name printed on the strip. The shop may also have it, so ask them.', askShop: 'Ask on WhatsApp', next1: 'What happens next', total: 'Total', totalNote: 'The shop confirms the final price.', n: (n) => `${n} ${n === 1 ? 'item' : 'items'}`, all: 'All',
  updated: 'Stock updated', pharmacist: 'Registered pharmacist', reg: 'Registration no.', licence: 'Drug licence no.', holder: 'Licence holder', hours: 'Open', address: 'Address',
  listEmpty: 'Your list is empty.', listNote: 'The shop confirms price and stock before anything is sold. No payment is taken on this website.', listRx: 'Your list has a prescription medicine. The shop must see a valid prescription before it confirms.', listSend: 'Send list on WhatsApp', remove: 'Remove', qty: 'Quantity', noJs: 'Your list needs JavaScript. You can call or message the shop instead.',
  counterNote: 'This medicine is given only at the shop, against an original prescription. It cannot be ordered online or delivered.',
  q: [['Do I need a prescription?', 'Yes, for every medicine marked “Prescription needed”. Without a valid prescription the shop cannot supply it.'], ['Can every medicine be ordered here?', 'No. Medicines marked “At the shop only” are given only at the counter against an original prescription.'], ['Is the price final?', 'The pharmacist confirms price and stock before you pay. You never pay more than the MRP printed on the pack.']],
  foot: 'Information on this website is not medical advice. Ask your doctor or pharmacist before starting or stopping a medicine.', prev: 'Previous', next: 'Next',
  waHello: 'Hello, I want to order medicines.', waAsk: (n) => `Hello, I want to ask about ${n}.`,
};
const HI = {
  medicines: 'दवाएँ', stock: 'लाइसेंस और स्टॉक', visit: 'दुकान का पता', list: 'मेरी सूची', added: 'आपकी सूची में', less: 'एक कम करें', more: 'एक और जोड़ें', undo: 'वापस लाएँ', removed: 'सूची से हटाया गया', viewList: 'मेरी सूची देखें', skip: 'सीधे सामग्री पर जाएँ', filter: 'श्रेणियाँ', found: (q) => `“${q}” के नतीजे`, search: 'दवा या सॉल्ट खोजें', find: 'खोजें',
  headline: 'आपके मोहल्ले का मेडिकल स्टोर', headlineH: 'आपके अस्पताल की फार्मेसी', order: 'दवा ऑर्डर करें', yourName: 'आपका नाम', phone: 'मोबाइल नंबर', where: 'डिलीवरी का पता (दुकान से लेना हो तो खाली छोड़ें)', note: 'दुकान के लिए संदेश (वैकल्पिक)', place: 'दुकान को ऑर्डर भेजें', consent: 'दुकान यह जानकारी केवल आपके ऑर्डर के लिए इस्तेमाल करती है। आख़िरी अपडेट के 90 दिन बाद यह हटा दी जाती है।', or: 'या',
  orderNo: 'ऑर्डर नंबर', placed: 'आपका ऑर्डर दुकान तक पहुँच गया है। स्थिति देखने के लिए यह पेज सँभालकर रखें।', shopSays: 'दुकान का संदेश', bring: 'इस ऑर्डर के लिए मान्य पर्चा ज़रूरी है। उसे दुकान पर दिखाएँ या WhatsApp पर भेजें।', bring2: 'इस ऑर्डर के लिए मान्य पर्चा ज़रूरी है। पुष्टि से पहले उसे दुकान पर दिखाएँ।', status: { new: 'दुकान की पुष्टि बाकी है', confirmed: 'दुकान ने पुष्टि कर दी है', ready: 'तैयार है', done: 'पूरा हुआ', cancelled: 'रद्द' }, call: 'कॉल करें', send: 'WhatsApp पर पर्चा भेजें', ask: 'WhatsApp पर पूछें', browse: 'सभी दवाएँ देखें',
  open: 'पर्चा ज़रूरी नहीं', rx: 'डॉक्टर का पर्चा ज़रूरी', counter: 'केवल दुकान पर', undecided: 'फार्मासिस्ट से पूछें',
  how: 'ऑर्डर कैसे करें', steps: [['सूची भेजें', 'दवाएँ सूची में जोड़ें और इसी वेबसाइट से दुकान को भेजें।'], ['हम जाँच करते हैं', 'फार्मासिस्ट पर्चा और स्टॉक देखकर आपसे कीमत पक्की करते हैं।'], ['दवा लें', '']],
  collect: 'बिल के साथ दुकान से ले जाएँ।', delivered: (d) => `बिल के साथ घर पर डिलीवरी। ${d}`,
  categories: 'आपको क्या चाहिए?', popular: 'रोज़ काम आने वाली चीज़ें', areas: 'हम यहाँ डिलीवरी करते हैं', about: 'दुकान के बारे में', faq: 'आम सवाल',
  add: 'सूची में जोड़ें', out: 'स्टॉक में नहीं', inStock: 'स्टॉक में है', price: 'कीमत', mrp: 'MRP', same: 'इसी जेनेरिक नाम की दवाएँ', sameNote: 'डॉक्टर से पूछे बिना लिखी हुई दवा न बदलें।',
  maker: 'निर्माता', pack: 'पैक', none: 'कोई दवा नहीं मिली', noneTip: 'वर्तनी जाँचें, या पत्ते पर लिखे सॉल्ट के नाम से खोजें। हो सकता है दवा दुकान पर हो, इसलिए दुकान से पूछें।', askShop: 'WhatsApp पर पूछें', next1: 'आगे क्या होगा', total: 'कुल', totalNote: 'अंतिम कीमत दुकान बताएगी।', n: (n) => `कुल ${n}`, all: 'सभी',
  updated: 'स्टॉक अपडेट', pharmacist: 'पंजीकृत फार्मासिस्ट', reg: 'पंजीकरण नंबर', licence: 'औषधि लाइसेंस नंबर', holder: 'लाइसेंस धारक', hours: 'समय', address: 'पता',
  listEmpty: 'आपकी सूची खाली है।', listNote: 'बिक्री से पहले दुकान कीमत और स्टॉक पक्का करेगी। इस वेबसाइट पर कोई भुगतान नहीं लिया जाता।', listRx: 'आपकी सूची में पर्चे वाली दवा है। पुष्टि से पहले दुकान मान्य पर्चा देखेगी।', listSend: 'सूची WhatsApp पर भेजें', remove: 'हटाएँ', qty: 'मात्रा', noJs: 'सूची के लिए JavaScript चाहिए। आप दुकान पर कॉल या मैसेज कर सकते हैं।',
  counterNote: 'यह दवा केवल दुकान पर मूल पर्चा दिखाने पर मिलती है। इसे ऑनलाइन ऑर्डर या डिलीवर नहीं किया जा सकता।',
  q: [['क्या पर्चा ज़रूरी है?', 'हाँ, “डॉक्टर का पर्चा ज़रूरी” लिखी हर दवा के लिए। मान्य पर्चे के बिना दुकान यह दवा नहीं दे सकती।'], ['क्या हर दवा यहाँ से मँगा सकते हैं?', 'नहीं। “केवल दुकान पर” लिखी दवाएँ मूल पर्चा दिखाने पर काउंटर से ही मिलती हैं।'], ['क्या यही अंतिम कीमत है?', 'भुगतान से पहले फार्मासिस्ट कीमत और स्टॉक पक्का करते हैं। पैक पर छपी MRP से ज़्यादा कभी नहीं देना है।']],
  foot: 'इस वेबसाइट की जानकारी डॉक्टरी सलाह नहीं है। दवा शुरू या बंद करने से पहले डॉक्टर या फार्मासिस्ट से पूछें।', prev: 'पिछला', next: 'अगला',
  waHello: 'नमस्ते, मुझे दवा मँगानी है।', waAsk: (n) => `नमस्ते, मुझे ${n} के बारे में पूछना है।`,
};
const MR = {
  medicines: 'औषधे', stock: 'परवाना आणि स्टॉक', visit: 'दुकानाचा पत्ता', list: 'माझी यादी', added: 'तुमच्या यादीत', less: 'एक कमी करा', more: 'आणखी एक जोडा', undo: 'परत आणा', removed: 'यादीतून काढले', viewList: 'माझी यादी पहा', skip: 'थेट मजकुराकडे जा', filter: 'प्रकार', found: (q) => `“${q}” साठी निकाल`, search: 'औषध किंवा सॉल्ट शोधा', find: 'शोधा',
  headline: 'तुमच्या परिसरातील मेडिकल स्टोअर', headlineH: 'तुमच्या हॉस्पिटलची फार्मसी', order: 'औषधे ऑर्डर करा', yourName: 'तुमचे नाव', phone: 'मोबाइल नंबर', where: 'डिलिव्हरीचा पत्ता (दुकानातून घेणार असाल तर रिकामा ठेवा)', note: 'दुकानासाठी संदेश (ऐच्छिक)', place: 'दुकानाला ऑर्डर पाठवा', consent: 'दुकान ही माहिती फक्त तुमच्या ऑर्डरसाठी वापरते. शेवटच्या अपडेटनंतर 90 दिवसांनी ती हटवली जाते.', or: 'किंवा',
  orderNo: 'ऑर्डर क्रमांक', placed: 'तुमची ऑर्डर दुकानापर्यंत पोहोचली आहे. स्थिती पाहण्यासाठी हे पेज जपून ठेवा.', shopSays: 'दुकानाचा संदेश', bring: 'या ऑर्डरसाठी डॉक्टरांची वैध चिठ्ठी आवश्यक आहे. ती दुकानात दाखवा किंवा WhatsApp वर पाठवा.', bring2: 'या ऑर्डरसाठी डॉक्टरांची वैध चिठ्ठी आवश्यक आहे. ऑर्डर निश्चित होण्यापूर्वी ती दुकानात दाखवा.', status: { new: 'दुकानाने अजून निश्चित केलेली नाही', confirmed: 'दुकानाने निश्चित केली आहे', ready: 'तयार आहे', done: 'पूर्ण झाली', cancelled: 'रद्द' }, call: 'कॉल करा', send: 'WhatsApp वर चिठ्ठी पाठवा', ask: 'WhatsApp वर विचारा', browse: 'सर्व औषधे पहा',
  open: 'चिठ्ठीची गरज नाही', rx: 'डॉक्टरांची चिठ्ठी आवश्यक', counter: 'फक्त दुकानात', undecided: 'फार्मासिस्टला विचारा',
  how: 'ऑर्डर कशी करावी', steps: [['यादी पाठवा', 'औषधे यादीत जोडा आणि याच वेबसाइटवरून दुकानाला पाठवा.'], ['आम्ही तपासतो', 'फार्मासिस्ट चिठ्ठी आणि स्टॉक तपासतात आणि तुमच्याशी बोलून किंमत निश्चित करतात.'], ['औषधे घ्या', '']],
  collect: 'बिलासह दुकानातून घेऊन जा.', delivered: (d) => `बिलासह घरपोच डिलिव्हरी. ${d}`,
  categories: 'तुम्हाला काय हवे आहे?', popular: 'रोज लागणाऱ्या वस्तू', areas: 'आम्ही येथे डिलिव्हरी करतो', about: 'दुकानाविषयी', faq: 'नेहमीचे प्रश्न',
  add: 'यादीत जोडा', out: 'स्टॉकमध्ये नाही', inStock: 'स्टॉकमध्ये आहे', price: 'किंमत', mrp: 'MRP', same: 'याच जेनेरिक नावाची औषधे', sameNote: 'डॉक्टरांना विचारल्याशिवाय लिहून दिलेले औषध बदलू नका.',
  maker: 'उत्पादक', pack: 'पॅक', none: 'औषध सापडले नाही', noneTip: 'स्पेलिंग तपासा, किंवा पट्टीवर छापलेल्या सॉल्टच्या नावाने शोधा. औषध दुकानात असू शकते, म्हणून दुकानाला विचारा.', askShop: 'WhatsApp वर विचारा', next1: 'पुढे काय होईल', total: 'एकूण', totalNote: 'अंतिम किंमत दुकान सांगेल.', n: (n) => `एकूण ${n}`, all: 'सर्व',
  updated: 'स्टॉक अपडेट', pharmacist: 'नोंदणीकृत फार्मासिस्ट', reg: 'नोंदणी क्रमांक', licence: 'औषध परवाना क्रमांक', holder: 'परवानाधारक', hours: 'वेळ', address: 'पत्ता',
  listEmpty: 'तुमची यादी रिकामी आहे.', listNote: 'विक्रीपूर्वी दुकान किंमत आणि स्टॉक निश्चित करेल. या वेबसाइटवर पैसे घेतले जात नाहीत.', listRx: 'तुमच्या यादीत चिठ्ठी लागणारे औषध आहे. ऑर्डर निश्चित करण्यापूर्वी दुकान वैध चिठ्ठी पाहील.', listSend: 'यादी WhatsApp वर पाठवा', remove: 'काढा', qty: 'संख्या', noJs: 'यादीसाठी JavaScript आवश्यक आहे. तुम्ही दुकानाला कॉल किंवा मेसेज करू शकता.',
  counterNote: 'हे औषध फक्त दुकानात, मूळ चिठ्ठी दाखवल्यावर मिळते. ते ऑनलाइन ऑर्डर करता येत नाही किंवा घरपोच मिळत नाही.',
  q: [['डॉक्टरांची चिठ्ठी लागते का?', 'होय, “डॉक्टरांची चिठ्ठी आवश्यक” असे लिहिलेल्या प्रत्येक औषधासाठी. वैध चिठ्ठीशिवाय दुकान ते औषध देऊ शकत नाही.'], ['प्रत्येक औषध येथून मागवता येते का?', 'नाही. “फक्त दुकानात” असे लिहिलेली औषधे मूळ चिठ्ठी दाखवल्यावर काउंटरवरच मिळतात.'], ['हीच अंतिम किंमत आहे का?', 'पैसे देण्यापूर्वी फार्मासिस्ट किंमत आणि स्टॉक निश्चित करतात. पॅकवर छापलेल्या MRP पेक्षा जास्त पैसे कधीही द्यावे लागत नाहीत.']],
  foot: 'या वेबसाइटवरील माहिती वैद्यकीय सल्ला नाही. औषध सुरू किंवा बंद करण्यापूर्वी डॉक्टरांना किंवा फार्मासिस्टला विचारा.', prev: 'मागील', next: 'पुढील',
  waHello: 'नमस्कार, मला औषधे मागवायची आहेत.', waAsk: (n) => `नमस्कार, मला ${n} बद्दल विचारायचे आहे.`,
};
const TEXT = { en: EN, hi: HI, mr: MR };

const ICONS = {
  pain: 'M10 4a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM12 9v7', digestion: 'M9 3v5c0 3-4 3-4 8a5 5 0 0 0 5 5c6 0 9-4 9-9s-6-5-6-1v2', antibiotic: 'M5 13l8-8a4 4 0 0 1 6 6l-8 8a4 4 0 0 1-6-6zM9 9l6 6',
  cold: 'M4 9h10a3 3 0 1 0-3-3M4 13h14a3 3 0 1 1-3 3M4 17h6', diabetes: 'M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11zM9 14h6', heart: 'M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11zM6 12h3l2-3 2 5 1-2h4',
  hormone: 'M12 5v14M12 8c-6-4-8 2-6 6s5 3 6 1M12 8c6-4 8 2 6 6s-5 3-6 1', vitamin: 'M12 7c-5-3-9 2-7 8s6 6 7 5c1 1 5 1 7-5s-2-11-7-8zM12 7c0-3 2-4 4-4', baby: 'M9 8h6l1 3v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-8zM10 8V5l2-2 2 2v3M8 14h4',
  skin: 'M8 3h8l-1 4H9zM8 7h8l1 14H7zM10 13h4', device: 'M4 5h16v11H4zM7 11h3l1-3 2 5 1-2h3M9 20h6', firstaid: 'M4 8h16v12H4zM9 8V5h6v3M12 11v6M9 14h6', other: 'M7 9h10v12H7zM8 4h8v5H8zM10 15h4M12 13v4',
};
const icon = (d) => raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`);

/** A drawn shop front carrying the shop's own name, used until a photo is added. */
function shopfront(name) {
  const boxes = [];
  for (let row = 0; row < 3; row++) {
    let x = 62;
    for (let n = 0; x < 262; n++) {
      const w = 13 + ((n * 7 + row * 5) % 15); const h = 22 + ((n * 11 + row * 3) % 17);
      boxes.push(`<rect x="${x}" y="${196 + row * 52 - h}" width="${w}" height="${h}" rx="2" class="b${(n * 3 + row) % 5}"/>`);
      x += w + 5;
    }
  }
  const size = Math.min(34, Math.floor(620 / Math.max(name.length, 1)));
  return html`<svg class="front" viewBox="0 0 480 380" role="img" aria-label="${name}">
<rect class="wall" x="24" y="34" width="432" height="316" rx="6"/><rect class="sign" x="36" y="46" width="408" height="62" rx="4"/>
<text x="240" y="${78 + size / 3}" text-anchor="middle" font-size="${size}">${name}</text>
<rect class="glass" x="48" y="140" width="232" height="180"/>${raw(boxes.join(''))}
<path class="shelf" d="M48 196h232M48 248h232M48 300h232"/><rect class="counter" x="40" y="300" width="248" height="50"/>
<path class="cross" d="M156 311h16v-0h0v9h9v12h-9v9h-16v-9h-9v-12h9z"/>
<rect class="door" x="308" y="140" width="112" height="210"/><rect class="glass" x="320" y="152" width="88" height="120"/><circle class="knob" cx="398" cy="292" r="5"/>
<path class="awning" d="M30 108h420l14 34H16z"/>${raw([0, 1, 2, 3, 4, 5, 6].map((i) => `<path class="stripe" d="M${60 + i * 60} 108h30l${(i - 2.5) * 2} 34h-32z"/>`).join(''))}
<rect class="ground" x="0" y="350" width="480" height="8" rx="4"/></svg>`;
}

const waNumber = (p) => { const d = p.whatsapp.replace(/\D/g, '').slice(-10); return d.length === 10 ? `91${d}` : ''; };
const wa = (p, text) => `https://wa.me/${waNumber(p)}?text=${encodeURIComponent(text)}`;

function shell({ p, lang, title, path = '', q = '', updatedAt }, body) {
  const t = TEXT[lang];
  const base = `${p.base}`;
  const l = langQuery(lang);
  const ordering = Boolean(p.orders_on);
  return html`${raw('<!doctype html>')}<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title ? `${title} | ${p.name}` : `${p.name}${p.district && `, ${p.district}`}`}</title><meta name="description" content="${p.name}, ${p.address}">
<meta name="theme-color" content="#ffffff"><link rel="icon" href="/static/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/static/style.css"><link rel="stylesheet" href="/static/shop.css"><script src="/static/shop.js" defer></script></head>
<body class="shopsite ${p.theme}" data-shop="${p.slug}" data-inlist="${t.added}" data-less="${t.less}" data-more="${t.more}">
<a class="skip" href="#main">${t.skip}</a><p class="sr" role="status" data-say></p>
<header class="top"><div class="wrap"><a class="name" href="${base}/${l}" translate="no">${p.name}<small>${p.district}</small></a>
<form action="${base}/medicines" role="search"><input type="search" name="q" value="${q}" placeholder="${t.search}…" aria-label="${t.search}" autocomplete="off" spellcheck="false">${langField(lang)}<button>${t.find}</button></form>
<nav aria-label="${p.name}"><a href="${base}/medicines${l}" ${raw(path === '/medicines' ? 'aria-current="page"' : '')}>${t.medicines}</a><a href="${base}/stock${l}">${t.stock}</a>${ordering && html`<a class="mylist" href="${base}/list${l}">${t.list} <b data-count></b></a>`}<span class="langs">${langLinks(lang, `${base}${path || '/'}`)}</span></nav></div></header>
<main id="main" tabindex="-1">${body}${ordering && !/^\/(list|order)/.test(path) && html`<a class="listbar" href="${base}/list${l}" data-listbar hidden>${t.viewList} <b data-count></b></a>`}</main>
<footer class="foot" id="visit"><div class="wrap"><div><h2>${p.name}</h2><p>${p.address}${p.district && `, ${p.district}`}</p>${p.hours && html`<p>${t.hours}: ${p.hours}</p>`}${p.phone && html`<p><a href="tel:${p.phone.replace(/[^\d+]/g, '')}">${p.phone}</a></p>`}</div>
<dl><div><dt>${t.licence}</dt><dd>${p.licence_nos}</dd></div><div><dt>${t.holder}</dt><dd>${p.holder}</dd></div></dl>
<div class="person">${p.has_photo ? html`<img src="${base}/photo" alt="${p.pharmacist_name}" width="66" height="78" loading="lazy">` : ''}<dl><div><dt>${t.pharmacist}</dt><dd>${p.pharmacist_name}</dd></div><div><dt>${t.reg}</dt><dd>${p.pharmacist_reg}</dd></div></dl></div>
<p class="small">${updatedAt && html`${t.updated}: ${when(updatedAt, lang)}. <a href="${base}/stock${l}">${t.stock}</a>. `}${t.foot}</p></div></footer></body></html>`;
}

function parts({ p, lang }) {
  const t = TEXT[lang];
  const l = langQuery(lang);
  const ordering = Boolean(p.orders_on);
  const price = (m) => {
    const now = m.price ?? m.mrp;
    if (now == null) return '';
    return html`<p class="price"><strong>₹${rupees(now)}</strong>${m.price != null && m.mrp != null && m.price < m.mrp && html` <span>${t.mrp} ₹${rupees(m.mrp)}</span>`}</p>`;
  };
  const badge = (m) => html`<span class="badge ${m.rule}">${m.rule === 'ask' ? t.undecided : t[m.rule]}</span>`;
  const action = (m) => {
    if (m.qty <= 0) return html`<span class="out">${t.out}</span>`;
    if (!ordering || m.rule === 'counter') return html`<span class="in">${t.inStock}</span>`;
    if (m.rule === 'ask' && !waNumber(p)) return html`<span class="in">${t.inStock}</span>`;
    if (m.rule === 'ask') return html`<a class="btn second" href="${wa(p, t.waAsk(m.brand))}" target="_blank" rel="noopener">${t.ask}</a>`;
    return html`<button type="button" class="second" data-add="${m.key}" data-name="${m.brand}" data-pack="${m.pack}" data-rx="${m.rule === 'rx' ? 1 : 0}">${t.add}</button>`;
  };
  const card = (m) => html`<li>${badge(m)}<h3><a href="${p.base}/medicine/${encodeURIComponent(m.key)}${l}" translate="no">${m.brand}</a></h3><p>${m.generic}<br>${m.pack}</p><div class="buy">${price(m)}${action(m)}</div></li>`;
  return { t, l, ordering, price, badge, action, card };
}

export function shopHome(ctx) {
  const { p, products, latest, lang } = ctx;
  const { t, l, ordering, card } = parts(ctx);
  const base = `${p.base}`;
  const counts = new Map();
  products.forEach((m) => counts.set(m.category, (counts.get(m.category) ?? 0) + 1));
  // Prescription medicines are never promoted on the home page.
  const open = products.filter((m) => m.rule === 'open' && m.qty > 0);
  const popular = (open.some((m) => m.featured) ? open.filter((m) => m.featured) : open).slice(0, 8);
  const areas = p.areas.split('\n').map((a) => a.trim()).filter(Boolean);
  const steps = t.steps.map(([h, d], n) => [h, n === 2 ? (p.delivery ? t.delivered(p.delivery) : t.collect) : d]);
  return shell({ p, lang, updatedAt: latest?.published_at }, html`
<section class="hero"><div class="wrap"><div><h1>${p.tagline || (p.type === 'hospital' ? t.headlineH : t.headline)}</h1>
<p class="lead">${[p.hospital_name, p.address, p.district].filter(Boolean).join(', ')}${p.hours && html`<br>${t.hours}: ${p.hours}`}</p>
<p class="cta"><a class="btn" href="${base}/medicines${l}">${ordering ? t.order : t.browse}</a>
${ordering && waNumber(p) && html`<a class="btn ghost" href="${wa(p, t.waHello)}" target="_blank" rel="noopener">${t.send}</a>`}
${p.phone && html`<a class="btn ghost" href="tel:${p.phone.replace(/[^\d+]/g, '')}">${t.call} ${p.phone}</a>`}</p></div>
${p.has_shop_photo ? html`<img class="front" src="${base}/shop-photo" alt="${p.name}" width="800" height="600" fetchpriority="high">` : shopfront(p.name)}</div></section>
<section class="trust"><dl class="wrap"><div><dt>${t.licence}</dt><dd>${p.licence_nos || '–'}</dd></div><div><dt>${t.pharmacist}</dt><dd>${p.pharmacist_name || '–'}<small>${p.pharmacist_reg}</small></dd></div>
<div><dt>${t.updated}</dt><dd>${latest ? when(latest.published_at, lang) : '–'}<small><a href="${base}/stock${l}">${t.stock}</a></small></dd></div></dl></section>
${counts.size > 0 && html`<section class="wrap"><h2>${t.categories}</h2><ul class="cats">${CATEGORIES.filter((c) => counts.has(c.id)).map((c) => html`<li><a href="${base}/medicines?${new URLSearchParams({ category: c.id, ...langParams(lang) })}">${icon(ICONS[c.id])}<span><b>${c[lang]}</b><small>${t.n(counts.get(c.id))}</small></span></a></li>`)}</ul></section>`}
${popular.length > 0 && html`<section class="wrap"><h2>${t.popular}</h2><ul class="cards">${popular.map(card)}</ul><p><a href="${base}/medicines${l}">${t.browse}</a></p></section>`}
${ordering && html`<section class="band"><div class="wrap"><h2>${t.how}</h2><ol class="steps">${steps.map(([h, d]) => html`<li><h3>${h}</h3><p>${d}</p></li>`)}</ol></div></section>`}
${ordering && p.delivery && areas.length > 0 && html`<section class="wrap"><h2>${t.areas}</h2><ul class="areas">${areas.map((a) => html`<li>${a}</li>`)}</ul></section>`}
<section class="wrap two">${p.about && html`<div><h2>${t.about}</h2>${p.about.split(/\n+/).map((x) => html`<p>${x}</p>`)}</div>`}
<div><h2>${t.faq}</h2>${t.q.filter((_, n) => ordering || n !== 1).map(([q, a]) => html`<details><summary>${q}</summary><p>${a}</p></details>`)}</div></section>`);
}

export function shopList(ctx) {
  const { p, lang, latest, items, total, q, category, page, pages, present } = ctx;
  const { t, l, card } = parts(ctx);
  const href = (o) => `${p.base}/medicines?${new URLSearchParams({ ...(q && { q }), ...(category && { category }), ...langParams(lang), ...o })}`;
  const name = CATEGORIES.find((c) => c.id === category)?.[lang];
  return shell({ p, lang, q, title: name ?? t.medicines, path: '/medicines', updatedAt: latest?.published_at }, html`<section class="wrap browse"><nav class="chips" aria-label="${t.filter}"><a href="${p.base}/medicines?${new URLSearchParams({ ...(q && { q }), ...langParams(lang) })}" ${raw(category ? '' : 'aria-current="true"')}>${t.all}</a>${CATEGORIES.filter((c) => present.has(c.id) || c.id === category).map((c) => html`<a href="${p.base}/medicines?${new URLSearchParams({ ...(q && { q }), category: c.id, ...langParams(lang) })}" ${raw(category === c.id ? 'aria-current="true"' : '')}>${c[lang]} <span>${present.get(c.id) ?? 0}</span></a>`)}</nav>
<div><h1>${q ? t.found(q) : name ?? t.medicines}</h1><p class="muted">${[q && name, t.n(total)].filter(Boolean).join(', ')}</p>${items.length ? html`<h2 class="sr">${name ?? t.medicines}</h2><ul class="cards">${items.map(card)}</ul>` : html`<div class="empty"><h2>${t.none}${q && html` “${q}”`}</h2><p>${t.noneTip}</p>
<p class="cta"><a class="btn" href="${p.base}/medicines${l}">${t.browse}</a>${waNumber(p) ? html`<a class="btn second" href="${wa(p, t.waAsk(q || t.medicines))}" target="_blank" rel="noopener">${t.askShop}</a>` : p.phone && html`<a class="btn second" href="tel:${p.phone.replace(/[^\d+]/g, '')}">${t.call} ${p.phone}</a>`}</p></div>`}
${pages > 1 && html`<nav class="pages">${page > 1 && html`<a href="${href({ page: page - 1 })}">${t.prev}</a>`}<span>${page} / ${pages}</span>${page < pages && html`<a href="${href({ page: page + 1 })}">${t.next}</a>`}</nav>`}</div></section>`);
}

export function shopMedicine(ctx) {
  const { p, lang, latest, m, same } = ctx;
  const { t, price, badge, action, card } = parts(ctx);
  const c = CATEGORIES.find((x) => x.id === m.category);
  return shell({ p, lang, title: m.brand, path: `/medicine/${encodeURIComponent(m.key)}`, updatedAt: latest?.published_at }, html`<section class="wrap"><div class="medicine"><div class="art">${icon(ICONS[m.category])}</div>
<div><p><a href="${p.base}/medicines?${new URLSearchParams({ category: c.id, ...langParams(lang) })}">${c[lang]}</a></p><h1 translate="no">${m.brand}</h1><p class="lead">${m.generic}</p>${badge(m)}
<dl>${m.manufacturer && html`<div><dt>${t.maker}</dt><dd>${m.manufacturer}</dd></div>`}${m.pack && html`<div><dt>${t.pack}</dt><dd>${m.pack}</dd></div>`}</dl>${m.rule === 'counter' && html`<p class="alert warn">${t.counterNote}</p>`}<div class="buy">${price(m)}${action(m)}</div></div></div>
${same.length > 0 && html`<h2>${t.same}</h2><p class="muted">${t.sameNote}</p><ul class="cards">${same.map(card)}</ul>`}</section>`);
}

export function shopOrder(ctx) {
  const { p, lang, latest } = ctx;
  const { t, l } = parts(ctx);
  return shell({ p, lang, title: t.list, path: '/list', updatedAt: latest?.published_at }, html`<section class="wrap narrowpage"><h1>${t.list}</h1><noscript><p class="alert warn">${t.noJs}</p></noscript>
<p class="undo" hidden data-undo><span>${t.removed}</span><button type="button" class="link">${t.undo}</button></p>
<div id="list" hidden data-number="${waNumber(p)}" data-hello="${t.waHello}" data-remove="${t.remove}" data-qty="${t.qty}" data-rx="${t.rx}"><ul class="order"></ul><p class="alert warn" data-rxnote hidden>${t.listRx}</p>
<form method="post" action="${p.base}/order" class="card"><input type="hidden" name="lines"><input type="hidden" name="lang" value="${lang}">
<label>${t.yourName}<input name="name" maxlength="100" autocomplete="name" required></label><label>${t.phone}<input name="phone" type="tel" inputmode="numeric" maxlength="15" autocomplete="tel-national" required></label>
${p.delivery && html`<label>${t.where}<textarea name="address" rows="2" maxlength="300" autocomplete="street-address"></textarea></label>`}<label>${t.note}<input name="note" maxlength="500" autocomplete="off"></label>
<button>${t.place}</button><p class="muted">${t.listNote} ${t.consent}</p></form>
${waNumber(p) && html`<p>${t.or} <a data-send target="_blank" rel="noopener">${t.listSend}</a></p>`}</div>
<p class="empty" id="nolist" hidden>${t.listEmpty}<br><a href="${p.base}/medicines${l}">${t.browse}</a></p></section>`);
}

export function shopTrack(ctx) {
  const { p, lang, latest, order } = ctx;
  const { t } = parts(ctx);
  const lines = JSON.parse(order.lines);
  const steps = ['new', 'confirmed', 'ready', 'done'];
  const priced = lines.every((x) => x.price != null);
  const waiting = lines.some((x) => x.rx) && !order.rx_checked_by && order.status === 'new';
  return shell({ p, lang, title: `${t.orderNo} ${order.id}`, path: `/order/${order.token}`, updatedAt: latest?.published_at }, html`<section class="wrap narrowpage" data-placed><h1>${t.orderNo} ${order.id}</h1>
<p class="alert ${order.status === 'cancelled' ? 'bad' : 'good'}"><strong>${order.status === 'new' ? t.placed : t.status[order.status]}</strong></p>
${order.status !== 'cancelled' && html`<ol class="track">${steps.map((s, n) => html`<li class="${n <= steps.indexOf(order.status) && 'on'}">${t.status[s]}</li>`)}</ol>`}
${order.status === 'new' && html`<h2>${t.next1}</h2><p>${t.steps[1][1]} ${p.delivery && order.address ? t.delivered(p.delivery) : t.collect}</p>`}
${waiting && html`<p class="alert warn">${waNumber(p) ? html`${t.bring} <a href="${wa(p, `${t.orderNo} ${order.id}`)}" target="_blank" rel="noopener">WhatsApp</a>` : t.bring2}</p>`}
${order.reply && html`<div class="card"><h2>${t.shopSays}</h2><p>${order.reply}</p></div>`}
<ul class="order">${lines.map((x) => html`<li><span>${x.name}<small>${[x.pack, x.rx && t.rx].filter(Boolean).join(' · ')}</small></span><span>× ${x.n}</span><span>${x.price != null && `₹${rupees(x.price * x.n)}`}</span></li>`)}${priced && html`<li><span>${t.total}<small>${t.totalNote}</small></span><span></span><span>₹${rupees(lines.reduce((sum, x) => sum + x.price * x.n, 0))}</span></li>`}</ul>
<p class="muted">${t.listNote}</p></section>`);
}
