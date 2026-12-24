// Today's deal: everyone gets the same cards on the same date, and tries to match or beat
// what the computer ("the house") scored from the same seat. One deal, first result counts.
//
// A game takes part with a pure play/<game>/deal.js (start, step, over, score, fair, valid,
// show, line, goal, brag; look and choices for the homepage) and by asking openDeal() whether this visit is a deal:
//   /play/<game>/                 a normal match, with a strip that offers today's deal
//   /play/<game>/?deal=today      today's deal
//   /play/<game>/?deal=today&call=4   the same, with the first call already made
//   /play/<game>/?deal=2026-12-24&beat=3.1   a friend's deal, and the score to beat
// There is no server: the date alone decides the cards, so nothing here is secret.

import { t, dayAndMonth } from "./text.js";

const DAY = 86400000;
const TRIES = 200;

/** A small seeded random source, the same in every browser (FNV-1a, then mulberry32). */
export function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let x = Math.imul(h ^ (h >>> 15), 1 | h);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The cards for one date, and what the house made of them. Deals the house does badly
 * with are skipped, so a good score is always there to be found.
 * luck(state) depends only on the cards left, so the computer players act the same way
 * for everyone who reaches the same position, also after a reload.
 */
export function dealFor(rules, game, day) {
  for (let k = 0; ; k++) {
    const key = `${game}:${day}:${k}`;
    const luck = (s) => seeded(`${key}:${Object.values(s.hands).flat().length}`);
    const start = rules.start(seeded(key));
    let s = start;
    while (!rules.over(s)) s = rules.step(s, luck(s));
    if (rules.fair(s) || k >= TRIES) return { start, luck, house: rules.score(s), houseLine: rules.line(s) };
  }
}

export const isoOf = (day) => new Date(day * DAY).toISOString().slice(0, 10);
/** "today", or a date up to tomorrow (a friend further east is a day ahead). Anything else is today. */
export function dayFrom(text, today) {
  if (/^\d{4}-\d\d-\d\d$/.test(text)) {
    const day = Date.parse(`${text}T00:00:00Z`) / DAY;
    if (day > 0 && day <= today + 1 && isoOf(day) === text) return day;
  }
  return today;
}

