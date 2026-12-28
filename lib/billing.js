// Plans, payments and renewal dates. This is a record only: no money moves through the app.
const inIndia = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
export const today = () => inIndia.format(Date.now());
export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
export const daysUntil = (date, from = today()) => Math.round((Date.parse(date) - Date.parse(from)) / 86400000);
export const showDate = (date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(Date.parse(date));

/** 31 January plus one month is 28 (or 29) February, not 3 March. */
export function addMonths(date, months) {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + months, 0));
  last.setUTCDate(Math.min(d, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

/** Paying early adds to the time left. Paying late starts from the day of payment. */
export const nextPaidUntil = (paidUntil, paidOn, months) => addMonths(paidUntil && paidUntil > paidOn ? paidUntil : paidOn, months);

export function dueState(date, now = today(), warnDays = 30) {
  if (!date) return 'none';
  const days = daysUntil(date, now);
  return days < 0 ? 'late' : days <= warnDays ? 'soon' : 'ok';
}

/** A monthly plan would always be "due within 30 days", so it gets a week's notice instead. */
export const planState = (p, now = today()) => dueState(p.paid_until, now, p.plan_months === 1 ? 7 : 30);

export const PERIODS = { 1: 'a month', 3: 'every 3 months', 12: 'a year' };
