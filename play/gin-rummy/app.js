// Browser Gin Rummy: you against Nadia, the computer. Rules and the computer player are in engine.js.
import * as E from "./engine.js";
import { createMoments } from "../moments.js";

const ME = 0;
const BOT = 1;
const NAMES = ["You", "Nadia"];
const GLYPH = { S: "♠", H: "♥", D: "♦", C: "♣" };
const SUIT_NAME = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
const FACE = new Set([11, 12, 13]);
const FAST = new URLSearchParams(location.search).has("fast"); // test mode: no pacing delays
const REDUCED = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const SPEED = FAST ? { think: 5, fly: 0, hold: 5 } : { think: 650, fly: REDUCED ? 0 : 340, hold: 500 };
const STORE = "https://play.google.com/store/apps/details?id=com.datgames.ginrummy&amp;utm_source=website&amp;utm_medium=web_game&amp;utm_campaign=play_gin_rummy";
const MODE_KEY = "dat_gin_mode";

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, window.DATTable?.wait(ms) ?? ms));
const cardText = (c) => `${E.rankName(c)}${GLYPH[c.s]}`;
const cardName = (c) => `${({ 1: "Ace", 11: "Jack", 12: "Queen", 13: "King" })[c.r] || c.r} of ${SUIT_NAME[c.s]}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

let mode = "CLASSIC";
try { const m = localStorage.getItem(MODE_KEY); if (m && E.MODES[m]) mode = m; } catch { /* private mode */ }

const el = {
  table: $("[data-table]"), opp: $("[data-opp]"), oppHand: $("[data-opp-hand]"), oppLine: $("[data-opp-line]"), said: $("[data-said]"),
  stock: $("[data-stock]"), stockLabel: $("[data-stock-label]"), discard: $("[data-discard]"), limit: $("[data-limit]"),
  status: $("[data-status]"), dw: $("[data-dw]"), actions: $("[data-actions]"), hand: $("[data-hand]"),
  overlay: $("[data-overlay]"), score: $("[data-score]"), modeBtn: $("[data-mode]"), hint: $("[data-hint]"),
};

let state = null;
// Keeps the match for the next visit (assets/player.js). Raise version if the state changes shape.
const keep = window.DATPlayer?.table({
  version: 1,
  read: () => ({ state }),
  write: (saved) => { state = saved.state; mode = state.mode; lastScores = state.scores.slice(); },
  render: () => render(),
  label: () => `Hand ${state.handNumber} · You ${state.scores[ME]}, Nadia ${state.scores[BOT]}`,
});
const moments = createMoments({ seats: { NORTH: { root: el.opp, face: el.opp.querySelector("svg"), line: el.oppLine.parentElement } } });
let run = 0;          // bumps on every new match so stale async turns stop
let busy = false;     // a move is animating
let selected = null;  // id of the card you picked to discard
let fresh = null;     // id of the card you just drew
let hint = null;      // highlighted suggestion
let lastScores = [0, 0];
let message = "";
let said = "";       // Nadia's last move, shown in a bubble by her seat

// ── Cards ────────────────────────────────────────────────────────────────────

function cardEl(c) {
  const d = document.createElement("div");
  d.className = `pcard ${E.isRed(c) ? "red" : "black"}${FACE.has(c.r) ? " face" : ""}`;
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", cardName(c));
  d.innerHTML = `<span class="pc-corner">${E.rankName(c)}<i>${GLYPH[c.s]}</i></span><span class="pc-pip" data-rank="${E.rankName(c)}">${GLYPH[c.s]}</span>`;
  return d;
}
function backEl() {
  const d = document.createElement("div");
  d.className = "pcard pcard-back";
  d.setAttribute("aria-hidden", "true");
  return d;
}

// ── Rendering ────────────────────────────────────────────────────────────────

function myTurn() { return state && state.toAct === ME && !busy && !["HAND_OVER", "MATCH_OVER"].includes(state.phase); }

function render() {
  if (!state) return;
  renderScore();
  renderOpponent();
  renderPiles();
  renderHand();
  renderBottom();
  renderStatus();
}

function renderScore() {
  const t = E.target(state);
  el.score.innerHTML = `
    <span class="gs-you"><small>You${state.boxes[ME] ? `<i>•${state.boxes[ME]}</i>` : ""}</small><b data-s="0">${state.scores[ME]}</b></span>
    <span class="gs-target"><small>♠♥ to</small><b>${t}</b></span>
    <span class="gs-opp"><small>Nadia${state.boxes[BOT] ? `<i>•${state.boxes[BOT]}</i>` : ""}</small><b data-s="1">${state.scores[BOT]}</b></span>`;
  el.score.setAttribute("aria-label", `You ${state.scores[ME]}, Nadia ${state.scores[BOT]}, playing to ${t}`);
  [ME, BOT].forEach((s) => {
    if (state.scores[s] !== lastScores[s]) el.score.querySelector(`[data-s="${s}"]`)?.classList.add("bump");
  });
  lastScores = state.scores.slice();
  el.modeBtn.textContent = `${E.MODES[state.mode].label} · ${t}`;
}

function renderOpponent() {
  const n = state.hands[BOT].length;
  el.opp.classList.toggle("is-turn", state.toAct === BOT && !["HAND_OVER", "MATCH_OVER"].includes(state.phase));
  el.oppLine.textContent = `${plural(n, "card")}${state.dealer === BOT ? " · dealer" : ""}`;
  el.said.hidden = !said;
  if (el.said.textContent !== said) { el.said.textContent = said; el.said.classList.remove("pop"); void el.said.offsetWidth; el.said.classList.add("pop"); }
  el.oppHand.replaceChildren(...Array.from({ length: n }, (_, i) => {
    const b = backEl();
    const mid = (n - 1) / 2;
    b.style.setProperty("--i", i);
    b.style.setProperty("--mid", mid);
    b.style.setProperty("--d", Math.round(Math.abs(i - mid) ** 2 * 0.35));
    return b;
  }));
}

function renderPiles() {
  const p = state.phase;
  const mine = myTurn();
  const left = state.stock.length;
  el.stockLabel.textContent = `${left} left`;
  el.stockLabel.classList.toggle("warn", left <= 6);
  el.stock.replaceChildren(...(left ? Array.from({ length: Math.min(3, left) }, backEl) : []));
  el.stock.classList.toggle("is-empty", !left);
  const stockOk = mine && (p === "DRAW" || p === "FIRST_STOCK_DRAW");
  el.stock.classList.toggle("can-take", stockOk);
  el.stock.setAttribute("aria-label", `Deck, ${left} cards left${stockOk ? ": draw a card" : ""}`);

  const top = E.discardTop(state);
  const under = state.discard[state.discard.length - 2];
  const kids = [];
  if (under) { const u = cardEl(under); u.classList.add("under"); u.removeAttribute("role"); u.setAttribute("aria-hidden", "true"); kids.push(u); }
  if (top) kids.push(cardEl(top));
  el.discard.replaceChildren(...kids);
  el.discard.classList.toggle("is-empty", !top);
  const discardOk = mine && top && (p === "DRAW" || p === "UPCARD_NON_DEALER" || p === "UPCARD_DEALER");
  el.discard.classList.toggle("can-take", !!discardOk);
  el.discard.setAttribute("aria-label", top ? `Discard pile, ${cardName(top)}${discardOk ? ": take it" : ""}` : "Discard pile, empty");

  const limit = E.knockLimit(state);
  el.limit.textContent = limit === 0 ? "Gin only" : `Knock at ${limit} or less`;
  if (E.doubled(state)) el.limit.textContent += " · ♠ ×2";
  el.limit.classList.toggle("warn", limit === 0);

  el.stock.classList.toggle("is-hint", hint?.type === "DRAW_STOCK");
  el.discard.classList.toggle("is-hint", hint?.type === "DRAW_DISCARD" || hint?.type === "TAKE_UPCARD");
}

/** Your hand as the solver arranges it: melds first (sets, then runs), loose cards after. */
function arrangement() {
  const hand = state.hands[ME];
  const a = E.analyze(hand);
  const melds = a.melds.slice().sort((x, y) => Number(E.isRun(x)) - Number(E.isRun(y)) || x[0].r - y[0].r);
  const loose = a.unmatched.slice().sort((x, y) => x.r - y.r || "SHDC".indexOf(x.s) - "SHDC".indexOf(y.s));
  return { melds, loose, deadwood: a.deadwood };
}

function renderHand() {
  const { melds, loose } = arrangement();
  const canDiscard = myTurn() && state.phase === "DISCARD";
  el.hand.classList.toggle("can-discard", canDiscard);
  const groups = melds.map((m) => ({ cards: m, kind: E.isRun(m) ? "run" : "set" }));
  if (loose.length) groups.push({ cards: loose, kind: "loose" });
  el.hand.replaceChildren(...groups.map((g) => {
    const wrap = document.createElement("div");
    wrap.className = `gr-group ${g.kind === "loose" ? "is-loose" : `is-meld is-${g.kind}`}`;
    if (g.kind !== "loose") wrap.dataset.kind = g.kind;
    g.cards.forEach((c) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "hand-card";
      b.dataset.id = c.id;
      const locked = canDiscard && c.id === state.takenFromDiscard;
      if (c.id === selected) b.classList.add("is-selected");
      if (c.id === fresh) b.classList.add("is-new");
      if (locked) b.classList.add("is-locked");
      if (hint && hint.card?.id === c.id) b.classList.add("is-hint");
      b.setAttribute("aria-label", `${cardName(c)}${g.kind !== "loose" ? `, in a ${g.kind}` : ", deadwood"}${locked ? ", just taken, can't discard" : ""}${c.id === selected ? ", selected" : ""}`);
      b.appendChild(cardEl(c));
      b.addEventListener("click", () => onCard(c));
      wrap.appendChild(b);
    });
    return wrap;
  }));
  fitHand(groups.length);
}

function fitHand(groupCount) {
  const n = state.hands[ME].length;
  if (!n) return;
  const cs = getComputedStyle(el.hand);
  const cw = parseFloat(getComputedStyle(el.hand.querySelector(".pcard")).width) || 60;
  const gap = parseFloat(cs.getPropertyValue("--gap")) || 10;
  const avail = el.hand.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
  const g = groupCount;
  const overlapping = n - g;
  let step = overlapping > 0 ? (avail - g * cw - (g - 1) * gap) / overlapping : cw;
  step = Math.max(cw * 0.3, Math.min(cw * 0.74, step));
  el.hand.style.setProperty("--step", `${step}px`);
}

function renderBottom() {
  const { deadwood } = arrangement();
  const limit = E.knockLimit(state);
  const eleven = state.hands[ME].length === 11;
  // With 11 cards, show what you'd keep after your best discard.
  const best = eleven ? Math.min(...state.hands[ME].filter((c) => c.id !== state.takenFromDiscard).map((c) => E.deadwood(state.hands[ME].filter((x) => x !== c)))) : deadwood;
  const deciding = eleven && state.phase === "DISCARD" && state.toAct === ME;
  const pick = deciding && state.hands[ME].find((c) => c.id === selected);
  const shown = pick ? E.deadwood(state.hands[ME].filter((c) => c !== pick)) : deciding ? best : deadwood;
  el.dw.classList.toggle("ok", shown <= limit);
  el.dw.innerHTML = `<small>${pick ? `Without ${cardText(pick)}` : deciding ? "Best discard" : "Deadwood"}</small><b>${shown}</b><span class="gr-meter" aria-hidden="true"><i style="--p:${Math.min(100, (shown / 60) * 100)}%"></i></span>`;
  el.dw.setAttribute("aria-label", `Deadwood ${shown}. ${limit ? `You can knock at ${limit} or less.` : "Gin only this hand."}`);

  const buttons = [];
  if (myTurn()) {
    const p = state.phase;
    if (p === "UPCARD_NON_DEALER" || p === "UPCARD_DEALER") {
      const top = E.discardTop(state);
      buttons.push(actButton(`Take ${cardText(top)}`, "gold", () => humanMove({ type: "TAKE_UPCARD" }), hint?.type === "TAKE_UPCARD"));
      buttons.push(actButton("Pass", "", () => humanMove({ type: "PASS" }), hint?.type === "PASS"));
    } else if (p === "DISCARD") {
      if (E.canBigGin(state, ME)) {
        buttons.push(actButton("Big Gin!", "gin", () => humanMove({ type: "BIG_GIN" }), hint?.type === "BIG_GIN"));
      }
      const opts = E.knockOptions(state, ME);
      const sel = state.hands[ME].find((c) => c.id === selected);
      const discardBtn = actButton("Discard", "", () => sel && humanMove({ type: "DISCARD", card: sel }), false);
      discardBtn.disabled = !sel || sel.id === state.takenFromDiscard;
      discardBtn.title = sel ? `Discard ${cardName(sel)}` : "Pick a card first";
      buttons.push(discardBtn);
      if (opts.length) {
        const gin = opts.find((o) => o.deadwood === 0 && (!sel || o.card.id === sel.id)) || (!sel ? null : null);
        const anyGin = opts.find((o) => o.deadwood === 0);
        const withSel = sel && opts.find((o) => o.card.id === sel.id);
        if (anyGin && (!sel || gin)) {
          const card = gin ? gin.card : anyGin.card;
          buttons.push(actButton("Gin!", "gin", () => humanMove({ type: "KNOCK", card }), hint?.type === "KNOCK"));
        } else {
          const pick = withSel || opts[0];
          const b = actButton(`Knock · ${pick.deadwood}`, "gold", () => humanMove({ type: "KNOCK", card: pick.card }), hint?.type === "KNOCK");
          b.title = `Discard ${cardName(pick.card)} face down and knock with ${pick.deadwood}`;
          if (sel && !withSel) { b.textContent = "Knock"; b.disabled = true; b.title = `Discarding ${cardName(sel)} leaves too much deadwood to knock`; }
          buttons.push(b);
        }
      }
    }
  }
  el.actions.replaceChildren(...buttons);
}

function actButton(label, cls, fn, isHint) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `gr-act ${cls}${isHint ? " is-hint" : ""}`;
  b.textContent = label;
  b.addEventListener("click", () => { if (!busy) fn(); });
  return b;
}

function renderStatus() {
  el.status.classList.remove("nudge");
  el.status.textContent = message || promptText();
}

function promptText() {
  const p = state.phase;
  if (busy) return "";
  if (state.toAct === BOT) {
    if (p === "UPCARD_NON_DEALER" || p === "UPCARD_DEALER") return "Nadia is looking at the upcard…";
    return "Nadia is thinking…";
  }
  switch (p) {
    case "UPCARD_NON_DEALER":
    case "UPCARD_DEALER": return `Take the ${cardText(E.discardTop(state))} or pass`;
    case "FIRST_STOCK_DRAW": return "You both passed. Draw from the deck";
    case "DRAW": return "Draw from the deck or take the discard";
    case "DISCARD": {
      if (E.canBigGin(state, ME)) return "All 11 cards melded: Big Gin!";
      const opts = E.knockOptions(state, ME);
      if (opts.some((o) => o.deadwood === 0)) return "You have gin! Press Gin";
      if (selected) return "Tap it again or press Discard";
      return opts.length ? "You can knock, or pick a card to discard" : "Pick a card to discard";
    }
    default: return "";
  }
}

function nudge(text) {
  message = "";
  el.status.textContent = text;
  el.status.classList.remove("nudge");
  void el.status.offsetWidth;
  el.status.classList.add("nudge");
}

// ── Animation ────────────────────────────────────────────────────────────────

/** Fly a copy of `node` from one rectangle to another. */
async function fly(node, from, to, ms = SPEED.fly) {
  if (!ms || !from || !to) return;
  const f = document.createElement("div");
  f.className = "gr-fly";
  f.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`;
  node.style.setProperty("--cw", `${from.width}px`);
  f.appendChild(node);
  document.body.appendChild(f);
  const dx = to.left - from.left;
  const dy = to.top - from.top;
  const sx = to.width / from.width;
  try {
    await f.animate([
      { transform: "translate(0,0) scale(1)" },
      { transform: `translate(${dx}px,${dy}px) scale(${sx})` },
    ], { duration: ms, easing: "cubic-bezier(.2,.8,.3,1)" }).finished;
  } catch { /* interrupted */ }
  f.remove();
}
const rect = (node) => node?.getBoundingClientRect();
const pileRect = (pile) => rect(pile.querySelector(".pcard:last-child") || pile);

