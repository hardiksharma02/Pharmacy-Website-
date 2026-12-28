// The languages of the public pages. English needs no ?lang in the address.
import { html } from './html.js';

export const LANGS = { en: { name: 'English', locale: 'en-IN' }, hi: { name: 'हिन्दी', locale: 'hi-IN' }, mr: { name: 'मराठी', locale: 'mr-IN-u-nu-latn' } };
export const langFrom = (value) => (typeof value === 'string' && Object.hasOwn(LANGS, value) ? value : 'en');
/** What an address needs to stay in this language. */
export const langParams = (lang) => (lang === 'en' ? {} : { lang });
export const langQuery = (lang) => (lang === 'en' ? '' : `?lang=${lang}`);
export const langField = (lang) => lang !== 'en' && html`<input type="hidden" name="lang" value="${lang}">`;
/** Links to this same page in the other languages. */
export const langLinks = (lang, path) => Object.entries(LANGS).filter(([id]) => id !== lang).map(([id, l]) => html`<a href="${path}${langQuery(id) || (path ? '' : '?')}" lang="${id}" hreflang="${id}">${l.name}</a>`);
