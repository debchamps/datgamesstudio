const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const text = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const ORIGIN = 'https://www.datgamesstudio.com';
const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36';

// One visit: a page with the shared scripts, given the storage the last visit left behind.
function visit(file, url, storage = {}, scripts = []) {
  const dom = new JSDOM(text(file), { url: ORIGIN + url, runScripts: 'outside-only', userAgent: DESKTOP });
  const w = dom.window;
  const events = [];
  w.gtag = (_, name, params) => events.push({ name, ...params });
  for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  w.document.addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault(); });
  // Deferred scripts run while the document is "interactive", before DOMContentLoaded.
  Object.defineProperty(w.document, 'readyState', { configurable: true, get: () => 'interactive' });
  for (const s of ['analytics', 'stores', 'player', ...scripts]) w.eval(text('assets', `${s}.js`));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  const kept = () => Object.fromEntries(Object.keys(w.localStorage).map(k => [k, w.localStorage.getItem(k)]));
  return { dom, w, d: w.document, events, kept };
}
const ready = v => new Promise(r => setTimeout(r, 5)).then(() => v);
const stats = kept => JSON.parse(kept['dat:player:v1'] || '{}');
const count = (events, name) => events.filter(e => e.name === name).length;

async function open(game, storage) {
  const v = visit(`play/${game}/index.html`, `/play/${game}/?fast`, storage);
  const context = v.dom.getInternalVMContext();
  const cache = new Map();
  const load = file => {
    if (!cache.has(file)) cache.set(file, new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { context, identifier: file }));
    return cache.get(file);
  };
  const entry = load(path.join(root, 'play', game === 'bray' ? 'hearts' : game, 'app.js'));
  await entry.link((s, parent) => load(path.resolve(path.dirname(parent.identifier), s)));
  const schedule = v.w.setTimeout.bind(v.w);
  v.w.setTimeout = (fn, ms) => ms >= 5000 ? 0 : schedule(fn, 0); // keep notes on screen
  await entry.evaluate();
  return v;
}
const visible = el => el && !el.disabled && !el.closest('[hidden]');
const tick = () => new Promise(r => setTimeout(r, 2));

// One thing a player could do now; false when the computer players are busy.
function move(game, d) {
  if (game === 'gin-rummy') {
    const next = d.querySelector('[data-overlay] [data-next]');
    if (next) { next.click(); return true; }
    d.querySelector('[data-hint]').click();
    const act = [...d.querySelectorAll('.gr-act.is-hint, .gr-pile.is-hint')].find(visible);
    const card = d.querySelector('.hand-card.is-hint');
    if (act) act.click();
    else if (card) { card.click(); d.querySelector(`.hand-card[data-id="${card.dataset.id}"]`)?.click(); }
    return !!(act || card);
  }
  const pass = d.querySelector('[data-pass]');
  if (pass && !pass.hidden) { d.querySelector('[data-hint]').click(); d.querySelector('[data-pass-btn]').click(); return true; }
  const button = [...d.querySelectorAll('.hand-card.is-legal, .bid-pass, .bid-no, .bid-btn, .suit-btn, [data-reveal], [data-next]')].find(visible);
  if (button) button.click();
  return !!button;
}
const mine = d => visible(d.querySelector('[data-next]')) || !d.querySelector('[data-hint]').disabled;
const handOf = d => [...d.querySelectorAll('[data-hand] .hand-card')].map(b => `${b.querySelector('.pcard').getAttribute('aria-label')}:${b.classList.contains('is-legal')}`).sort();