// ── Moves ────────────────────────────────────────────────────────────────────

async function perform(seat, move, token) {
  busy = true;
  hint = null;
  const fromStock = pileRect(el.stock);
  const fromDiscard = pileRect(el.discard);
  const oppRect = rect(el.oppHand.lastElementChild || el.oppHand);
  const handRect = (id) => rect(el.hand.querySelector(`[data-id="${id}"]`));
  const before = seat === ME && move.card ? handRect(move.card.id) : null;
  const event = E.act(state, seat, move);
  if (seat === ME && ["DISCARD", "KNOCK", "BIG_GIN"].includes(move.type)) window.DATAnalytics?.cardPlayed();

  if (event.type === "took") {
    if (seat === ME) { fresh = event.card.id; selected = null; }
    if (seat === BOT) said = event.from === "stock" ? "Drew from the deck" : `Took the ${cardText(event.card)}`;
    message = "";
    render();
    if (seat === ME) {
      const target = el.hand.querySelector(`[data-id="${event.card.id}"]`);
      target?.classList.add("leaving");
      await fly(cardEl(event.card), event.from === "stock" ? fromStock : fromDiscard, rect(target));
      target?.classList.remove("leaving");
    } else {
      await fly(event.from === "stock" ? backEl() : cardEl(event.card), event.from === "stock" ? fromStock : fromDiscard, rect(el.oppHand.lastElementChild));
      await sleep(SPEED.think * 0.8);
    }
  } else if (event.type === "passed") {
    if (seat === BOT) said = `Passed on the ${cardText(E.discardTop(state))}`;
    message = "";
    render();
    if (seat === BOT) await sleep(SPEED.hold);
  } else if (event.type === "discarded" || event.type === "knocked") {
    const card = event.card;
    if (seat === ME) { selected = null; fresh = null; }
    if (card) {
      const from = seat === ME ? before : oppRect;
      // Draw the pile without the new card first, so it lands on the old top.
      state.discard.pop();
      render();
      const landing = pileRect(el.discard);
      const node = seat === BOT && event.type === "knocked" ? backEl() : cardEl(card);
      await fly(node, from, el.discard.childElementCount ? landing : rect(el.discard));
      state.discard.push(card);
    }
    if (seat === BOT && event.type === "discarded") said = `Discarded the ${cardText(card)}`;
    message = "";
    if (event.type === "knocked") {
      const r = event.result;
      message = r.end === "GIN" || r.end === "BIG_GIN" ? `${seat === ME ? "You" : "Nadia"} went ${r.end === "BIG_GIN" ? "Big Gin" : "gin"}!` : `${seat === ME ? "You knock" : "Nadia knocks"} with ${r.knockerCount}`;
    }
    if (event.void) message = "Only two cards left in the deck: no score this hand";
    render();
  }
  busy = false;
  if (token !== run) return;
  render();
}

