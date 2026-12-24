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
  const soon = d.querySelector('#game-twentynine .store-btn.is-soon');
  assert.ok(soon && visible(w, soon));
  dom.window.close();
});

test('desktop keeps both stores and never shows the install prompt', async () => {
  const { dom, window: w, document: d } = page('play/hearts/index.html', 'https://www.datgamesstudio.com/play/hearts/', 'desktop');
  assert.ok(links(d, 'play.google.com').every(a => visible(w, a)));
  assert.ok(links(d, 'apps.apple.com').every(a => visible(w, a)));
  assert.equal(w.DATInstallPrompt, undefined);
  dom.window.close();
});

test('finishing a round on Android offers that game on Google Play, once per session', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { dom, window: w, document: d, events } = page('play/hearts/index.html', 'https://www.datgamesstudio.com/play/hearts/', 'android');
  w.DATAnalytics.startMatch();
  w.DATAnalytics.roundFinish({ round_number: 1, result: 'won' });
  assert.equal(d.querySelector('.install-sheet'), null, 'waits for the result screen first');
  t.mock.timers.tick(1800);
  const sheet = d.querySelector('.install-sheet');
  assert.ok(sheet);
  const go = sheet.querySelector('.install-go');
  const url = new URL(go.href);
  assert.equal(url.hostname, 'play.google.com');
  assert.equal(url.searchParams.get('id'), 'com.datgames.hearts');
  assert.equal(url.searchParams.get('utm_content'), 'post_game');
  assert.match(sheet.textContent, /Get the Hearts app/);
  assert.equal(events.findLast(e => e.name === 'install_prompt')?.action, 'shown');
  go.click();
  const click = events.findLast(e => e.name === 'store_click');
  assert.equal(click.placement, 'install_prompt');
  assert.equal(click.game, 'hearts');
  // Same session: no second prompt.
  w.DATAnalytics.startMatch(); w.DATAnalytics.finishMatch({ result: 'lost' });
  t.mock.timers.tick(2000);
  assert.equal(events.filter(e => e.name === 'install_prompt' && e.action === 'shown').length, 1);
  dom.window.close();
});

test('iOS prompt links to the App Store, dismissing snoozes it for a week', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { dom, window: w, document: d, events } = page('play/spades/index.html', 'https://www.datgamesstudio.com/play/spades/', 'ios');
  w.DATAnalytics.startMatch(); w.DATAnalytics.finishMatch({ result: 'won' });
  t.mock.timers.tick(1800);
  const sheet = d.querySelector('.install-sheet');
  const url = new URL(sheet.querySelector('.install-go').href);
  assert.equal(url.hostname, 'apps.apple.com');
  assert.equal(url.pathname, '/app/id6443504649');
  assert.equal(url.searchParams.get('ct'), 'web_post_game');
  sheet.querySelector('.install-close').click();
  assert.equal(events.findLast(e => e.name === 'install_prompt').action, 'dismiss');
  const until = Number(w.localStorage.getItem('dat:install-prompt:snooze-until'));
  const week = 7 * 24 * 60 * 60 * 1000;
  assert.ok(Math.abs(until - w.Date.now() - week) < 5000);
  // A new session within the week stays quiet.
  w.sessionStorage.clear();
  w.DATAnalytics.startMatch(); w.DATAnalytics.finishMatch({ result: 'won' });
  t.mock.timers.tick(2000);
  assert.equal(d.querySelectorAll('.install-sheet').length, 0);
  dom.window.close();
});

test('no prompt on iOS for games without an iPhone app', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { dom, window: w, document: d } = page('play/twenty-nine/index.html', 'https://www.datgamesstudio.com/play/twenty-nine/', 'ios');
  w.DATAnalytics.startMatch(); w.DATAnalytics.finishMatch({ result: 'won' });
  t.mock.timers.tick(2000);
  assert.equal(d.querySelector('.install-sheet'), null);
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