const GAMES = ['callbreak', 'twenty-nine', 'hearts', 'spades', 'bray', 'tarneeb', 'hokm', 'whist', 'baloot', 'belote', 'estimation', 'gin-rummy'];
for (const game of GAMES) {
  test(`${game}: a match survives being reloaded again and again, and is counted once`, async () => {
    let v = await open(game);
    assert.equal(v.kept()[`dat:save:${game}`], undefined, 'an untouched table is not saved');
    const seen = { rounds: 0, finishes: 0, reloads: 0, onResult: 0 };
    let moves = 0;
    const every = game === 'twenty-nine' ? 1 : 3; // this simple player loses 29 in a handful of moves
    let dirty = false;
    try {
      for (let i = 0; i < 60000 && !seen.finishes; i++) {
        const { d } = v;
        const result = visible(d.querySelector('[data-overlay] [data-next]'));
        // Reload every few moves, and on every other result screen.
        if (dirty && mine(d) && v.kept()[`dat:save:${game}`] && (result ? seen.onResult++ % 2 === 0 : moves % every === 0)) {
          const before = { hand: handOf(d), kept: v.kept(), result };
          seen.rounds += count(v.events, 'round_finish');
          v.dom.window.close();
          v = await open(game, before.kept);
          for (let n = 0; n < 500 && !(result ? visible(v.d.querySelector('[data-overlay] [data-next]')) : mine(v.d)); n++) await tick();
          assert.equal(v.events.find(e => e.name === 'game_start').action, 'resume');
          assert.equal(count(v.events, 'round_finish'), 0, 'a result already counted is not counted again');
          assert.equal(!!visible(v.d.querySelector('[data-overlay] [data-next]')), !!result);
          if (!result) assert.deepEqual(handOf(v.d), before.hand);
          assert.match(v.d.querySelector('.seat-note').textContent, /Your seat is still warm.*\d/);
          seen.reloads++;
          dirty = false;
          continue;
        }
        if (move(game, d)) { moves++; dirty = true; }
        await tick();
        seen.finishes = count(v.events, 'match_finish');
      }
      seen.rounds += count(v.events, 'round_finish');
      assert.equal(seen.finishes, 1);
      assert.ok(seen.reloads >= 3, `only ${seen.reloads} reloads`);
      const kept = v.kept();
      const g = stats(kept).games[game];
      assert.equal(g.matches, 1);
      assert.equal(g.rounds, seen.rounds);
      assert.equal(v.events.find(e => e.name === 'match_finish').rounds_completed, seen.rounds);
      assert.equal(g.wins, v.events.find(e => e.name === 'match_finish').result === 'won' ? 1 : 0);
      assert.equal(kept[`dat:save:${game}`], undefined, 'a finished match is not offered again');
    } finally { v.dom.window.close(); }
  });
}

test('starting a new match forgets the old one; a damaged or outdated save starts fresh', async () => {
  let v = await open('callbreak');
  for (let i = 0; i < 400 && !v.kept()['dat:save:callbreak']; i++) { move('callbreak', v.d); await tick(); }
  const good = JSON.parse(v.kept()['dat:save:callbreak']);
  v.d.querySelector('[data-new]').click();
  assert.equal(v.kept()['dat:save:callbreak'], undefined);
  v.dom.window.close();
  for (const save of ['{', '"x"', JSON.stringify({ ...good, version: 0 }), JSON.stringify({ ...good, data: { state: {} } }),
    JSON.stringify({ ...good, at: Date.now() - 61 * 86400000 })]) {
    v = await open('callbreak', { 'dat:save:callbreak': save });
    assert.equal(v.events[0].action, 'auto_start', save.slice(0, 40));
    assert.equal(v.d.querySelector('.seat-note'), null);
    assert.equal(v.d.querySelectorAll('.hand-card').length, 13);
    v.dom.window.close();
  }
  v = await open('callbreak', { 'dat:save:callbreak': JSON.stringify(good) });
  v.d.querySelector('.seat-note button').click();
  assert.equal(v.events.at(-1).action, 'new_match');
  assert.equal(v.kept()['dat:save:callbreak'], undefined);
  v.dom.window.close();
});

const NOW = Date.now();
const returning = {
  'dat:player:v1': JSON.stringify({ name: '<b>Riya</b>', avatar: 2, days: 4, games: { hokm: { rounds: 9, matches: 3, wins: 2, at: NOW - 5000 }, hearts: { rounds: 2, matches: 0, wins: 0, at: NOW - 9000 } } }),
  'dat:save:callbreak': JSON.stringify({ version: 1, at: NOW - 60000, label: 'Deal 3 of 5 · You 4.1', meter: { cards: 3, rounds: [1, 2] }, data: { state: {} } }),
  'snake-uncoil-web-v1': JSON.stringify({ furthest: 12, current: 13, stars: { 1: 3, 2: 2 } }),
};

test('the homepage and play hub offer returning players their match first; new visitors see no change', async () => {
  for (const [file, url] of [['index.html', '/'], ['play/index.html', '/play/']]) {
    let v = await ready(visit(file, url, {}, ['game-catalog']));
    assert.ok(v.d.querySelector('[data-player-home]').hidden);
    assert.equal(v.d.querySelector('.site-nav a[href="/you/"]'), null);
    v.dom.window.close();
    v = await ready(visit(file, url, returning, ['game-catalog']));
    const home = v.d.querySelector('[data-player-home]');
    assert.ok(!home.hidden);
    assert.deepEqual([...home.querySelectorAll('.pl-seat')].map(a => a.getAttribute('href')), ['/play/callbreak/', '/play/hokm/', '/play/hearts/']);
    assert.match(home.querySelector('.is-main').textContent, /CallbreakDeal 3 of 5 · You 4\.1Continue/);
    assert.equal(home.querySelector('b'), null, 'a stored name is shown as text, never as HTML');
    assert.ok(home.textContent.includes('Welcome back, <b>Riya</b>'));
    assert.ok(v.d.querySelector('.site-nav a[href="/you/"]'));
    home.querySelector('.is-main strong').click();
    assert.equal(v.events.at(-1).name, 'play_click');
    assert.equal(v.events.at(-1).placement, 'continue');
    assert.equal(v.events.at(-1).game, 'callbreak');
    v.dom.window.close();
  }
});