async function advance() {
  const token = run;
  while (state && token === run) {
    keep?.save();
    if (state.phase === "HAND_OVER" || state.phase === "MATCH_OVER") {
      render();
      await sleep(FAST ? 5 : 900);
      if (token !== run) return;
      await handMoment();
      if (token === run) showHandOver();
      return;
    }
    if (state.toAct === ME) { render(); return; }
    render();
    await sleep(SPEED.think);
    if (token !== run) return;
    await perform(BOT, E.botMove(state, BOT), token);
  }
}

/** Gin, Big Gin or an undercut of yours. */
function handMoment() {
  const r = state.last;
  if (r.winner !== ME) return;
  const plain = (cards) => cards.map((c) => ({ rank: E.rankName(c), suit: c.s }));
  const sub = `+${r.points} points`;
  if (r.end === "GIN" || r.end === "BIG_GIN") return moments.play("gin", { melds: r.knockerMelds.map(plain), rest: plain(r.knockerDeadwood), big: r.end === "BIG_GIN", words: r.end === "GIN" ? "Gin!" : "Big Gin!", sub });
  if (r.end === "UNDERCUT") return moments.play("undercut", { mine: r.defenderCount, theirs: r.knockerCount, me: "You", them: NAMES[BOT], words: "Undercut!", sub });
}

