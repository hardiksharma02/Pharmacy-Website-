// Sorts stock into shop categories and decides how each medicine may be requested.

export const CATEGORIES = [
  ['pain', 'Fever and pain', 'बुखार और दर्द', 'ताप आणि वेदना'], ['digestion', 'Acidity and digestion', 'एसिडिटी और पाचन', 'अ‍ॅसिडिटी आणि पचन'],
  ['antibiotic', 'Antibiotics', 'एंटीबायोटिक', 'अँटिबायोटिक'], ['cold', 'Cold, cough and allergy', 'सर्दी, खांसी और एलर्जी', 'सर्दी, खोकला आणि अ‍ॅलर्जी'],
  ['diabetes', 'Diabetes', 'मधुमेह (शुगर)', 'मधुमेह (शुगर)'], ['heart', 'Heart and blood pressure', 'हृदय और रक्तचाप', 'हृदय आणि रक्तदाब'],
  ['hormone', 'Thyroid and hormones', 'थायरॉइड और हार्मोन', 'थायरॉइड आणि हार्मोन'], ['vitamin', 'Vitamins and supplements', 'विटामिन और सप्लीमेंट', 'व्हिटॅमिन आणि सप्लिमेंट'],
  ['baby', 'Mother and baby', 'माँ और शिशु', 'आई आणि बाळ'], ['skin', 'Skin and hair', 'त्वचा और बाल', 'त्वचा आणि केस'],
  ['device', 'Devices and tests', 'उपकरण और जाँच', 'उपकरणे आणि तपासणी'], ['firstaid', 'First aid and surgical', 'प्राथमिक उपचार और सर्जिकल', 'प्रथमोपचार आणि सर्जिकल'],
  ['other', 'Other medicines', 'अन्य दवाएँ', 'इतर औषधे'],
].map(([id, en, hi, mr]) => ({ id, en, hi, mr }));

/** open: can be requested. rx: can be requested, prescription needed. counter: H1/X/narcotic, shop only. ask: not classified yet. */
export const RULES = {
  open: 'No prescription needed', rx: 'Prescription needed (Schedule H)',
  counter: 'At the shop only (Schedule H1, X, narcotic)', ask: 'Not decided: customer must ask',
};

const CATEGORY_WORDS = [
  ['device', /thermometer|glucometer|test strip|bp monitor|nebuli[sz]er|oximeter/],
  ['firstaid', /povidone|bandage|gauze|cotton|syringe|cannula|antiseptic|surgical|gloves|plaster/],
  ['baby', /diaper|baby|infant|gripe/],
  ['antibiotic', /cillin|cef|mycin|floxacin|penem|cycline|metronidazole|tazobactam/],
  ['diabetes', /metformin|gliptin|glimepiride|gliclazide|insulin|gliflozin/],
  ['heart', /sartan|dipine|statin|olol\b|aspirin|clopidogrel|furosemide|heparin|enoxaparin|\w+pril\b/],
  ['hormone', /thyrox|carbimazole|progesterone/],
  ['digestion', /prazole|ondansetron|domperidone|rehydration|\bors\b|antacid|lactulose|famotidine/],
  ['cold', /cetirizine|montelukast|salbutamol|budesonide|ambroxol|dextromethorphan|loratadine|fexofenadine/],
  ['vitamin', /vitamin|calcium|zinc|folic|\biron\b|protein powder|multivitamin/],
  ['skin', /clotrimazole|sunscreen|calamine|ketoconazole|minoxidil/],
  ['pain', /paracetamol|ibuprofen|diclofenac|aceclofenac|naproxen|mefenamic/],
];
const COUNTER = /alprazolam|diazepam|nitrazepam|clonazepam|lorazepam|midazolam|chlordiazepoxide|zolpidem|codeine|tramadol|morphine|fentanyl|buprenorphine|pentazocine|tapentadol|ketamine|methylphenidate|phenobarb|diphenoxylate|cefixime|cefdinir|cefditoren|cefepime|cefoperazone|cefotaxime|cefpodoxime|ceftazidime|ceftibuten|ceftizoxime|ceftriaxone|penem|levofloxacin|moxifloxacin|gemifloxacin|sparfloxacin|rifampicin|rifabutin|isoniazid|ethambutol|pyrazinamide|ethionamide|cycloserine|clofazimine|capreomycin/;
const INJECTED = /injection|infusion|vial|ampoule|\biv\b|lactate|dextrose|sodium chloride|insulin/;
// Short on purpose: anything not clearly listed waits for the shop to decide.
const OPEN = /^(paracetamol( \d+ ?mg)?|ors sachet.*|oral rehydration.*|povidone iodine.*|disposable syringe.*|digital thermometer.*|cotton.*|bandage.*|vitamin c.*|calcium \+ vitamin d3.*)$/;

export function guess(item) {
  const text = `${item.generic || ''} ${item.brand}`.toLowerCase();
  const category = CATEGORY_WORDS.find(([, re]) => re.test(text))?.[0] ?? 'other';
  let rule = 'ask';
  if (COUNTER.test(text)) rule = 'counter';
  else if (OPEN.test((item.generic || '').trim().toLowerCase())) rule = 'open';
  else if (INJECTED.test(text) || !['other', 'device', 'firstaid', 'baby', 'vitamin'].includes(category)) rule = 'rx';
  return { category, rule };
}

export const productKey = (i) => [i.brand, i.pack, i.manufacturer].join(' ').toLowerCase()
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 150);

/** One entry per product: batches are added together and the highest price is shown, never one the shop may not honour. */
export function catalogue(items, overrides) {
  const saved = new Map(overrides.map((o) => [o.key, o]));
  const products = new Map();
  const top = (a, b) => (a == null ? b : b == null ? a : Math.max(a, b));
  for (const i of items) {
    const key = productKey(i);
    const seen = products.get(key);
    if (seen) { seen.qty += i.qty; seen.mrp = top(seen.mrp, i.mrp); seen.price = top(seen.price, i.ptc); continue; }
    const o = saved.get(key);
    products.set(key, { key, brand: i.brand, generic: i.generic, manufacturer: i.manufacturer, pack: i.pack, qty: i.qty,
      mrp: i.mrp, price: i.ptc, ...(o ? { category: o.category, rule: o.rule } : guess(i)), featured: !!o?.featured, decided: !!o });
  }
  return [...products.values()];
}

export const matches = (q) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return (p) => { const text = `${p.brand} ${p.generic} ${p.manufacturer}`.toLowerCase(); return words.every((w) => text.includes(w)); };
};