test('My games shows results, keeps a name, and erases everything only after a second tap', async () => {
  let v = await ready(visit('you/index.html', '/you/', { ...returning, dat_felt: 'teal' }, ['game-catalog', 'you']));
  const { d, w } = v;
  const tiles = Object.fromEntries([...d.querySelectorAll('[data-you-tiles] div')].map(x => [x.querySelector('dt').textContent, x.querySelector('dd').textContent]));
  assert.deepEqual(tiles, { 'Matches won': '2', 'Matches finished': '3', 'Days played': '4', 'Daily Tricks solved': '0' });
  const lines = sel => [...d.querySelectorAll(`${sel} .pl-seat`)].map(a => a.textContent);
  assert.deepEqual(lines('[data-you-waiting]'), ['CallbreakDeal 3 of 5 · You 4.1Continue']);
  assert.deepEqual(lines('[data-you-played]'), ['HokmWon 2 of 3 matches', 'Hearts2 rounds played', 'Snake Uncoil2 levels cleared · 5 ★']);
  assert.equal(d.querySelectorAll('[data-you-new] .pl-seat').length, 9);
  const name = d.querySelector('[data-you-name]');
  name.value = '  Sam  ';
  name.dispatchEvent(new w.Event('change'));
  assert.equal(stats(v.kept()).name, 'Sam');
  assert.equal(stats(v.kept()).games.hokm.wins, 2);
  const forget = d.querySelector('[data-you-forget]');
  forget.click();
  assert.ok(v.kept()['dat:player:v1']);
  forget.click();
  assert.deepEqual(v.kept(), { dat_felt: 'teal' });
  assert.equal(d.querySelectorAll('[data-you-new] .pl-seat').length, 13);
  v.dom.window.close();
});

test('games work when storage is blocked', async () => {
  const v = visit('play/callbreak/index.html', '/play/callbreak/?fast');
  Object.defineProperty(v.w, 'localStorage', { get() { throw new Error('blocked'); } });
  v.w.DATAnalytics.startMatch();
  v.w.DATAnalytics.cardPlayed();
  const t = v.w.DATPlayer.table({ version: 1, read: () => ({}), write() {}, render() {}, label: () => '' });
  t.save();
  assert.equal(t.resume(), false);
  assert.equal(count(v.events, 'game_engaged'), 1);
  v.dom.window.close();
});

test('every page that loads stores.js also loads player.js right after it', () => {
  const missing = [];
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.html')) {
        const s = fs.readFileSync(p, 'utf8');
        if (s.includes('/assets/stores.js') && !/stores\.js[^"]*"><\/script>\s*<script defer src="\/assets\/player\.js/.test(s)) missing.push(path.relative(root, p));
      }
    }
  };
  walk(root);
  assert.deepEqual(missing.slice(0, 5), []);
});

test('the homepage counts match its game cards', () => {
  const { dom, d } = visit('index.html', '/');
  const cards = [...d.querySelectorAll('.game-card')];
  const ios = cards.filter(c => c.querySelector('a[href*="apps.apple.com"]')).length;
  const chip = f => Number(d.querySelector(`[data-filter="${f}"] span`).textContent);
  assert.equal(chip('all'), cards.length);
  for (const f of ['card', 'puzzle', 'ios']) assert.equal(chip(f), cards.filter(c => c.dataset.tags.split(' ').includes(f)).length, f);
  assert.equal(chip('ios'), ios);
  assert.deepEqual([...d.querySelectorAll('.hero-trust span')].slice(0, 2).map(x => x.textContent), [String(cards.length), String(ios)]);
  assert.ok(d.querySelector('.cta-note').textContent.startsWith(`${ios} of our ${cards.length} games`));
  const web = fs.readdirSync(path.join(root, 'play'), { withFileTypes: true }).filter(e => e.isDirectory() && fs.existsSync(path.join(root, 'play', e.name, 'index.html'))).length;
  assert.ok(d.querySelector('.hero-all-games').textContent.includes(`all ${web} browser games`));
  assert.equal(Object.keys((dom.window.eval(text('assets/game-catalog.js')), dom.window.DATGameCatalog.games)).length, web);
  dom.window.close();
});