async function humanMove(move) {
  if (!myTurn()) return;
  const token = run;
  message = "";
  try {
    await perform(ME, move, token);
  } catch (err) {
    busy = false;
    render();
    nudge(err.message === "rediscard" ? "You can't throw back the card you just took" : "That move isn't allowed now");
    return;
  }
  if (token === run) advance();
}

function onCard(card) {
  if (!state || busy) return;
  if (state.toAct !== ME || ["HAND_OVER", "MATCH_OVER"].includes(state.phase)) return nudge("Wait for Nadia to finish her turn");
  if (state.phase !== "DISCARD") {
    if (state.phase === "UPCARD_NON_DEALER" || state.phase === "UPCARD_DEALER") return nudge("First take the upcard or pass");
    return nudge("Draw first: tap the deck or the discard pile");
  }
  if (card.id === state.takenFromDiscard) return nudge("You just took that card, so you can't discard it this turn");
  if (selected === card.id) return humanMove({ type: "DISCARD", card });
  selected = card.id;
  hint = hint?.card?.id === card.id ? hint : null;
  render();
}

function onStock() {
  if (!myTurn()) return state && state.toAct === BOT ? nudge("Wait for Nadia to finish her turn") : undefined;
  const p = state.phase;
  if (p === "DRAW" || p === "FIRST_STOCK_DRAW") return humanMove({ type: "DRAW_STOCK" });
  if (p === "UPCARD_NON_DEALER" || p === "UPCARD_DEALER") return nudge("On the first turn you can only take the upcard or pass");
  if (p === "DISCARD") return nudge("You already drew. Now discard a card");
}

