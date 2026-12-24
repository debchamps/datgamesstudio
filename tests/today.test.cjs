// Today's deal (play/deal.js), the three goals, stamped days and the passport.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const text = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const ORIGIN = 'https://www.datgamesstudio.com';
const DEALS = ['callbreak', 'hokm', 'twenty-nine', 'estimation'];
const DAY = 86400000;
const TODAY = (() => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY); })();
const iso = (day) => new Date(day * DAY).toISOString().slice(0, 10);

const PAGES = { '/': 'index.html', '/daily/': 'daily/index.html', '/you/': 'you/index.html', '/play/': 'play/index.html' };
async function visit(url, storage = {}, { share = null, copied = [] } = {}) {
  const { pathname } = new URL(url, ORIGIN);
  const game = pathname.match(/^\/play\/([^/]+)\/$/)?.[1];
  const dom = new JSDOM(text(PAGES[pathname] || `${pathname.slice(1)}index.html`), { url: ORIGIN + url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const d = w.document;
  const events = [];
  w.gtag = (_, name, params) => events.push({ name, ...params });
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  if (share) w.navigator.share = async (x) => { share.push(x); };
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { copied.push(t); } } });
  for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  d.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });
  Object.defineProperty(d, 'readyState', { configurable: true, get: () => 'interactive' });
  for (const s of ['analytics', 'stores', 'player', 'today', ...(game ? [] : ['game-catalog'])]) w.eval(text(`assets/${s}.js`));
  const context = dom.getInternalVMContext();
  const cache = new Map();
  const load = (file) => {
    if (!cache.has(file)) cache.set(file, new vm.SourceTextModule(fs.readFileSync(file, 'utf8'), { context, identifier: file }));
    return cache.get(file);
  };
  const link = (s, parent) => load(path.resolve(path.dirname(parent.identifier), s));
  let rules;
  if (game) {
    const entry = load(path.join(root, 'play', game, 'app.js'));
    await entry.link(link);
    const schedule = w.setTimeout.bind(w);
    w.setTimeout = (fn, ms) => ms >= 5000 ? 0 : schedule(fn, 0);
    await entry.evaluate();
    w.eval(text('play/table.js'));
    if (DEALS.includes(game)) rules = { deal: load(path.join(root, 'play/deal.js')).namespace, game: load(path.join(root, 'play', game, 'deal.js')).namespace };
  }
  d.dispatchEvent(new w.Event('DOMContentLoaded'));
  const kept = () => Object.fromEntries(Object.keys(w.localStorage).map((k) => [k, w.localStorage.getItem(k)]));
  return { dom, w, d, events, kept, rules, P: w.DATPlayer };
}
const tick = () => new Promise((r) => setTimeout(r, 2));
const visible = (el) => el && !el.disabled && !el.closest('[hidden]');
const buttons = (d) => [...d.querySelectorAll('.hand-card.is-legal, .bid-pass, .bid-no, .bid-btn, .suit-btn')].filter(visible);
const handOf = (d) => [...d.querySelectorAll('[data-hand] .pcard')].map((c) => c.getAttribute('aria-label')).join();
async function playOut(v, stop = () => false) {
  for (let i = 0; i < 20000; i++) {
    if (v.d.querySelector('.deal-result') || stop()) return;
    const b = buttons(v.d)[0];
    if (b) b.click();
    await tick();
  }
  assert.fail('the deal never ended');
}
const names = (events, name) => events.filter((e) => e.name === name);
const profile = (p) => ({ 'dat:player:v1': JSON.stringify(p) });

