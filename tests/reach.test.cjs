// The homepage hand, the game pages in other languages, and the playable hands on rules pages.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const text = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const ORIGIN = 'https://www.datgamesstudio.com';
const tick = (ms = 2) => new Promise((r) => setTimeout(r, ms));
const LANGS = { fa: 'hokm', ar: 'estimation', bn: 'twenty-nine', hi: 'callbreak', ne: 'callbreak' };
const DEALS = ['callbreak', 'hokm', 'twenty-nine', 'estimation'];
const GUIDES = ['callbreak', 'hokm', 'twenty-nine', 'tarneeb', 'spades', 'whist', 'hearts', 'bray', 'estimation', 'baloot', 'belote'];

/** A page with its own scripts, in page order; modules can import from the site. */
async function visit(url, storage = {}) {
  const { pathname } = new URL(url, ORIGIN);
  const dom = new JSDOM(text(`${pathname.slice(1)}index.html`), { url: ORIGIN + url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const d = w.document;
  const events = [];
  const errors = [];
  w.gtag = (_, name, params) => events.push({ name, ...params });
  w.matchMedia = (q) => ({ matches: /reduced-motion/.test(q), addEventListener() {} });
  w.addEventListener('error', (e) => errors.push(e.error));
  for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  d.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });
  Object.defineProperty(d, 'readyState', { configurable: true, get: () => 'interactive' });
  const context = dom.getInternalVMContext();
  const cache = new Map();
  const load = (file) => {
    if (!cache.has(file)) cache.set(file, new vm.SourceTextModule(text(path.relative(root, file)), { context, identifier: file, importModuleDynamically: async (s, from) => {
      const m = load(resolve(s, from));
      if (m.status === 'unlinked') await m.link(link);
      await m.evaluate();
      return m;
    } }));
    return cache.get(file);
  };
  const resolve = (s, parent) => (s.startsWith('/') ? path.join(root, s) : path.resolve(path.dirname(parent.identifier), s));
  const link = (s, parent) => load(resolve(s, parent));
  const schedule = w.setTimeout.bind(w);
  w.setTimeout = (fn, ms) => (ms >= 5000 ? 0 : schedule(fn, 0));
  const scripts = [...d.querySelectorAll('script[src^="/"]')].map((s) => [s.getAttribute('src').split('?')[0], s.type === 'module']);
  for (const [src, isModule] of scripts) {
    if (/recommendations(-config)?\.js|daily-teaser/.test(src)) continue; // these ask the network for a country or a puzzle
    if (!isModule) { w.eval(text(src.slice(1))); continue; }
    const m = load(path.join(root, src));
    await m.link(link);
    await m.evaluate();
  }
  d.dispatchEvent(new w.Event('DOMContentLoaded'));
  return { w, d, events, errors, module: (file) => load(path.join(root, file)).namespace, close: () => w.close() };
}
const visible = (el) => el && !el.disabled && !el.closest('[hidden]');

test('the homepage deals a hand of today and carries the answer to the table', async () => {
  const day = (() => { const now = new Date(); return Math.floor((now - now.getTimezoneOffset() * 60000) / 86400000); })();
  for (const game of DEALS) {
    // Hands already played today are not offered again, which leaves the one under test.
    const deals = Object.fromEntries(DEALS.filter((g) => g !== game).map((g) => [g, [{ day, me: 1, beat: true, line: '' }]]));
    const v = await visit('/', { 'dat:player:v1': JSON.stringify({ deals }) });
    v.d.dispatchEvent(new v.w.CustomEvent('dat:recommendations-ready'));
    for (let i = 0; i < 400 && !v.d.querySelector('.hh-fan .pcard:not(.is-back)'); i++) await tick(5);
    const box = v.d.querySelector('[data-home-hand]');
    assert.equal(box.dataset.game, game);
    assert.equal(box.querySelectorAll('.pcard').length, { callbreak: 13, hokm: 5, 'twenty-nine': 4, estimation: 13 }[game]);
    const choices = [...box.querySelectorAll('.hh-choice')];
    assert.equal(choices.length > 1, game !== 'estimation');
    for (const a of choices) assert.match(a.getAttribute('href'), new RegExp(`^/play/${game}/\\?deal=today&call=\\w+$`));
    if (game === 'estimation') assert.equal(box.querySelector('.play-big').getAttribute('href'), '/play/estimation/?deal=today');
    v.close();
  }
});

test('a call from the homepage is made at the table; anything not allowed is ignored', async () => {
  for (const [call, said] of [['4', true], ['99', false], ['<b>', false], ['4.5', false]]) {
    const v = await visit(`/play/callbreak/?deal=today&fast&call=${encodeURIComponent(call)}`);
    for (let i = 0; i < 100; i++) await tick();
    assert.equal(!!v.d.querySelector('.bid-panel:not([hidden]) .bid-btn'), !said, call);
    if (said) assert.match(v.d.querySelector('.seat-south').textContent, /\/4/);
    assert.deepEqual(v.errors, []);
    v.close();
  }
});