function onDiscardPile() {
  if (!myTurn()) return state && state.toAct === BOT ? nudge("Wait for Nadia to finish her turn") : undefined;
  const p = state.phase;
  if (p === "UPCARD_NON_DEALER" || p === "UPCARD_DEALER") return humanMove({ type: "TAKE_UPCARD" });
  if (p === "DRAW") return humanMove({ type: "DRAW_DISCARD" });
  if (p === "FIRST_STOCK_DRAW") return nudge("You both passed the upcard, so draw from the deck");
  if (p === "DISCARD") return nudge(selected ? "Tap the selected card again, or press Discard" : "Pick a card from your hand to discard");
}

function onHint() {
  if (!myTurn()) return;
  const mv = E.botMove(state, ME);
  if (!mv) return;
  window.DATAnalytics?.hint?.();
  hint = mv;
  if (mv.type === "DISCARD" || mv.type === "KNOCK") selected = null;
  const top = E.discardTop(state);
  const text = (() => {
    switch (mv.type) {
      case "TAKE_UPCARD": return `Take the ${cardText(top)}: it fits a meld`;
      case "PASS": return "Pass: the upcard doesn't help you";
      case "DRAW_STOCK": return "Draw from the deck";
      case "DRAW_DISCARD": return `Take the ${cardText(top)}: it fits a meld`;
      case "DISCARD": return `Discard the ${cardText(mv.card)}`;
      case "KNOCK": return mv.deadwood === 0 ? `Discard the ${cardText(mv.card)} and go gin!` : `Knock: discard the ${cardText(mv.card)} and knock with ${mv.deadwood}`;
      case "BIG_GIN": return "Every card is melded: call Big Gin!";
      default: return "";
    }
  })();
  message = `💡 ${text}`;
  render();
}

