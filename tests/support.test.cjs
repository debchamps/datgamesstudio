// The tip link (assets/support.js): hidden until it has an address, then only in its own places.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const TIP = 'https://buymeacoffee.com/test';
const LINE = /const LINK = "[^"]*";/;
const tick = () => new Promise((r) => setTimeout(r, 5));

function open(page, { link = TIP, saved = {} } = {}) {
  const dom = new JSDOM(read(`${page}index.html`), {
    url: `https://www.datgamesstudio.com/${page}`, runScripts: 'outside-only', pretendToBeVisual: true,
    beforeParse(w) {
      w.matchMedia = () => ({ matches: false, addEventListener() {} });
      for (const [k, v] of Object.entries(saved)) w.localStorage.setItem(k, v);
    },
  });
  const w = dom.window;
  const lang = page.match(/^(fa|ar|bn|hi|ne)\//)?.[1];
  if (lang) w.eval(read(`assets/lang/${lang}.js`));
  const files = ['assets/analytics.js', 'assets/stores.js', 'assets/support.js', 'assets/player.js'];
  if (/^(play|fa|ar|bn|hi|ne)\/./.test(page)) files.push('play/table.js');
  const source = read('assets/support.js');
  assert.match(source, LINE);
  for (const f of files) w.eval(f === 'assets/support.js' ? source.replace(LINE, `const LINK = "${link}";`) : read(f));
  return { dom, w, d: w.document };
}

const PLACES = [['', 'support_home'], ['play/hokm/', 'support_game'], ['play/snake-uncoil/', 'support_game'], ['fa/hokm/', 'support_game'], ['how-to-play/bray/', 'support_guide'], ['support/', 'support_page']];

test('with no address, no page shows a tip link', () => {
  for (const [page] of PLACES) {
    const { dom, d } = open(page, { link: '' });
    assert.equal(d.querySelectorAll('.tip-btn, .tip-line, .site-footer a[href="/support/"]').length, 0, page);
    dom.window.close();
  }
});

test('with an address, each page has one button and a footer link', () => {
  for (const [page, place] of PLACES) {
    const { dom, d } = open(page);
    const buttons = d.querySelectorAll('.tip-btn');
    assert.equal(buttons.length, 1, page);
    assert.equal(buttons[0].href, TIP, page);
    assert.equal(buttons[0].target, '_blank', page);
    assert.ok(buttons[0].closest(`[data-placement="${place}"]`), page);
    assert.equal(d.querySelectorAll('.site-footer a[href="/support/"]').length, 1, page);
    dom.window.close();
  }
});

test('the result card asks after a second win, once a week, and never after a loss or a round', async () => {
  const { dom, w, d } = open('play/hokm/');
  let wins = 1;
  const profile = w.DATPlayer.profile;
  w.DATPlayer.profile = () => ({ ...profile(), games: { hokm: { wins, matches: 5 } } });
  const show = async (button, result) => {
    if (result) { w.DATAnalytics.startMatch(); w.DATAnalytics.finishMatch({ result }); }
    d.querySelector('[data-overlay]').innerHTML = `<div class="dialog"><h2>Done</h2><button class="dlg-btn" ${button}>Go on</button></div>`;
    await tick();
    assert.ok(d.querySelector('.dialog.result'));
    return d.querySelectorAll('.tip-line').length;
  };
  assert.equal(await show('data-again', 'won'), 0, 'first win');
  wins = 2;
  assert.equal(await show('data-again', 'lost'), 0, 'a loss');
  assert.equal(await show('data-again', 'won'), 1, 'second win');
  assert.equal(await show('data-again', 'won'), 0, 'same week');
  w.localStorage.setItem('dat:tip:next', '1');
  assert.equal(await show('data-again', 'lost'), 0, 'a loss, a week later');
  assert.equal(await show('data-again', 'won'), 1, 'a week later');
  w.localStorage.setItem('dat:tip:next', '1');
  assert.equal(await show('data-next'), 0, 'a round in the next match');
  dom.window.close();
});

test("the sticky coffee button sits in the header and on the phone table, and every page loads the same version", () => {
  const fs = require("node:fs"), path = require("node:path"), root = path.join(__dirname, "..");
  const js = fs.readFileSync(path.join(root, "assets/support.js"), "utf8");
  assert.match(js, /"data-placement": "support_sticky"/);
  assert.match(js, /querySelector\("\.site-nav"\)\?\.append\(pill\(\)\)/);
  assert.match(js, /querySelector\("\.play-page \.table"\)\?\.append\(pill\(\)\)/);
  const versions = new Set();
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    if (e.name.startsWith(".") || e.name === "node_modules") return;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".html")) for (const m of fs.readFileSync(p, "utf8").matchAll(/support\.js\?v=(\d+)/g)) versions.add(m[1]);
  });
  walk(root);
  assert.equal(versions.size, 1);
});
