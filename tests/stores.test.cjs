const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const analytics = fs.readFileSync(path.join(root, 'assets/analytics.js'), 'utf8');
const stores = fs.readFileSync(path.join(root, 'assets/stores.js'), 'utf8');

const UA = {
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
};

function page(file, url, platform) {
  const dom = new JSDOM(fs.readFileSync(path.join(root, file), 'utf8'), {
    url, runScripts: 'outside-only', pretendToBeVisual: true,
    beforeParse(window) {
      Object.defineProperty(window.navigator, 'userAgent', { get: () => UA[platform] });
    },
  });
  const events = [];
  dom.window.gtag = (kind, name, params) => events.push({ kind, name, ...params });
  dom.window.eval(analytics);
  dom.window.eval(stores);
  dom.window.document.addEventListener('click', e => e.preventDefault());
  return { dom, window: dom.window, document: dom.window.document, events };
}
const visible = (w, el) => w.getComputedStyle(el).display !== 'none';
const links = (d, host) => [...d.querySelectorAll(`a[href^="https://${host}/"]`)];

test('Android shows only Google Play links and hides iPhone placeholders', () => {
  const { dom, window: w, document: d } = page('index.html', 'https://www.datgamesstudio.com/', 'android');
  assert.equal(d.documentElement.dataset.platform, 'android');
  assert.ok(links(d, 'apps.apple.com').length > 0);
  assert.ok(links(d, 'apps.apple.com').every(a => !visible(w, a)));
  assert.ok(links(d, 'play.google.com').every(a => visible(w, a)));
  assert.ok([...d.querySelectorAll('.store-btn.is-soon')].every(el => !visible(w, el)));
  dom.window.close();
});

test('iOS shows only App Store links; games without an iPhone app keep "coming soon"', () => {
  const { dom, window: w, document: d } = page('index.html', 'https://www.datgamesstudio.com/', 'ios');
  assert.ok(links(d, 'play.google.com').every(a => !visible(w, a)));
  assert.ok(links(d, 'apps.apple.com').every(a => visible(w, a)));
  dom.window.close();
  const table = page('play/twenty-nine/index.html', 'https://www.datgamesstudio.com/play/twenty-nine/', 'ios');
  const soon = table.document.querySelector('.store-btn.is-soon');
  assert.ok(soon && visible(table.window, soon));
  table.dom.window.close();
});

test('desktop keeps both stores', () => {
  const { dom, window: w, document: d } = page('play/hearts/index.html', 'https://www.datgamesstudio.com/play/hearts/', 'desktop');
  assert.ok(links(d, 'play.google.com').every(a => visible(w, a)));
  assert.ok(links(d, 'apps.apple.com').every(a => visible(w, a)));
  dom.window.close();
});

test('store links carry a Play install referrer once used, and leave the visible tags alone', () => {
  const { dom, window: w, document: d } = page('index.html', 'https://www.datgamesstudio.com/', 'desktop');
  const link = d.querySelector('#game-hearts a[href*="play.google.com"]');
  link.querySelector('span').dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const q = new URL(link.href).searchParams;
  assert.equal(q.get('id'), 'com.datgames.hearts');
  assert.equal(q.get('utm_source'), 'website');
  assert.equal(q.get('referrer'), 'utm_source=website&utm_medium=organic&utm_campaign=homepage&utm_content=hearts');
  assert.ok(link.href.includes('referrer=utm_source%3Dwebsite%26utm_medium%3Dorganic'));
  const once = link.href;
  link.dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true }));
  assert.equal(link.href, once);
  dom.window.close();
});

test('every page that loads analytics.js also loads stores.js right after it', () => {
  const html = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p); else if (e.name.endsWith('.html')) html.push(p);
    }
  };
  walk(root);
  const missing = html.filter(f => {
    const s = fs.readFileSync(f, 'utf8');
    return s.includes('/assets/analytics.js') && !/analytics\.js[^"]*"><\/script>\s*<script defer src="\/assets\/stores\.js/.test(s);
  });
  assert.deepEqual(missing.map(f => path.relative(root, f)), []);
});