// ── Dialogs ──────────────────────────────────────────────────────────────────

function openDialog(html) {
  el.overlay.hidden = false;
  el.overlay.innerHTML = `<div class="dialog gr-dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">${html}</div>`;
  el.overlay.querySelector("[autofocus]")?.focus();
  return el.overlay;
}
function closeDialog() {
  el.overlay.hidden = true;
  el.overlay.replaceChildren();
}

function miniRow(cards, cls, laid = new Set()) {
  if (!cards.length) return "";
  const inner = cards.map((c) => {
    const n = cardEl(c);
    if (laid.has(c.id)) n.classList.add("laid");
    return n.outerHTML;
  }).join("");
  return `<span class="gr-mini ${cls}">${inner}</span>`;
}

function handBlock(seat, r) {
  const knocker = seat === r.knocker;
  const who = seat === ME ? "Your hand" : "Nadia's hand";
  if (knocker) {
    const laidIds = new Set(r.layoffs.map((l) => l.card.id));
    // Show the knocker's melds with the defender's lay-offs added in.
    const melds = r.knockerMelds.map((m, i) => {
      const extra = r.layoffs.filter((l) => l.meld === i).map((l) => l.card);
      return [...m, ...extra].sort((a, b) => a.r - b.r || "SHDC".indexOf(a.s) - "SHDC".indexOf(b.s));
    });
    return `<section><h3>${who} <em>${r.end === "BIG_GIN" ? "Big Gin" : r.end === "GIN" ? "Gin" : "Knocked"} · deadwood <b>${r.knockerCount}</b></em></h3>
      <div class="gr-row">${melds.map((m) => miniRow(m, "meld", laidIds)).join("")}${miniRow(r.knockerDeadwood, "dead")}</div>
      ${laidIds.size ? `<p class="gr-key"><i></i>${seat === ME ? "Nadia" : "You"} laid off ${plural(laidIds.size, "card")}</p>` : ""}</section>`;
  }
  return `<section><h3>${who} <em>deadwood <b>${r.defenderCount}</b></em></h3>
    <div class="gr-row">${r.defenderMelds.map((m) => miniRow(m, "meld")).join("")}${miniRow(r.defenderDeadwood, "dead")}</div></section>`;
}

function resultHeadline(r) {
  const meWon = r.winner === ME;
  switch (r.end) {
    case "BIG_GIN": return meWon ? ["Big Gin! 🎉", "good"] : ["Nadia made Big Gin", "bad"];
    case "GIN": return meWon ? ["Gin! 🎉", "good"] : ["Nadia went gin", "bad"];
    case "UNDERCUT": return meWon ? ["Undercut! 🎯", "good"] : ["Nadia undercut you", "bad"];
    default: return meWon ? ["You knocked and won", "good"] : ["Nadia knocked and won", "bad"];
  }
}

