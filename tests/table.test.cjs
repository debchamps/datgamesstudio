// The shared table (play/table.js), the app offers in the result card (assets/stores.js)
// and the QR codes, checked on the real game pages.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const scripts = ['assets/analytics.js', 'assets/stores.js', 'assets/player.js', 'play/table.js'].map(read);
const CARD_GAMES = ['callbreak', 'twenty-nine', 'hearts', 'spades', 'bray', 'tarneeb', 'hokm', 'whist', 'baloot', 'belote', 'estimation', 'gin-rummy'];
const UA = {
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1',
  desktop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36',
};
const tick = () => new Promise((r) => setTimeout(r, 5));

async function open(game, platform = 'android', { query = '', saved = {} } = {}) {
  const dom = new JSDOM(read(`play/${game}/index.html`), {
    url: `https://www.datgamesstudio.com/play/${game}/${query}`, runScripts: 'outside-only', pretendToBeVisual: true,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'userAgent', { get: () => UA[platform] });
      w.matchMedia = (q) => ({ matches: platform !== 'desktop' && q.includes('max-width: 760px'), addEventListener() {} });
      w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      w.HTMLDialogElement.prototype.close = function () { this.open = false; };
      for (const [k, v] of Object.entries(saved)) w.localStorage.setItem(k, v);
    },
  });
  const w = dom.window;
  const events = [];
  w.gtag = (_, name, params) => events.push({ name, ...params });
  scripts.forEach((s) => w.eval(s));
  w.document.addEventListener('click', (e) => e.preventDefault());
  await tick();
  const d = w.document;
  const result = async (button, html = '') => {
    d.querySelector('[data-overlay]').innerHTML = `<div class="dialog"><h2 class="good">Done</h2>${html}<button class="dlg-btn" ${button}>Go on</button></div>`;
    await tick();
    return d.querySelector('.result .app-offer');
  };
  const round = (n) => { w.DATAnalytics.roundFinish({ round_number: n, result: 'won' }); return result('data-next'); };
  const match = (r) => { w.DATAnalytics.finishMatch({ result: r }); return result('data-again'); };
  w.DATAnalytics.startMatch();
  return { dom, w, d, events, result, round, match };
}
const prompts = (events, action) => events.filter((e) => e.name === 'install_prompt' && e.action === action);

test('every card game page has the table files, a reason for the app, a QR code and a home-screen icon', () => {
  for (const game of [...CARD_GAMES, 'snake-uncoil']) {
    const html = read(`play/${game}/index.html`);
    assert.match(html, /<aside class="side-promo"[^>]* data-reason="[^"]{10,}"/, game);
    assert.ok(html.includes(`src="/play/qr/${game}.svg"`), game);
    assert.match(read(`play/qr/${game}.svg`), /^<svg [^>]*viewBox/, game);
    const icon = html.match(/rel="apple-touch-icon" href="\/([^"]+)"/);
    assert.ok(icon && fs.existsSync(path.join(root, icon[1])), game);
    if (game === 'snake-uncoil') continue;
    assert.ok(html.indexOf('/play/table.js') > html.indexOf('/assets/player.js'), game);
    assert.ok(html.indexOf('/play/table.css') > html.indexOf('/play/premium.css'), game);
    assert.ok(!html.includes('premium.js'), game);
  }
});

test('the menu holds the game controls, rules and settings in every card game', async () => {
  for (const game of CARD_GAMES) {
    const { dom, w, d } = await open(game);
    const menu = d.querySelector('.table-menu');
    assert.ok(menu.hidden, game);
    d.querySelector('.bar-menu').click();
    assert.ok(!menu.hidden, game);
    assert.ok(menu.querySelector('[data-new]'), game);
    assert.equal(menu.querySelectorAll('.felt-swatch').length, 6, game);
    [...menu.querySelectorAll('button')].find((b) => /How to play/.test(b.textContent)).click();
    assert.ok(menu.hidden, `${game}: the menu closes behind the rules`);
    assert.ok(d.querySelector('.rules-box').open, game);
    assert.equal(d.querySelectorAll('.rules-box li').length, d.querySelector('.play-info article ul').children.length, game);
    d.querySelector('.bar-menu').click();
    d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.ok(menu.hidden, `${game}: Escape closes the menu`);
    dom.window.close();
  }
});

