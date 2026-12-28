// Tagged template that escapes every value unless it is already html.
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (v) => {
  if (v instanceof Html) return v.s;
  if (Array.isArray(v)) return v.map(show).join('');
  return v == null || v === false ? '' : esc(v);
};
export const html = (parts, ...values) => new Html(parts.reduce((out, p, i) => out + show(values[i - 1]) + p));
export const raw = (s) => new Html(s);