function resultLine(r) {
  const k = r.knocker === ME ? "you" : "Nadia";
  const d = r.knocker === ME ? "Nadia" : "you";
  const winner = r.winner === ME ? "You score" : "Nadia scores";
  const x2 = r.doubled ? " Spade upcard: doubled." : "";
  if (r.end === "GIN" || r.end === "BIG_GIN") return `${r.defenderCount} deadwood for ${d} + ${r.bonus / (r.doubled ? 2 : 1)} ${r.end === "BIG_GIN" ? "Big Gin" : "gin"} bonus. ${winner} <b>${r.points}</b>.${x2}`;
  if (r.end === "UNDERCUT") return `${k[0].toUpperCase() + k.slice(1)} knocked with ${r.knockerCount}, but ${d} had only ${r.defenderCount}. ${r.knockerCount - r.defenderCount} + 25 undercut bonus. ${winner} <b>${r.points}</b>.${x2}`;
  return `${r.knockerCount} against ${r.defenderCount}. ${winner} the difference: <b>${r.points}</b>.${x2}`;
}

function showHandOver() {
  const r = state.last;
  const over = state.phase === "MATCH_OVER";
  const label = `Hand ${state.handNumber} · ${E.MODES[state.mode].label}`;
  window.DATAnalytics?.roundFinish({ round_number: state.handNumber, result: r.end === "VOID" ? "void" : r.winner === ME ? "won" : "lost" });
  if (r.end === "VOID") {
    const ov = openDialog(`
      <p class="dlg-eyebrow">${label}</p>
      <h2 id="dlg-title">No winner this hand</h2>
      <p class="dlg-sub">The deck ran down to two cards and nobody knocked, so the hand doesn't count. ${state.dealer === ME ? "You deal" : "Nadia deals"} again.</p>
      <button class="dlg-btn" type="button" data-next autofocus>Next hand</button>`);
    ov.querySelector("[data-next]").addEventListener("click", nextHand);
    return;
  }
  const [head, tone] = resultHeadline(r);
  const order = r.knocker === ME ? [ME, BOT] : [BOT, ME];
  const t = E.target(state);
  const ov = openDialog(`
    <p class="dlg-eyebrow">${label}${r.doubled ? " · ♠ doubled" : ""}</p>
    <h2 id="dlg-title" class="${tone}">${head}</h2>
    <p class="dlg-sub">${resultLine(r)}</p>
    <div class="gr-reveal">${order.map((s) => handBlock(s, r)).join("")}</div>
    <table class="gr-points"><thead><tr><th></th><th>This hand</th><th>Score</th><th>Hands won</th></tr></thead>
      <tbody>${[ME, BOT].map((s) => `<tr class="${s === ME ? "me" : ""}"><th>${NAMES[s]}</th><td class="${r.winner === s ? "good" : ""}">${r.winner === s ? `+${r.points}` : "0"}</td><td><strong>${state.scores[s]}</strong> <small>/ ${t}</small></td><td>${state.boxes[s]}</td></tr>`).join("")}</tbody></table>
    <button class="dlg-btn" type="button" data-next autofocus>${over ? "See the final score" : "Next hand"}</button>`);
  ov.querySelector("[data-next]").addEventListener("click", () => (over ? showMatchOver() : nextHand()));
}

function nextHand() {
  closeDialog();
  E.nextHand(state);
  selected = null; fresh = null; hint = null; message = ""; said = "";
  render();
  advance();
}

async function showMatchOver() {
  const token = run;
  const m = state.match;
  const won = m.winner === ME;
  window.DATAnalytics?.finishMatch({ result: won ? "won" : "lost" });
  if (won) {
    el.overlay.hidden = true;
    await moments.play("win", { words: "You win!", sub: `${m.final[ME]} to ${m.final[BOT]}` });
    if (token !== run) return;
  }
  const rows = [
    ["Hand points", state.scores[ME], state.scores[BOT]],
    [`Game bonus${m.shutout ? " (shutout ×2)" : ""}`, m.winner === ME ? m.gameBonus : 0, m.winner === BOT ? m.gameBonus : 0],
    [`Hands won × ${E.RULES.boxBonus}`, m.box[ME], m.box[BOT]],
  ];
  const ov = openDialog(`
    <p class="dlg-eyebrow">Match over · ${E.MODES[state.mode].label} to ${E.target(state)}</p>
    <h2 id="dlg-title" class="${won ? "good" : "bad"}">${won ? "You win the match! 🏆" : "Nadia wins this time"}</h2>
    <table class="gr-points"><thead><tr><th></th><th>You</th><th>Nadia</th></tr></thead>
      <tbody>${rows.map(([k, a, b]) => `<tr><th>${k}</th><td>${a}</td><td>${b}</td></tr>`).join("")}</tbody>
      <tfoot><tr class="me"><th>Final</th><td class="${won ? "good" : ""}">${m.final[ME]}</td><td class="${won ? "" : "good"}">${m.final[BOT]}</td></tr></tfoot></table>
    <button class="dlg-btn" type="button" data-again autofocus>Play again</button>`);
  ov.querySelector("[data-again]").addEventListener("click", newMatch);
}