test('Fast play shortens pauses and is remembered', async () => {
  const a = await open('spades');
  assert.equal(a.w.DATTable.wait(1000), 1000);
  a.d.querySelector('.table-menu [role="switch"]').click();
  assert.equal(a.w.DATTable.wait(1000), 450);
  assert.equal(a.w.localStorage.getItem('dat:fast'), '1');
  a.dom.window.close();
  const b = await open('hearts', 'android', { saved: { 'dat:fast': '1' } });
  assert.equal(b.w.DATTable.wait(1000), 450);
  assert.equal(b.d.querySelector('.table-menu [role="switch"]').getAttribute('aria-checked'), 'true');
  b.dom.window.close();
});

test('phones split a big hand into two rows, computers keep one', async () => {
  const fill = async (d, n) => { d.querySelector('.hand').innerHTML = '<button class="hand-card"></button>'.repeat(n); await tick(); return d.querySelectorAll('.hand .row-2').length; };
  const phone = await open('callbreak');
  assert.equal(await fill(phone.d, 13), 6);
  assert.equal(await fill(phone.d, 9), 4);
  assert.equal(await fill(phone.d, 8), 0);
  phone.dom.window.close();
  const desk = await open('callbreak', 'desktop');
  assert.equal(await fill(desk.d, 13), 0);
  desk.dom.window.close();
});

test('the app offer waits for the second result, then shows once per visit', async () => {
  const { dom, d, events, round } = await open('hearts');
  assert.equal(await round(1), null, 'nothing after one round');
  const offer = await round(2);
  const go = offer.querySelector('.offer-go');
  const url = new URL(go.href);
  assert.equal(url.searchParams.get('id'), 'com.datgames.hearts');
  assert.equal(url.searchParams.get('utm_content'), 'offer_second_result');
  assert.match(offer.textContent, /Get the free Hearts app/);
  assert.equal(prompts(events, 'shown').length, 1);
  go.click();
  const click = events.findLast((e) => e.name === 'store_click');
  assert.equal(click.placement, 'offer_second_result');
  assert.equal(click.game, 'hearts');
  assert.equal(await round(3), null, 'once per visit');
  dom.window.close();
});

test('a returning player sees the offer at the first result', async () => {
  const { dom, round } = await open('hearts', 'android', { saved: { 'dat:player:v1': JSON.stringify({ v: 1, days: 3, lastDay: '2026-01-01', games: {} }) } });
  const offer = await round(1);
  assert.equal(new URL(offer.querySelector('.offer-go').href).searchParams.get('utm_content'), 'offer_return');
  dom.window.close();
});

test('closing the offer keeps it out of round results for a week, not out of match results', async () => {
  const { dom, w, events, round, match, d } = await open('spades', 'ios');
  await round(1);
  const offer = await round(2);
  assert.equal(new URL(offer.querySelector('.offer-go').href).searchParams.get('ct'), 'web_offer_second_result');
  offer.querySelector('.offer-close').click();
  assert.equal(d.querySelector('.app-offer'), null);
  assert.equal(prompts(events, 'dismiss').length, 1);
  const until = Number(w.localStorage.getItem('dat:install-prompt:snooze-until'));
  assert.ok(Math.abs(until - w.Date.now() - 7 * 24 * 60 * 60 * 1000) < 5000);
  w.sessionStorage.clear();
  assert.equal(await round(3), null);
  const end = await match('won');
  const url = new URL(end.querySelector('.offer-go').href);
  assert.equal(url.pathname, '/app/id6443504649');
  assert.equal(url.searchParams.get('ct'), 'web_offer_match_win');
  assert.match(end.textContent, /Blind Nil/, 'gives this game\'s own reason');
  dom.window.close();
});

test('iPhone games without an iPhone app suggest the Home Screen, never a dead store button', async () => {
  for (const game of ['twenty-nine', 'hokm', 'estimation', 'gin-rummy']) {
    const { dom, match } = await open(game, 'ios');
    const offer = await match('lost');
    assert.equal(offer.querySelector('a'), null, game);
    assert.match(offer.textContent, /Add to Home Screen/, game);
    dom.window.close();
  }
});

test('computers get a QR code at match over', async () => {
  const { dom, match } = await open('gin-rummy', 'desktop');
  const offer = await match('won');
  assert.equal(offer.querySelector('img').getAttribute('src'), '/play/qr/gin-rummy.svg');
  assert.ok(offer.querySelector('a[href*="id=com.datgames.ginrummy"]'));
  dom.window.close();
});