test('language pages are current, linked both ways, listed, and say so to search engines', () => {
  execFileSync('python3', [path.join(root, 'tools/build_languages.py'), '--check'], { stdio: 'pipe' });
  const sitemap = text('sitemap.xml');
  for (const [lang, game] of Object.entries(LANGS)) {
    const url = `${ORIGIN}/${lang}/${game}/`;
    const d = new JSDOM(text(`${lang}/${game}/index.html`)).window.document;
    assert.equal(d.documentElement.lang, lang);
    assert.equal(d.documentElement.dir, ['fa', 'ar'].includes(lang) ? 'rtl' : 'ltr');
    assert.equal(d.querySelector('link[rel=canonical]').href, url);
    assert.ok(sitemap.includes(`<loc>${url}</loc>`));
    assert.ok(fs.existsSync(path.join(root, `play/qr/${lang}-${game}.svg`)));
    const alternates = (doc) => [...doc.querySelectorAll('link[rel=alternate][hreflang]')].map((l) => `${l.hreflang} ${l.href}`);
    const english = new JSDOM(text(`play/${game}/index.html`)).window.document;
    assert.deepEqual(alternates(d), alternates(english));
    assert.ok(alternates(d).includes(`${lang} ${url}`));
    assert.ok(english.querySelector(`.lang-alt a[href="/${lang}/${game}/"]`));
  }
});

for (const [lang, game] of Object.entries(LANGS)) {
  test(`${lang}/${game}: a whole round is played with no English left on the table`, async () => {
    const v = await visit(`/${lang}/${game}/?fast`);
    const { d } = v;
    const english = new Set();
    // Letters a card player reads in any language, brand names, and links that say they are in English.
    const allowed = /Google Play|App Store|DAT Games( Studio)?|iPhone|Android|English|Facebook|Instagram|Share|Add to Home Screen|K\+Q|\bQR\b|\b[AKQJ]\b|\bD\b|\bAa\b/g;
    const look = () => {
      const walker = d.createTreeWalker(d.body, 4);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement.closest('script, style, svg, .today, .today-goals')) continue;
        if (/[A-Za-z]{2,}/.test(node.textContent.replace(allowed, ''))) english.add(node.textContent.trim());
      }
    };
    look();
    let done = false;
    for (let i = 0; i < 6000 && !done; i++) {
      const b = [...d.querySelectorAll('.hand-card.is-legal, .bid-pass, .bid-no, .bid-btn, .suit-btn, [data-reveal]')].filter(visible);
      if (b.length) b[i % b.length].click();
      if (i % 5 === 0) look();
      done = !!d.querySelector('.dialog [data-next]');
      await tick();
    }
    assert.ok(done, 'the round ended');
    look();
    d.querySelector('.bar-menu').click();
    look();
    assert.deepEqual([...english], []);
    assert.deepEqual(v.errors, []);
    assert.equal(v.events.find((e) => e.name === 'game_start').game, game);
    v.close();
  });
}

test('after playing in a language, the homepage and My games lead back to that page', async () => {
  let v = await visit('/fa/hokm/?fast');
  for (let i = 0; i < 2000 && !v.w.localStorage.getItem('dat:player:v1'); i++) {
    const b = [...v.d.querySelectorAll('.hand-card.is-legal, .suit-btn')].find(visible);
    b?.click();
    await tick();
  }
  const kept = Object.fromEntries(Object.keys(v.w.localStorage).map((k) => [k, v.w.localStorage.getItem(k)]));
  v.close();
  v = await visit('/', kept);
  assert.equal(v.d.querySelector('.pl-seat').getAttribute('href'), '/fa/hokm/');
  v.close();
  // A stored language is only ever one of ours.
  v = await visit('/', { ...kept, 'dat:player:v1': JSON.stringify({ ...JSON.parse(kept['dat:player:v1']), lang: '//evil.example' }) });
  assert.equal(v.d.querySelector('.pl-seat').getAttribute('href'), '/play/hokm/');
  v.close();
});

test('every rules hand meets both rules, whichever cards are played', async () => {
  const { paths, rate } = await import(path.join(root, 'tools/find_try_hands.mjs'));
  const T = await import(path.join(root, 'play/try-hands.js'));
  assert.deepEqual([...T.TABLES].sort(), [...GUIDES].sort());
  for (const game of GUIDES) {
    const g = await T.load(game);
    const { start, luck } = T.open(g, T.SEEDS[game]);
    assert.equal(g.hand(start).length, T.CARDS, game);
    assert.equal(rate(paths(g, start, luck), game === 'callbreak'), 6, game);
  }
});

for (const game of GUIDES) {
  test(`${game} guide: three tricks play to the end, wrong cards are explained, and the full game follows`, async () => {
    const v = await visit(`/how-to-play/${game}/`);
    const { d, events } = v;
    const box = d.querySelector('[data-try]');
    for (let i = 0; i < 200 && !box.classList.contains('is-on'); i++) await tick();
    const coach = () => box.querySelector('.try-coach').textContent;
    assert.ok(coach());
    const wrong = box.querySelector('.try-card.is-out');
    const before = coach();
    wrong.click();
    assert.notEqual(coach(), before);
    assert.equal(events.filter((e) => e.name === 'guide_try').length, 0, 'a card that is not allowed is not played');
    for (let i = 0; i < 2000 && !box.querySelector('.play-big'); i++) {
      const b = box.querySelector('.try-card.is-legal, .try-next');
      b?.click();
      if (box.querySelector('.try-next')) assert.match(coach(), /^(You win|\w+ wins) with the (\d+|[AKQJ])[♠♥♣♦]\. /);
      await tick();
    }
    assert.match(coach(), /^You won [0-3] of 3 tricks\./);
    assert.ok(!/undefined|null|NaN/.test(box.textContent));
    assert.deepEqual(events.filter((e) => e.name === 'guide_try').map((e) => e.action), ['start', 'complete']);
    box.querySelector('.play-big').click();
    assert.equal(events.at(-1).name, 'play_click');
    assert.equal(events.at(-1).placement, 'guide_try');
    assert.equal(events.at(-1).game, game);
    box.querySelector('.try-again').click();
    assert.equal(box.querySelectorAll('.try-card').length, 6);
    assert.deepEqual(v.errors, []);
    v.close();
  });
}