function showModePicker() {
  if (!el.overlay.hidden) return;
  const ov = openDialog(`
    <p class="dlg-eyebrow">New match</p>
    <h2 id="dlg-title">Choose how to play</h2>
    <div class="mode-grid">${Object.entries(E.MODES).map(([k, m]) => `
      <button type="button" class="mode-btn${state.mode === k ? " is-on" : ""}" data-pick="${k}"><strong>${m.label}</strong><span>${m.blurb}</span><small>First to ${m.target}</small></button>`).join("")}
    </div>
    <button class="dlg-btn dlg-ghost" type="button" data-close>Keep playing this match</button>`);
  ov.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", (event) => {
    mode = b.dataset.pick;
    try { localStorage.setItem(MODE_KEY, mode); } catch { /* ignore */ }
    newMatch(event);
  }));
  ov.querySelector("[data-close]").addEventListener("click", closeDialog);
}

function newMatch(event) {
  window.DATAnalytics?.startMatch(event);
  run++;
  moments.clear();
  busy = false;
  closeDialog();
  selected = null; fresh = null; hint = null; message = ""; said = "";
  state = E.newMatch(mode);
  lastScores = [0, 0];
  advance();
}

$("[data-new]").addEventListener("click", newMatch);
el.hint.addEventListener("click", onHint);
el.modeBtn.addEventListener("click", showModePicker);
el.stock.addEventListener("click", onStock);
el.discard.addEventListener("click", onDiscardPile);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !el.overlay.hidden && el.overlay.querySelector("[data-close]")) closeDialog();
});
// Size the felt from the space left under the game bar so the whole hand stays on screen.
function fitTable() {
  const vh = document.documentElement.clientHeight;
  const top = el.table.getBoundingClientRect().top + window.scrollY;
  const hs = getComputedStyle(el.hand);
  const cw = parseFloat(getComputedStyle(el.hand.querySelector(".pcard") || el.hand).width) || 60;
  // The hand's height with cards in it (it is empty for a moment between hands).
  const handH = cw * 77 / 54 + parseFloat(hs.paddingTop) + parseFloat(hs.paddingBottom) + parseFloat(hs.marginTop);
  const phone = window.innerWidth <= 760;
  const free = Math.floor(vh - top - handH - (phone ? 4 : 12));
  const lying = window.matchMedia?.("(orientation: landscape) and (max-height: 500px)").matches; // a phone on its side
  const h = Math.max(lying ? 200 : phone ? 280 : 270, Math.min(phone ? 620 : 560, free));
  el.table.style.setProperty("--fit-h", `${h}px`);
  // The deck and discard pile take what is left between Nadia and the bottom row.
  const ts = getComputedStyle(el.table);
  const bottom = el.table.querySelector(".gr-bottom");
  const tray = el.table.querySelector(".gr-tray");
  const trayPad = parseFloat(getComputedStyle(tray).paddingTop) + parseFloat(getComputedStyle(tray).paddingBottom);
  const room = h - parseFloat(ts.paddingTop) - parseFloat(ts.paddingBottom) - el.opp.offsetHeight - bottom.offsetHeight - trayPad - 34;
  const pile = Math.max(44, Math.min(phone ? 88 : 100, room * 54 / 77));
  el.table.style.setProperty("--pile", `${Math.floor(pile)}px`);
}
let resizeRaf = 0;
const onResize = () => {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; fitTable(); if (state) fitHand(el.hand.childElementCount); });
};
window.addEventListener("resize", onResize);
if ("ResizeObserver" in window) {
  const ro = new ResizeObserver(onResize);
  [$(".game-bar"), $(".promo-strip")].filter(Boolean).forEach((n) => ro.observe(n));
}
window.GinDebug = { get state() { return state; }, get busy() { return busy; }, E };
if (keep?.resume()) advance();
else newMatch();
fitTable();
fitHand(el.hand.childElementCount);