test('a phone that scanned the QR code is shown its store once', async () => {
  const { dom, d } = await open('callbreak', 'android', { query: '?utm_source=qr' });
  const go = d.querySelector('.install-sheet .install-go');
  assert.equal(new URL(go.href).searchParams.get('utm_content'), 'offer_qr');
  d.querySelector('.install-sheet .install-close').click();
  assert.equal(d.querySelector('.install-sheet'), null);
  dom.window.close();
  const plain = await open('callbreak');
  assert.equal(plain.d.querySelector('.install-sheet'), null);
  plain.dom.window.close();
});

test('the result card gets faces, and at match over a way to other games', async () => {
  const { dom, d, result } = await open('callbreak');
  await result('data-next', '<table class="score-table"><tbody><tr><th>Emma</th></tr><tr><th>You</th></tr><tr><th>Total</th></tr></tbody></table>');
  assert.equal(d.querySelectorAll('.result .who-face').length, 2);
  assert.equal(d.querySelector('.res-other'), null);
  await result('data-again');
  assert.equal(d.querySelector('.res-other').getAttribute('href'), '?deal=today', 'today\'s deal while it is open');
  dom.window.close();
  const plain = await open('hearts');
  await plain.result('data-again');
  assert.equal(plain.d.querySelector('.res-other').getAttribute('href'), '/play/');
  plain.dom.window.close();
});

test('the trick cards fit their space, keep every rank in view and show who leads', async () => {
  const { arrange, leader } = await import('../play/trick.js');
  for (let width = 160; width <= 1000; width += 40) {
    for (let height = 90; height <= 500; height += 10) {
      const { w, x, y } = arrange(width, height, 84);
      const h = w * 77 / 54;
      assert.ok(w > 20 && w <= 84, `${width}x${height}: card ${w}`);
      assert.ok(2 * y + h <= height, `${width}x${height}: too tall`);
      assert.ok(2 * x + w <= width, `${width}x${height}: too wide`);
      assert.ok(x > w * 0.6 && y > h * 0.2, `${width}x${height}: cards on top of each other`);
    }
  }
  const play = (seat, suit, rank) => ({ seat, card: { suit, rank } });
  const trick = [play('WEST', 'H', '10'), play('NORTH', 'H', 'K'), play('EAST', 'S', '2'), play('SOUTH', 'C', 'A')];
  assert.equal(leader([]), null);
  assert.equal(leader(trick), 'NORTH');
  assert.equal(leader(trick, 'S'), 'EAST');
});

test('the celebrations know who took each trick, and never hold up a game that does not animate', async () => {
  const { trickWinners } = await import('../play/moments.js');
  const play = (player, suit, rank) => ({ player, card: { suit, rank } });
  const tricks = [
    { winner: 'EAST', plays: [play('WEST', 'H', '10'), play('NORTH', 'H', 'K'), play('EAST', 'S', '2'), play('SOUTH', 'C', 'A')] },
  ];
  assert.deepEqual(trickWinners(tricks, 'S').map((x) => [x.seat, x.card.suit + x.card.rank]), [['EAST', 'S2']]);
  for (const game of ['callbreak', 'twenty-nine', 'hearts', 'spades', 'tarneeb', 'hokm', 'whist', 'baloot-core', 'estimation', 'gin-rummy']) {
    const app = read(`play/${game}/app.js`);
    assert.match(app, /await moments\.play\("win"/, `${game}: a won match has its celebration`);
    assert.match(app, /moments\.clear\(\)/, `${game}: a new game stops the old celebration`);
  }
});

test('every celebration a game asks for exists', async () => {
  globalThis.Path2D ??= class {}; // browsers only
  const { SCENES } = await import('../play/scenes.js');
  for (const game of ['callbreak', 'twenty-nine', 'hearts', 'spades', 'tarneeb', 'hokm', 'whist', 'baloot-core', 'estimation', 'gin-rummy']) {
    for (const [, name] of read(`play/${game}/app.js`).matchAll(/moments\.play\("(\w+)"/g)) assert.ok(SCENES[name]?.ms > 0, `${game}: ${name}`);
  }
});

test('every trick game draws its trick with play/trick.js', () => {
  for (const game of ['callbreak', 'twenty-nine', 'hearts', 'spades', 'tarneeb', 'hokm', 'whist', 'baloot-core', 'estimation']) {
    const app = read(`play/${game}/app.js`);
    assert.match(app, /createTrick\(el\.trick, cardEl\)/, game);
    assert.match(app, /await trick\.collect\((shownTrick\.)?winner\)/, game);
  }
});
