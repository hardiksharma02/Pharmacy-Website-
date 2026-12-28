import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../server.js';
import { publicDemoDb } from '../lib/demo.js';

test('every public page works in Marathi and keeps the language in its links', async (t) => {
  const db = await publicDemoDb();
  const server = createApp({ db, baseUrl: 'http://localhost', demo: true }).listen(0);
  await new Promise((done) => server.once('listening', done));
  t.after(async () => { server.closeAllConnections(); server.close(); await db.close(); });
  const at = `http://127.0.0.1:${server.address().port}`;
  const { token } = await db.one('SELECT token FROM orders LIMIT 1');
  const shop = '/p/demo-medical-store';
  const key = /medicine\/([^"?]+)/.exec(await (await fetch(at + shop)).text())[1];
  for (const path of ['', '/medicines', '/medicines?category=pain', '/medicines?q=zzzz', `/medicine/${key}`, '/list', `/order/${token}`, '/stock']) {
    const res = await fetch(`${at}${shop}${path}${path.includes('?') ? '&' : '?'}lang=mr`);
    const page = await res.text();
    assert.equal(res.status, 200, path);
    assert.match(page, /<html lang="mr">/, path);
    assert.match(page, /औषध परवाना क्रमांक/, path);
    assert.doesNotMatch(page, /undefined|\[object/, path);
    assert.match(page, /lang="hi"[^>]*>हिन्दी/, path);
    // Only the links to other languages may leave Marathi.
    const links = [...page.matchAll(/<a [^>]*href="(\/p\/[^"]*)"[^>]*>/g)].filter(([tag]) => !tag.includes('hreflang'));
    for (const [, href] of links) assert.match(href, /lang=mr/, `${path} links to ${href}`);
  }
  const sent = await fetch(`${at}${shop}/order`, { method: 'POST', redirect: 'manual', headers: { origin: at }, body: new URLSearchParams({ lang: 'mr', name: 'A', phone: '9000000000', lines: JSON.stringify([{ key: decodeURIComponent(key), n: 1 }]) }) });
  assert.equal(sent.status, 303, await sent.clone().text());
  assert.match(sent.headers.get('location'), /lang=mr/);
  assert.match(await (await fetch(`${at}${shop}?lang=constructor`)).text(), /<html lang="en">/);
  assert.match(await (await fetch(`${at}/p/demo-medical-pune?lang=mr`)).text(), /पुणे/);
});