for (const game of DEALS) {
  test(`${game}: every date has one fair deal, and the house score can be repeated`, async () => {
    const { dom, rules } = await visit(`/play/${game}/?fast`);
    const { deal, game: R } = rules;
    const hands = new Set();
    for (let day = 20800; day < 21000; day++) {
      const a = deal.dealFor(R, game, day);
      assert.ok(R.valid(a.house), `${day}: ${a.house}`);
      hands.add(JSON.stringify(a.start.hands.SOUTH));
      if (day % 20) continue;
      const b = deal.dealFor(R, game, day);
      assert.deepEqual(JSON.stringify(a.start), JSON.stringify(b.start));
      assert.equal(a.house, b.house);
      // Playing exactly like the house gives exactly the house's score.
      let s = b.start;
      while (!R.over(s)) s = R.step(s, b.luck(s));
      assert.equal(R.score(s), a.house);
      assert.ok(R.fair(s), `${day} is a good deal`);
    }
    assert.ok(hands.size > 195, 'days differ');
    for (const bad of [NaN, 1e9, -1e9]) assert.equal(R.valid(bad), false);
    assert.doesNotMatch(R.show(deal.dealFor(R, game, 20800).house), /undefined|NaN/);
    dom.window.close();
  });

  test(`${game}: today's deal is the same for everyone, survives a reload and counts once`, async () => {
    const seat = `dat:save:${game}`;
    const match = JSON.stringify({ version: 1, at: Date.now(), label: 'x', meter: { cards: 1, rounds: [] }, data: {} });
    let v = await visit(`/play/${game}/?deal=today&fast`, { [seat]: match });
    const other = await visit(`/play/${game}/?deal=${iso(TODAY)}&fast`);
    if (game !== 'hokm') assert.ok(handOf(v.d).length > 20);
    assert.equal(handOf(v.d), handOf(other.d));
    other.dom.window.close();
    assert.match(v.d.querySelector('.deal-strip.is-on').textContent, /Today's deal: beat /);
    assert.equal(v.d.querySelector('[data-hint]'), null, 'no hints: they would play the house\'s cards');
    assert.equal(v.d.querySelector('.seat-note'), null);
    assert.equal(names(v.events, 'game_start').at(-1).action, 'deal');

    await playOut(v, () => v.kept()[`${seat}:deal`] && buttons(v.d).some((b) => b.matches('.hand-card')));
    const before = handOf(v.d);
    let kept = v.kept();
    v.dom.window.close();
    v = await visit(`/play/${game}/?deal=today&fast`, kept);
    assert.equal(handOf(v.d), before, 'carries on with the same cards');
    await playOut(v);

    const done = v.P.deal(game);
    const { house } = v.rules.deal.dealFor(v.rules.game, game, TODAY);
    assert.equal(done.beat, done.me >= house);
    assert.equal(names(v.events, 'deal_finish').length, 1);
    assert.equal(names(v.events, 'round_finish').length + names(v.events, 'match_finish').length, 0, 'not counted as a match');
    kept = v.kept();
    assert.equal(kept[`${seat}:deal`], undefined);
    assert.equal(kept[seat], match, 'the match in progress is untouched');
    assert.equal(v.P.profile().games[game].rounds, 1);
    assert.equal(v.P.profile().today.done.includes('deal'), done.beat);
    assert.equal(v.P.profile().games[game].beats, done.beat ? 1 : 0);
    v.dom.window.close();

    v = await visit(`/play/${game}/?deal=today&fast`, kept);
    assert.ok(v.d.querySelector('.deal-result'), 'coming back shows the result, not the cards again');
    assert.equal(names(v.events, 'game_start').length, 0);
    assert.equal(v.P.profile().games[game].rounds, 1);
    v.dom.window.close();
    delete kept[seat];
    v = await visit(`/play/${game}/?fast`, kept);
    assert.equal(v.d.querySelector('.deal-strip'), null, 'a finished deal is not offered again');
    v.dom.window.close();
  });
}

test('a normal visit offers today\'s deal without changing the match', async () => {
  const v = await visit('/play/callbreak/?fast');
  const strip = v.d.querySelector('a.deal-strip');
  assert.match(strip.textContent, /Today's deal.*The house got \d\.\d/);
  assert.equal(strip.getAttribute('href'), '?deal=today');
  assert.ok(v.d.querySelector('[data-hint]'));
  assert.equal(names(v.events, 'game_start').at(-1).action, 'auto_start');
  assert.ok([...v.d.querySelectorAll('.table-menu a')].some((a) => a.textContent.includes("Today's deal")));
  strip.click();
  assert.equal(names(v.events, 'play_click').at(-1).placement, 'deal_strip');
  v.dom.window.close();
  const plain = await visit('/play/hearts/');
  assert.equal(plain.d.querySelector('.deal-strip'), null, 'only games with a deal offer one');
  plain.dom.window.close();
});

test('a friend\'s link opens their cards and score, and the result can be sent back', async () => {
  const share = [];
  let v = await visit(`/play/callbreak/?deal=${iso(TODAY - 3)}&beat=4.1&utm_source=share&fast`, {}, { share });
  assert.match(v.d.querySelector('.deal-strip').textContent, /your friend got 4\.1, the house/);
  await playOut(v);
  const card = v.d.querySelector('.deal-result');
  assert.match(card.querySelector('.deal-vs').textContent, /You.*Friend4\.1.*House/);
  assert.equal(names(v.events, 'deal_finish')[0].action, 'friend');
  assert.deepEqual([...v.P.profile().today.done], [], 'an old deal is not today\'s goal');
  assert.equal(card.querySelector('.res-other').getAttribute('href'), '?deal=today');
  card.querySelector('.res-foot button').click();
  await tick();
  const url = new URL(share[0].url);
  assert.equal(url.searchParams.get('deal'), iso(TODAY - 3));
  assert.equal(Number(url.searchParams.get('beat')), v.P.deal('callbreak', TODAY - 3).me);
  assert.match(share[0].text, /^I scored .* Same cards for you/);
  assert.equal(names(v.events, 'deal_share')[0].action, 'native');
  v.dom.window.close();
  const copied = [];
  v = await visit('/play/hokm/?deal=today&fast', {}, { copied });
  await playOut(v);
  v.d.querySelector('.deal-result .res-foot button').click();
  await tick();
  assert.match(copied[0], /today's Hokm hand.*\nhttps:\/\/www\.datgamesstudio\.com\/play\/hokm\/\?deal=/s);
  v.dom.window.close();
});

test('bad links fall back to today and never put their text on the page', async () => {
  for (const q of ['deal=2026-13-45', `deal=${iso(TODAY + 2)}`, 'deal=<b>x</b>', 'deal=', 'deal=today&beat=<img src=x>', 'deal=today&beat=999', 'deal=today&beat=Infinity', 'deal=today&beat=0.123']) {
    const v = await visit(`/play/callbreak/?${encodeURI(q)}&fast`);
    assert.match(v.d.querySelector('.deal-strip').textContent, /^Today's deal: beat \d/, q);
    v.dom.window.close();
  }
  const v = await visit(`/play/callbreak/?deal=${iso(TODAY + 1)}&fast`);
  assert.match(v.d.querySelector('.deal-strip').textContent, /^Deal of /, 'a friend further east is a day ahead');
  v.dom.window.close();
});

test('three goals stamp the day once, wherever the last one is done', async () => {
  let v = await visit('/play/hearts/');
  v.w.DATAnalytics.startMatch(); v.w.DATAnalytics.cardPlayed();
  v.w.DATAnalytics.roundFinish({ round_number: 1, result: 'clean' });
  v.w.DATAnalytics.roundFinish({ round_number: 2, result: 'clean' });
  assert.deepEqual(names(v.events, 'goal_done').map((e) => e.action), ['round']);
  assert.match(v.w.DATToday.news().textContent, /Goal done, 1 of 3 today/);
  assert.equal(v.w.DATToday.news(), null, 'told once');
  let kept = v.kept();
  v.dom.window.close();
  const p = JSON.parse(kept['dat:player:v1']);
  p.today.done.push('deal');
  v = await visit('/daily/spades/', profile(p));
  v.w.datTrack('puzzle_solve', { first_solve: 0 });
  assert.equal(v.P.profile().stamps.length, 0, 'an old puzzle again does not count');
  v.w.datTrack('puzzle_solve', { first_solve: 1 });
  v.w.datTrack('puzzle_solve', { first_solve: 1 });
  assert.deepEqual([...v.P.profile().stamps], [TODAY]);
  assert.equal(names(v.events, 'day_stamped').length, 1);
  assert.match(v.w.DATToday.news().textContent, /Today is stamped/);
  kept = v.kept();
  v.dom.window.close();
  v = await visit('/daily/', kept);
  assert.equal(v.d.querySelectorAll('.today-card.is-done').length, 3);
  assert.ok(v.d.querySelector('.today-week .is-now.is-on'));
  v.dom.window.close();
  v = await visit('/daily/', profile({ ...p, today: { day: TODAY - 1, done: ['deal', 'trick', 'round'] } }));
  assert.equal(v.d.querySelectorAll('.today-card.is-done').length, 0, 'goals start again each day');
  v.dom.window.close();
});

test('one missed day in seven is forgiven, two in a row are not', async () => {
  const v = await visit('/you/');
  const run = (...ago) => v.P.streak({ stamps: ago.map((n) => TODAY - n) });
  assert.equal(run(), 0);
  assert.equal(run(0), 1);
  assert.equal(run(1, 2), 2, 'today is not missed yet');
  assert.equal(run(0, 1, 3, 4), 4);
  assert.equal(run(0, 1, 4, 5), 2);
  assert.equal(run(0, 2, 4), 2, 'a second miss in the same week');
  assert.equal(run(0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 12), 11);
  assert.equal(run(2, 3), 2, 'yesterday was the free one');
  assert.equal(run(3, 4), 0);
  v.dom.window.close();
});

test('the passport is stamped by a match win or by beating the house', async () => {
  let v = await visit('/play/spades/');
  v.w.DATAnalytics.startMatch(); v.w.DATAnalytics.cardPlayed();
  v.w.DATAnalytics.finishMatch({ result: 'won' });
  assert.equal(names(v.events, 'passport_stamp').length, 1);
  assert.match(v.w.DATToday.news().textContent, /New stamp in your passport/);
  v.w.DATAnalytics.startMatch('play_again'); v.w.DATAnalytics.cardPlayed();
  v.w.DATAnalytics.finishMatch({ result: 'won' });
  assert.equal(names(v.events, 'passport_stamp').length, 1, 'each table once');
  const p = JSON.parse(v.kept()['dat:player:v1']);
  v.dom.window.close();
  p.games.hokm = { rounds: 1, matches: 0, wins: 0, beats: 1, at: 5 };
  p.games.whist = { rounds: 9, matches: 2, wins: 0, at: 5 };
  v = await visit('/you/', { ...profile(p), 'snake-uncoil-web-v1': JSON.stringify({ stars: { 1: 3 }, current: 2 }) });
  assert.equal(v.d.querySelectorAll('.passport li').length, 13);
  assert.deepEqual([...v.d.querySelectorAll('.passport .is-on a')].map((a) => a.getAttribute('href')).sort(), ['/play/hokm/', '/play/snake-uncoil/', '/play/spades/']);
  assert.equal(v.d.querySelector('[data-passport-count]').textContent, '3 of 13');
  v.dom.window.close();
});

test('goals suggest a deal still open, and say so when the house won', async () => {
  const lost = { day: TODAY, me: 1, beat: false, line: '' };
  let v = await visit('/', profile({ deals: { callbreak: [lost] }, games: { hokm: { rounds: 1, at: 9 } } }));
  const card = v.d.querySelector('.today-card');
  assert.equal(card.getAttribute('href'), '/play/hokm/?deal=today');
  assert.match(card.textContent, /The house won at Callbreak\. Hokm is another chance/);
  v.dom.window.close();
  v = await visit('/', profile({ deals: { callbreak: [lost], hokm: [lost], 'twenty-nine': [lost] } }));
  assert.match(v.d.querySelector('.today-card').textContent, /won at Callbreak, Hokm and 29\. Estimation is/);
  v.dom.window.close();
  v = await visit('/', profile({ deals: Object.fromEntries(DEALS.map((g) => [g, [lost]])) }));
  assert.match(v.d.querySelector('.today-card').textContent, /New cards tomorrow/);
  v.dom.window.close();
  v = await visit('/');
  assert.equal(v.d.querySelector('.today-week'), null, 'a new visitor sees goals, not an empty week');
  v.w.DATRecommendationContext = { recommendation_region: 'egypt' };
  v.d.dispatchEvent(new v.w.CustomEvent('dat:recommendations-ready'));
  assert.equal(v.d.querySelector('.today-card').getAttribute('href'), '/play/estimation/?deal=today');
  v.dom.window.close();
});

test('damaged stored goals, stamps and deals never break a page', async () => {
  for (const p of [{ deals: 5, today: 'x', stamps: {} }, { deals: { callbreak: [null, { day: 'x' }, { day: TODAY }] }, today: { day: TODAY, done: ['nope', 7] }, stamps: ['a', -1, null] }]) {
    const v = await visit('/you/', profile(p));
    assert.equal(v.d.querySelectorAll('.today-card').length, 3);
    assert.equal(v.P.streak(), 0);
    assert.equal(v.P.deal('callbreak'), null);
    v.dom.window.close();
  }
});
