// Remembers the visitor in this browser: matches in progress, results per game and
// an optional name. No account and no server: what is stored here stays here.
// Loaded on every page after analytics.js and stores.js (all deferred, in order).
//
// - Game pages keep a match with DATPlayer.table(), see play/callbreak/app.js.
// - Results need no code per game: every game already reports round_finish and
//   match_finish through window.datTrack, and this file listens there.
// - Three goals a day, the stamp for finishing them and the passport are counted here
//   and drawn by assets/today.js. Today's deal reports through finishDeal(), see play/deal.js.
// - The homepage and play hub show "Continue" in [data-player-home].
// - /you/ (assets/you.js) shows and edits everything stored here.
(() => {
  const PROFILE_KEY = "dat:player:v1";
  const SAVE_PREFIX = "dat:save:";
  const SNAKE_KEY = "snake-uncoil-web-v1"; // written by play/snake-uncoil/platform-site.js
  const DAILY_KEY = "dt:v1"; // written by daily/daily.js
  const SAVE_DAYS = 60; // older matches are forgotten
  const DAY = 86400000;
  const DEALS = { callbreak: "Callbreak", hokm: "Hokm", "twenty-nine": "29", estimation: "Estimation" }; // games with a deal of the day
  const LANGS = { fa: "hokm", ar: "estimation", bn: "twenty-nine", hi: "callbreak", ne: "callbreak" }; // /fa/hokm/ and so on
  const GOALS = ["deal", "trick", "round"];
  const AVATARS = ["🦊", "🐯", "🦉", "🐘", "🦚", "🐬", "🐢", "🦁"];

  // ---------- Storage: optional everywhere, it can be blocked or full ----------
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; } };
  const remove = (key) => { try { localStorage.removeItem(key); } catch (_) {} };
  const isObject = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  const t = window.DATText;
  const count = (x) => (Number.isInteger(x) && x > 0 ? x : 0);
  const today = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY); };

  // ---------- Profile and results ----------
  function profile() {
    const p = read(PROFILE_KEY);
    const out = { name: "", avatar: 0, lang: "", days: 0, lastDay: 0, games: {}, deals: {}, today: { day: today(), done: [] }, stamps: [] };
    if (!isObject(p)) return out;
    if (typeof p.name === "string") out.name = p.name.slice(0, 20);
    if (AVATARS[p.avatar]) out.avatar = p.avatar;
    if (p.lang === "en" || Object.hasOwn(LANGS, p.lang || "")) out.lang = p.lang;
    out.days = count(p.days);
    out.lastDay = count(p.lastDay);
    if (isObject(p.games)) {
      for (const [slug, g] of Object.entries(p.games)) {
        if (isObject(g)) out.games[slug] = { rounds: count(g.rounds), matches: count(g.matches), wins: count(g.wins), beats: count(g.beats), at: count(g.at) };
      }
    }
    for (const game of Object.keys(DEALS)) {
      const list = isObject(p.deals) && Array.isArray(p.deals[game]) ? p.deals[game] : [];
      out.deals[game] = list.filter((d) => isObject(d) && count(d.day) && Number.isFinite(d.me)).slice(-10)
        .map((d) => ({ day: d.day, me: d.me, beat: d.beat === true, line: String(d.line || "").slice(0, 40) }));
    }
    if (isObject(p.today) && p.today.day === out.today.day && Array.isArray(p.today.done)) out.today.done = GOALS.filter((g) => p.today.done.includes(g));
    if (Array.isArray(p.stamps)) out.stamps = [...new Set(p.stamps.filter(count))].sort((a, b) => a - b).slice(-400);
    return out;
  }
  function change(edit) {
    const p = profile();
    edit(p);
    return write(PROFILE_KEY, p);
  }
  const slug = window.DAT_GAME || "";
  const gameOf = (p) => (p.games[slug] ||= { rounds: 0, matches: 0, wins: 0, beats: 0, at: 0 });
  function seen(p) {
    gameOf(p).at = Date.now();
    // The language of the last table played, among the games that have a choice.
    if (window.DAT_LANG) p.lang = window.DAT_LANG.code;
    else if (Object.values(LANGS).includes(slug)) p.lang = "en";
    if (p.lastDay !== today()) { p.days += 1; p.lastDay = today(); }
  }

  /** Where a game is played: in the language last used, else the browser's own, else English. */
  function playUrl(game) {
    const lang = window.DAT_LANG?.code || profile().lang || String(navigator.language || "").slice(0, 2).toLowerCase();
    return LANGS[lang] === game ? `/${lang}/${game}/` : `/play/${game}/`;
  }

  // ---------- Goals, stamps, passport ----------
  const won = (g) => !!(g?.wins || g?.beats);
  const news = []; // what this page visit has just earned; the result card takes it
  function reach(goal) {
    let stamped = false;
    let fresh = false;
    change((p) => {
      if (p.today.done.includes(goal)) return;
      fresh = true;
      p.today.done.push(goal);
      if (p.today.done.length < GOALS.length || p.stamps.includes(p.today.day)) return;
      stamped = true;
      p.stamps.push(p.today.day);
    });
    if (!fresh) return;
    news.push({ kind: "goal", goal });
    track?.("goal_done", { action: goal });
    if (!stamped) return;
    news.push({ kind: "day" });
    track?.("day_stamped", { streak: streak() });
  }
  function firstWin(before) {
    if (before) return;
    news.push({ kind: "table", game: slug });
    track?.("passport_stamp");
  }
  /** Stamped days in a row. One missed day in any seven is forgiven; today is not missed until it ends. */
  function streak(p = profile(), now = today()) {
    const days = new Set(p.stamps);
    let n = 0;
    let missed = Infinity;
    for (let d = days.has(now) ? now : now - 1; ; d--) {
      if (days.has(d)) n += 1;
      else if (missed - d < 7 || !days.has(d - 1)) return n;
      else missed = d;
    }
  }
  /** Every table in the catalog, and whether its passport stamp is earned: one match won, or the house beaten once. */
  function passport() {
    const p = profile();
    return Object.entries(window.DATGameCatalog?.games || {}).map(([game, g]) => ({ game, name: g.name, icon: g.icon, play: playUrl(game), won: game === "snake-uncoil" ? !!snake()?.cleared : won(p.games[game]) }));
  }
  const deal = (game, day = today()) => profile().deals[game]?.find((d) => d.day === day) || null;
  /** Today's deal is over. Only the first result for a day's cards counts. */
  function finishDeal(day, { me, beat, line }) {
    remove(`${SAVE_PREFIX}${slug}:deal`);
    if (deal(slug, day)) return;
    let had = true;
    change((p) => {
      seen(p);
      const g = gameOf(p);
      had = won(g);
      g.rounds += 1;
      if (beat) g.beats += 1;
      p.deals[slug].push({ day, me, beat, line });
    });
    if (beat) firstWin(had);
    if (beat && day === today()) reach("deal");
  }

  function record(name, params) {
    if (name === "puzzle_solve" && params?.first_solve) reach("trick");
    if (!slug) return;
    if (name === "game_start" && ["new_match", "play_again"].includes(params?.action)) remove(SAVE_PREFIX + slug);
    if (!["game_engaged", "round_finish", "match_finish"].includes(name)) return;
    let had = true;
    change((p) => {
      seen(p);
      if (slug === "snake-uncoil") return; // the puzzle keeps its own levels and stars
      const g = gameOf(p);
      had = won(g);
      if (name === "round_finish") g.rounds += 1;
      if (name === "match_finish") { g.matches += 1; if (params?.result === "won") g.wins += 1; }
    });
    if (name === "match_finish" && params?.result === "won") firstWin(had);
    if (name === "round_finish" || (name === "match_finish" && slug === "snake-uncoil")) reach("round");
    // A finished round stays in the save until the next one is dealt. Remember that it
    // was counted, so reloading on the result screen does not count it twice.
    if (name === "round_finish") {
      const save = read(SAVE_PREFIX + slug);
      const meter = window.DATAnalytics?.snapshot?.();
      if (isObject(save) && meter) write(SAVE_PREFIX + slug, { ...save, meter });
    }
    if (name === "match_finish") remove(SAVE_PREFIX + slug);
  }
  const track = window.datTrack;
  window.datTrack = (name, params) => {
    track?.(name, params);
    try { record(name, params); } catch (_) { /* remembering must never interrupt a game */ }
  };

  // ---------- Matches in progress ----------
  function savedMatch(game) { // or "callbreak:deal" for a deal of the day
    const s = read(SAVE_PREFIX + game);
    if (!isObject(s) || !isObject(s.data) || !Number.isFinite(s.at)) return null;
    return Date.now() - s.at > SAVE_DAYS * DAY ? null : s;
  }

  /**
   * Keeps one table's match across visits.
   *   version  raise it whenever the stored state changes shape; older saves are dropped
   *   read()   the plain-JSON state to keep        write(data)  put that state back
   *   render() draw the table                      label()      e.g. "Deal 3 of 5 · You 4.1"
   *   slot     "deal" keeps today's deal apart from the match in progress
   * Call save() whenever nothing is mid-animation; call resume() once at start-up.
   */
  function table({ version, read: get, write: put, render, label, slot }) {
    const seat = slot ? `${slug}:${slot}` : slug;
    const key = SAVE_PREFIX + seat;
    return {
      save() {
        const meter = window.DATAnalytics?.snapshot?.();
        // A table nobody has played a card at is not worth coming back to.
        if (!slug || !meter || meter.finished || !meter.cards) return;
        try { write(key, { version, at: Date.now(), label: label(), meter, data: get() }); } catch (_) {}
      },
      resume() {
        const s = slug && savedMatch(seat);
        if (!s || s.version !== version) return false;
        try {
          put(s.data);
          render();
          label();
        } catch (_) { // damaged or out of date: start fresh rather than show a broken table
          remove(key);
          return false;
        }
        window.DATAnalytics?.resumeMatch?.(s.meter);
        if (!slot) welcomeBack(label());
        return true;
      },
    };
  }

  // ---------- Pages ----------
  const css = `
.seat-note { position: fixed; top: 10px; left: 50%; z-index: 2147482000; transform: translateX(-50%); display: flex; align-items: center; gap: 12px;
  width: max-content; max-width: calc(100% - 20px); padding: 8px 8px 8px 16px; color: #fff; background: #0c3a30; border: 1px solid rgba(242,193,78,.55);
  border-radius: 14px; box-shadow: 0 16px 40px rgba(0,0,0,.4); font: 500 14px/1.3 Inter, ui-sans-serif, system-ui, sans-serif; }
.seat-note b, .seat-note span { display: block; }
.seat-note b { font-family: "Plus Jakarta Sans", Inter, sans-serif; font-weight: 800; }
.seat-note span { color: rgba(255,255,255,.78); font-size: 13px; }
.seat-note button { flex: none; min-height: 40px; padding: 0 12px; color: #fff; background: rgba(255,255,255,.12); border: 0; border-radius: 10px; font: inherit; font-weight: 700; cursor: pointer; }
.seat-note button:hover, .seat-note button:focus-visible { background: rgba(255,255,255,.22); }
.pl-home { margin: 22px 0 4px; text-align: left; }
.pl-home[hidden] { display: none; }
.pl-hello { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 0 10px; color: #fff; font: 800 17px/1.3 "Plus Jakarta Sans", Inter, sans-serif; }
.pl-hello a { padding: 10px 0; color: #f2c14e; font-size: 14px; font-weight: 700; text-decoration: none; white-space: nowrap; }
.pl-hello a:hover, .pl-hello a:focus-visible { text-decoration: underline; }
.pl-row { display: grid; grid-template-columns: minmax(0, 1.5fr) repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.pl-row.is-1 { grid-template-columns: minmax(0, 1fr); }
.pl-seat { display: flex; align-items: center; gap: 12px; min-height: 68px; padding: 11px 14px; color: #fff; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.16); border-radius: 16px; text-decoration: none; }
.pl-seat:hover, .pl-seat:focus-visible { background: rgba(255,255,255,.18); }
.pl-seat img { flex: none; width: 44px; height: 44px; border-radius: 11px; }
.pl-seat span { min-width: 0; flex: 1; }
.pl-seat strong, .pl-seat small { display: block; }
.pl-seat strong { font: 800 15px/1.25 "Plus Jakarta Sans", Inter, sans-serif; }
.pl-seat small { margin-top: 2px; color: rgba(255,255,255,.78); font-size: 13px; line-height: 1.3; }
.pl-seat em { flex: none; padding: 11px 16px; color: #15120e; background: #f2c14e; border-radius: 11px; font: 800 14px/1 "Plus Jakarta Sans", Inter, sans-serif; }
.pl-seat.is-main { border-color: rgba(242,193,78,.6); }
@media (max-width: 760px) {
  .pl-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pl-row .is-main { grid-column: 1 / -1; }
  .pl-row .pl-seat:not(.is-main) img { width: 34px; height: 34px; border-radius: 9px; }
  .pl-row .pl-seat:not(.is-main):last-child:nth-child(2) { grid-column: 1 / -1; }
}`;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  // Text only: names and labels come from storage, so they never go through innerHTML.
  function make(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) node.setAttribute(k, v);
    node.append(...children.filter((c) => c !== null && c !== undefined));
    return node;
  }

  function welcomeBack(label) {
    document.querySelector(".seat-note")?.remove();
    const fresh = make("button", { type: "button" }, t("Start new"));
    const close = make("button", { type: "button", "aria-label": t("Close") }, "×");
    const note = make("div", { class: "seat-note", role: "status" }, make("div", {}, make("b", {}, t("Your seat is still warm")), make("span", {}, label)), fresh, close);
    fresh.addEventListener("click", () => { note.remove(); document.querySelector("[data-new]")?.click(); });
    close.addEventListener("click", () => note.remove());
    document.body.appendChild(note);
    setTimeout(() => note.remove(), 9000);
  }

  function snake() {
    const s = read(SNAKE_KEY);
    if (!isObject(s) || !isObject(s.stars)) return null;
    const stars = Object.values(s.stars).map(count);
    return stars.length ? { level: count(s.current) || 1, cleared: stars.length, stars: stars.reduce((a, b) => a + b, 0) } : null;
  }

  function dailyTrick() {
    const s = read(DAILY_KEY);
    if (!isObject(s)) return { solved: 0, streak: 0 };
    const st = isObject(s.streak) ? s.streak : {};
    return { solved: isObject(s.solved) ? Object.keys(s.solved).length : 0, streak: st.last === today() || st.last === today() - 1 ? count(st.current) : 0 };
  }

  const matches = (n) => `${n} match${n === 1 ? "" : "es"}`;
  function resultLine(game, g) {
    if (game === "snake-uncoil") { const s = snake(); return s ? `${s.cleared} level${s.cleared === 1 ? "" : "s"} cleared · ${s.stars} ★` : "Just started"; }
    if (g?.matches) return g.wins ? `Won ${g.wins} of ${matches(g.matches)}` : `${matches(g.matches)} played`;
    if (g?.beats) return `Beat the house ${g.beats === 1 ? "once" : `${g.beats} times`}`;
    return g?.rounds ? `${g.rounds} round${g.rounds === 1 ? "" : "s"} played` : "Just started";
  }

  /** Games this visitor knows, matches in progress first, then most recent. */
  function seats() {
    const catalog = window.DATGameCatalog?.games || {};
    const p = profile();
    return Object.keys(catalog).map((game) => {
      const save = savedMatch(game);
      const s = game === "snake-uncoil" ? snake() : null;
      const g = p.games[game];
      if (!save && !s && !g) return null;
      return { game, name: catalog[game].name, icon: catalog[game].icon, play: playUrl(game), waiting: !!save,
        at: Math.max(save?.at || 0, g?.at || 0), line: save ? String(save.label || "Match in progress").slice(0, 60) : s ? `Level ${s.level} is next` : resultLine(game, g) };
    }).filter(Boolean).sort((a, b) => b.waiting - a.waiting || b.at - a.at);
  }

  function seatLink(s, main) {
    return make("a", { class: `pl-seat${main ? " is-main" : ""}`, href: s.play, "data-placement": "continue", "aria-label": `${s.waiting ? "Continue" : "Play"} ${s.name}, ${s.line}` },
      make("img", { src: s.icon, alt: "", width: 44, height: 44 }),
      make("span", {}, make("strong", {}, s.name), make("small", {}, make("bdi", {}, s.line))), // a score saved in Arabic keeps its own order
      main ? make("em", {}, s.waiting ? "Continue" : "Play") : null);
  }

  function render() {
    const home = document.querySelector("[data-player-home]");
    const all = home ? seats() : [];
    if (!all.length) return;
    // The catalog says how you did at each table, and the filters still work on it.
    for (const s of all) {
      const line = document.querySelector(`[data-game="${s.game}"] [data-record]`);
      if (line) { line.replaceChildren(make("bdi", {}, s.line)); line.hidden = false; }
    }
    const list = all.slice(0, 3);
    const { name } = profile();
    const row = make("div", { class: `pl-row is-${list.length}` }, ...list.map((s, i) => seatLink(s, i === 0)));
    home.replaceChildren(
      make("p", { class: "pl-hello" }, make("span", {}, `${list[0].waiting ? "Your seat is still warm" : "Welcome back"}${name ? `, ${name}` : ""}`), make("a", { href: "/you/", "data-placement": "continue" }, "My games →")),
      row);
    home.hidden = false;
    document.documentElement.classList.add("is-returning");
  }

  function forget() {
    try {
      for (const key of Object.keys(localStorage)) {
        if ([PROFILE_KEY, SNAKE_KEY, DAILY_KEY].includes(key) || key.startsWith(SAVE_PREFIX)) localStorage.removeItem(key);
      }
    } catch (_) {}
  }

  window.DATPlayer = { AVATARS, DEALS, GOALS, today, profile, change, table, savedMatch, seats, seatLink, resultLine, snake, dailyTrick, forget, make, playUrl,
    streak, passport, deal, finishDeal, takeNews: () => news.splice(0) };
  // Not before DOMContentLoaded: game-catalog.js is also deferred and comes after this file.
  if (document.readyState === "complete") render();
  else document.addEventListener("DOMContentLoaded", render);
  // Coming "back" from a game can show this page from memory, with an old list.
  window.addEventListener("pageshow", (event) => { if (event.persisted) render(); });
})();
