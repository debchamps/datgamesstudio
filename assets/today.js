// Draws what assets/player.js counts: three goals a day, the stamped days and the passport.
// Loaded after player.js. Pages place it with an empty element:
//   <div data-today="cards">  three cards with the streak (homepage, /daily/, /play/, /you/)
//   <div data-today="list">   three short rows (side panel of a game)
//   <div data-passport>       one stamp per table (/you/)
// Result cards ask for DATToday.list() and DATToday.news().
(() => {
  const P = window.DATPlayer;
  if (!P) return;
  const { make } = P;
  const t = window.DATText;
  const here = window.DAT_GAME || "";
  const DAY = 86400000;
  const PUZZLES = ["spades", "hearts", "callbreak", "twenty-nine", "bridge", "tarneeb", "bray"];
  const LOCAL = { india: "callbreak", bangladesh: "twenty-nine", iran: "hokm", "middle-east": "hokm", egypt: "estimation" };

  const css = `
.today { color: #fff; text-align: start; }
.today-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px 24px; margin-bottom: 16px; }
.today-head h2 { margin: 0; color: #fff; font: 800 clamp(22px, 3.4vw, 30px)/1.15 "Plus Jakarta Sans", Inter, sans-serif; }
.today-head p { margin: 6px 0 0; color: rgba(255,255,255,.8); font-size: 15px; line-height: 1.45; }
.today-week { display: flex; gap: 6px; margin: 0; padding: 0; list-style: none; }
.today-week li { width: 34px; color: rgba(255,255,255,.75); font-size: 12px; text-align: center; }
.today-week i { display: grid; place-items: center; width: 34px; height: 34px; margin-bottom: 4px; border: 2px solid rgba(255,255,255,.3); border-radius: 50%; font: 800 15px/1 Inter, sans-serif; }
.today-week .is-now i { border-color: #f2c14e; border-style: dashed; }
.today-week .is-on i { color: #15120e; background: #f2c14e; border-color: #f2c14e; border-style: solid; }
.today-cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.today-card { display: flex; flex-direction: column; gap: 6px; padding: 18px; color: #15120e; background: #fffaf0; border-radius: 16px; text-decoration: none; transition: transform 140ms ease; }
.today-card:hover { transform: translateY(-2px); }
.today-card strong { font: 800 18px/1.25 "Plus Jakarta Sans", Inter, sans-serif; }
.today-card small { color: #57503f; font-size: 14.5px; line-height: 1.45; }
.today-card em { margin-top: auto; padding-top: 8px; color: #0d5a3c; font: 800 15px/1.3 "Plus Jakarta Sans", Inter, sans-serif; }
.today-card.is-done { background: #d9efe2; }
.today-list { display: grid; gap: 4px; margin: 0 0 16px; padding: 0; list-style: none; text-align: start; }
.today-list li { display: flex; align-items: center; gap: 10px; min-height: 40px; color: #15120e; font: 600 15px/1.3 Inter, sans-serif; }
.today-list i { flex: none; display: grid; place-items: center; width: 24px; height: 24px; border: 2px solid #8f8468; border-radius: 50%; font: 800 13px/1 Inter, sans-serif; }
.today-list .is-done i { color: #fff; background: #0f7a5b; border-color: #0f7a5b; }
.today-list a { display: flex; align-items: center; flex: 1; justify-content: space-between; gap: 10px; min-height: 40px; color: inherit; text-decoration: none; }
.today-list a b { color: #0d5a3c; font-weight: 800; white-space: nowrap; }
[dir="rtl"] .go-on { display: inline-block; transform: scaleX(-1); }
.today-list a:hover b { text-decoration: underline; }
.today-title { margin: 0 0 4px; color: #15120e; font: 800 16px/1.3 "Plus Jakarta Sans", Inter, sans-serif; text-align: start; }
.today-news { display: grid; gap: 6px; margin: 0 0 14px; padding: 12px 14px; color: #15120e; background: #f6e3ac; border-radius: 14px; font: 600 15px/1.4 Inter, sans-serif; text-align: start; }
.today-news p { margin: 0; color: inherit; font: inherit; }
.today-news a { color: #0d5a3c; font-weight: 800; }
.hub-today { margin-top: 28px; }
.today-band { padding: 40px 20px; background: #0c3a30; }
.today-band .today { max-width: 1160px; margin: 0 auto; }
.passport { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 16px 8px; margin: 0; padding: 0; list-style: none; }
.passport a { display: block; color: #fff; font-size: 13.5px; line-height: 1.3; text-align: center; text-decoration: none; }
.passport .pp-ring { position: relative; display: grid; place-items: center; width: 72px; height: 72px; margin: 0 auto 7px; border: 2px dashed rgba(255,255,255,.45); border-radius: 50%; }
.passport img { width: 46px; height: 46px; border-radius: 12px; filter: grayscale(1); opacity: .5; }
.passport .is-on .pp-ring { border: 3px solid #f2c14e; background: rgba(242,193,78,.16); transform: rotate(-6deg); }
.passport .is-on img { filter: none; opacity: 1; }
.today a:focus-visible, .today-list a:focus-visible, .today-news a:focus-visible, .passport a:focus-visible { outline: 3px solid #f2c14e; outline-offset: 2px; }
.today-list a:focus-visible, .today-news a:focus-visible { outline-color: #0f7a5b; }
@media (max-width: 760px) {
  .today-cards { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .today-card { gap: 3px; padding: 14px 16px; }
  .today-card em { padding-top: 4px; }
  .today-card.is-done small, .hub-today .today-card small { display: none; }
  .today-band { padding: 26px 16px; }
}
@media (prefers-reduced-motion: reduce) { .today-card { transition: none; } }`;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  // ---------- What to suggest ----------
  /** The deal to try next: this table, then tables you know, then your region's game. */
  function nextDeal() {
    const region = LOCAL[window.DATRecommendationContext?.recommendation_region];
    const order = [here, ...P.seats().map((s) => s.game), ...recent(), region, ...Object.keys(P.DEALS)];
    return order.find((g) => P.DEALS[g] && !P.deal(g)) || null;
  }
  // Without the catalog (game pages) seats() is empty; results still know the games.
  const recent = () => Object.entries(P.profile().games).sort((a, b) => b[1].at - a[1].at).map(([g]) => g);

  function goals() {
    const { done } = P.profile().today;
    const game = nextDeal();
    const lost = Object.keys(P.DEALS).filter((g) => P.deal(g) && !P.deal(g).beat).map((g) => P.DEALS[g]);
    const started = game && P.savedMatch(`${game}:deal`);
    const table = here && here !== "snake-uncoil" ? here : recent().find((g) => g !== "snake-uncoil");
    return [
      { id: "deal", title: t("Beat the house"), go: game ? `${started ? "Finish" : "Play"} today's ${P.DEALS[game]} deal` : "See all tables", short: !game ? t("All games") : game === here && window.DAT_LANG ? window.DAT_LANG.game : P.DEALS[game],
        href: game ? `${P.playUrl(game)}?deal=today` : "/play/",
        text: !game ? "The house won every deal today. New cards tomorrow." : lost.length ? `The house won at ${lost.join(", ").replace(/, ([^,]*)$/, " and $1")}. ${P.DEALS[game]} is another chance.` : "One deal, the same cards for everyone. Match the computer's score or better." },
      { id: "trick", title: t("Solve one Daily Trick"), go: "Open the puzzle", short: t("Puzzle"), href: PUZZLES.includes(here) ? `/daily/${here}/` : "/daily/", text: "All cards face up, and only one card wins. Find it." },
      { id: "round", title: t("Play one more deal"), go: "Pick up the cards", short: t("Play"), href: table ? P.playUrl(table) : "/play/", text: "Finish a round at any table, or clear a Snake Uncoil level." },
    ].map((g) => ({ ...g, done: done.includes(g.id) }));
  }

  // ---------- Drawing ----------
  function week(p) {
    const now = P.today();
    const days = Array.from({ length: 7 }, (_, i) => now - 6 + i);
    const name = (d, weekday) => new Date(d * DAY).toLocaleDateString("en-GB", { weekday, timeZone: "UTC" });
    return make("ul", { class: "today-week", "aria-label": "Stamped days this week" }, ...days.map((d) => {
      const on = p.stamps.includes(d);
      return make("li", { class: `${on ? "is-on" : ""}${d === now ? " is-now" : ""}`, "aria-label": `${name(d, "long")}: ${on ? "stamped" : d === now ? "today" : "not stamped"}` }, make("i", { "aria-hidden": "true" }, on ? "✓" : ""), make("span", { "aria-hidden": "true" }, name(d, "short")));
    }));
  }

  function cards() {
    const p = P.profile();
    const list = goals();
    const left = list.filter((g) => !g.done).length;
    const n = P.streak(p);
    const run = n > 1 ? `${n} days stamped in a row. ` : "";
    return make("section", { class: "today", "aria-label": "Today's goals" },
      make("div", { class: "today-head" },
        make("div", {}, make("h2", {}, left ? "Three things for today" : "Today is stamped"),
          make("p", {}, left ? `${run}Finish all three to stamp the day. One missed day a week is forgiven.` : `${run}New cards and puzzles arrive tomorrow.`)),
        p.stamps.length || list.some((g) => g.done) ? week(p) : null),
      make("div", { class: "today-cards" }, ...list.map((g) => make("a", { class: `today-card${g.done ? " is-done" : ""}`, href: g.href, "data-placement": `goal_${g.id}` },
        make("strong", {}, g.title), make("small", {}, g.text), make("em", {}, g.done ? "✓ Done" : `${g.go} →`)))));
  }

  function list() {
    return make("ul", { class: "today-list" }, ...goals().map((g) => make("li", { class: g.done ? "is-done" : "" },
      make("i", { "aria-hidden": "true" }, g.done ? "✓" : ""),
      g.done ? make("span", {}, g.title, make("span", { class: "sr-only" }, ` (${t("done")})`)) : make("a", { href: g.href, "data-placement": `goal_${g.id}` }, g.title, make("b", {}, g.short, make("span", { class: "go-on", "aria-hidden": "true" }, " →"))))));
  }

  /** What was just earned, once, for the result card; null when there is nothing new. */
  function news() {
    const fresh = P.takeNews();
    if (!fresh.length) return null;
    const p = P.profile();
    const box = make("div", { class: "today-news", role: "status" });
    const table = fresh.find((n) => n.kind === "table");
    if (table) {
      const n = Object.values(p.games).filter((g) => g.wins || g.beats).length + (P.snake()?.cleared ? 1 : 0);
      box.append(make("p", {}, `${n > 1 ? t("New stamp in your passport, {n} tables so far.", { n }) : t("New stamp in your passport.")} `, make("a", { href: "/you/#passport", "data-placement": "result_news" }, t("See it"))));
    }
    if (fresh.some((n) => n.kind === "day")) {
      const n = P.streak(p);
      box.append(make("p", {}, n > 1 ? t("Today is stamped: {n} days in a row.", { n }) : t("Today is stamped. All three goals done.")));
    } else if (fresh.some((n) => n.kind === "goal")) {
      const next = goals().find((g) => !g.done);
      box.append(make("p", {}, `${t("Goal done, {n} of 3 today.", { n: p.today.done.length })} `, next ? make("a", { href: next.href, "data-placement": `goal_${next.id}` }, t("Next: {goal}", { goal: next.title.toLowerCase().replace("daily trick", "Daily Trick") })) : null));
    }
    return box;
  }

  function render() {
    for (const box of document.querySelectorAll("[data-today]")) {
      if (box.dataset.today === "list") box.replaceChildren(make("p", { class: "today-title" }, t("Three things for today")), list());
      else box.replaceChildren(cards());
    }
    for (const box of document.querySelectorAll("[data-passport]")) {
      const tables = P.passport();
      box.replaceChildren(make("ul", { class: "passport" }, ...tables.map((t) => make("li", { class: t.won ? "is-on" : "" },
        make("a", { href: t.play, "data-placement": "passport" }, make("span", { class: "pp-ring" }, make("img", { src: t.icon, alt: "", width: 46, height: 46, loading: "lazy" })), t.name, make("span", { class: "sr-only" }, t.won ? ": stamped" : ": not stamped yet"))))));
      const count = document.querySelector("[data-passport-count]");
      if (count) count.textContent = `${tables.filter((t) => t.won).length} of ${tables.length}`;
    }
  }

  window.DATToday = { list, news, render, nextDeal };
  // Not before DOMContentLoaded: game-catalog.js may come after this file.
  if (document.readyState === "complete") render();
  else document.addEventListener("DOMContentLoaded", render);
  document.addEventListener("dat:recommendations-ready", render);
  window.addEventListener("pageshow", (event) => { if (event.persisted) render(); });
})();