export function openDeal(rules) {
  const P = window.DATPlayer;
  const game = window.DAT_GAME;
  const bar = document.querySelector(".game-bar");
  if (!P?.DEALS?.[game] || !bar) return null;
  const { make } = P;
  const params = new URLSearchParams(location.search);
  const today = P.today();
  const strip = (cls, ...children) => bar.after(make(...cls, ...children));

  if (!params.has("deal")) {
    if (P.deal(game)) return null;
    const { house } = dealFor(rules, game, today);
    const started = P.savedMatch(`${game}:deal`);
    strip(["a", { class: "deal-strip", href: "?deal=today", "data-placement": "deal_strip" }],
      make("span", {}, make("b", {}, t("Today's deal")), make("small", {}, t("The house got {n}. Can you beat it?", { n: rules.show(house) }))), make("em", {}, t(started ? "Carry on" : "Play it")));
    return null;
  }

  const day = dayFrom(params.get("deal"), today);
  const { start, luck, house, houseLine } = dealFor(rules, game, day);
  const asked = params.get("beat");
  const friend = asked && Number.isFinite(Number(asked)) && rules.valid(Number(asked)) ? Number(asked) : null;
    const date = dayAndMonth(new Date(day * DAY));
  const title = day === today ? t("Today's deal") : t("Deal of {date}", { date });
  const full = location.pathname; // stay in this page's language

  // One deal has no match score, length or hints; the game keeps its (now detached) elements.
  document.body.dataset.deal = "";
  bar.querySelectorAll(".bar-left, .deal-pill, .es-score, .bar-daily, [data-sheet], [data-mode], [data-hint]").forEach((el) => el.remove());
  const newBtn = bar.querySelector("[data-new]");
  newBtn.textContent = t("Full match");
  newBtn.addEventListener("click", (event) => { event.stopImmediatePropagation(); location.assign(full); }, true);
  strip(["div", { class: "deal-strip is-on" }],
    make("span", {}, make("b", {}, friend === null ? t("{title}: beat {n}", { title, n: rules.show(house) }) : t("{title}: your friend got {friend}, the house {house}", { title, friend: rules.show(friend), house: rules.show(house) })), make("small", {}, rules.goal)));

  function side(who, n, line, best) {
    return make("div", { class: best ? "is-best" : "" }, make("small", {}, who), make("b", {}, rules.show(n)), line ? make("span", {}, line) : null);
  }

  async function share(button) {
    const best = P.deal(game, day) || result;
    const text = `${rules.brag(best.me)} ${t("The house got {n}. Same cards for you: can you beat me?", { n: rules.show(house) })}`;
    const link = (source) => `${location.origin}${full}?deal=${isoOf(day)}&beat=${best.me}&utm_source=${source}&utm_medium=share&utm_campaign=todays_deal`;
    const report = (action) => window.datTrack?.("deal_share", { action });
    if (navigator.share) {
      try { await navigator.share({ text, url: link("share") }); report("native"); } catch (_) { /* closed */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${link("share")}`);
      button.textContent = t("Copied. Paste it to a friend");
      report("copy");
    } catch (_) { button.textContent = t("Couldn't copy the link"); }
  }

  let chosen = params.get("call"); // made on the homepage, see assets/home-hand.js
  let result = null;
  function showResult({ me, line }) {
    result = { me, line };
    const rival = friend ?? house;
    const head = t(friend === null
      ? me > rival ? "You beat the house!" : me === rival ? "Level with the house" : "The house wins this one"
      : me > rival ? "You beat your friend!" : me === rival ? "Level with your friend" : "Your friend stays ahead");
    const top = Math.max(me, house, friend ?? -Infinity);
    const dare = make("button", { type: "button", class: "dlg-btn" }, t("Challenge a friend"));
    dare.addEventListener("click", () => share(dare));
    const later = day !== today && !P.deal(game);
    const card = make("div", { class: `dialog result deal-result ${me >= rival ? "is-good" : "is-bad"}`, role: "dialog", "aria-modal": "true", "aria-labelledby": "dlg-title" },
      make("p", { class: "dlg-eyebrow" }, day === today ? t("Today's deal, {date}", { date }) : title),
      make("h2", { id: "dlg-title", class: me >= rival ? "good" : "bad" }, head),
      make("div", { class: "deal-vs" }, side(t("You"), me, line, me === top), friend === null ? null : side(t("Friend"), friend, "", friend === top), side(t("House"), house, houseLine, house === top)),
      window.DATToday?.news(),
      window.DATToday && P.profile().today.done.length < 3 ? window.DATToday.list() : null,
      make("div", { class: "res-foot" }, dare, make("a", { class: "res-other", href: later ? "?deal=today" : full, "data-placement": "result_card" }, t(later ? "Today's deal" : "Full match"))),
      window.DATOffer?.card("deal"));
    const overlay = document.querySelector("[data-overlay]");
    overlay.replaceChildren(card);
    overlay.hidden = false;
    dare.focus({ preventScroll: true });
  }

  return {
    luck,
    /** The call that came with the link, once, if it is one of these. */
    asked(choices) {
      const call = choices.includes(chosen) ? chosen : null;
      chosen = null;
      return call;
    },
    keep: { version: day, slot: "deal", label: () => title }, // spread into DATPlayer.table()
    /** The first result for these cards, from an earlier visit. Shows it and returns true. */
    already() {
      const done = P.deal(game, day);
      if (done) {
        document.querySelector("[data-status]").textContent = t("You have played this deal. New cards tomorrow.");
        showResult(done);
      }
      return !!done;
    },
    begin() {
      window.DATAnalytics?.startMatch("deal");
      return start;
    },
    finish(state) {
      const me = rules.score(state);
      const line = rules.line(state);
      window.datTrack?.("deal_finish", { result: me > house ? "beat" : me === house ? "level" : "lost", action: friend === null ? "own" : "friend" });
      P.finishDeal(day, { me, beat: me >= house, line });
      showResult({ me, line });
    },
  };
}
