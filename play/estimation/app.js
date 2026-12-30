// Browser Egyptian Estimation: you (South) against three computer players.
import * as E from "./engine.js";
import * as Rules from "./deal.js";
import { openDeal } from "../deal.js";
import { t } from "../text.js";
import { createTrick } from "../trick.js";
import { createMoments, trickWinners } from "../moments.js";

const NAMES = { SOUTH: t("You"), EAST: t("Nadia"), NORTH: t("Faisal"), WEST: t("Omar") };
/** What happened at a seat, said to you or about someone else. */
const say = (seat, you, other, vars) => t(seat === "SOUTH" ? you : other, { name: NAMES[seat], ...vars });
const VIEW = ["SOUTH", "EAST", "NORTH", "WEST"]; // display order, starting with you
const GLYPH = { S: "♠", H: "♥", C: "♣", D: "♦", N: "NT" };
const STRAIN_NAME = { S: t("Spades"), H: t("Hearts"), C: t("Clubs"), D: t("Diamonds"), N: t("Sans") };
const trumpWords = (st) => (st === "N" ? t("no trump") : t("{suit} trump", { suit: STRAIN_NAME[st].toLowerCase() }));
const RED = (s) => s === "H" || s === "D";
const FACE = new Set(["J", "Q", "K"]);
const FAST = new URLSearchParams(location.search).has("fast"); // test mode: skip the pacing delays
const SPEED = FAST ? { act: 5, play: 5, trickHold: 5, note: 5 } : { act: 750, play: 650, trickHold: 800, note: 1300 };
const STORE = "https://play.google.com/store/apps/details?id=com.datgames.estimation&amp;utm_source=website&amp;utm_medium=web_game&amp;utm_campaign=play_estimation";
const MODE_KEY = "dat_estimation_mode";

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, window.DATTable?.wait(ms) ?? ms));
const strainHtml = (st, cls = "") => st === "N" ? `<span class="st-sans ${cls}">${STRAIN_NAME.N}</span>` : `<span class="${RED(st) ? "st-red" : "st-black"} ${cls}">${GLYPH[st]}</span>`;
const bidHtml = (b) => `<bdi>${b.tricks}&thinsp;${strainHtml(b.strain)}</bdi>`;
const bidText = (b) => `${b.tricks} ${b.strain === "N" ? STRAIN_NAME.N : GLYPH[b.strain]}`;
const signed = (n) => (n > 0 ? "+" + n : n < 0 ? "−" + Math.abs(n) : "0");
const num = (n) => (n < 0 ? "−" + Math.abs(n) : String(n));
const overUnder = (sum) => (sum > 13 ? t("Over by {n}", { n: sum - 13 }) : t("Under by {n}", { n: 13 - sum }));

let mode = "QUICK";
try { if (localStorage.getItem(MODE_KEY) === "CLASSIC") mode = "CLASSIC"; } catch { /* private mode */ }

const el = {
  table: $("[data-table]"), centre: $("[data-centre]"), trick: $("[data-trick]"), panel: $("[data-panel]"),
  hand: $("[data-hand]"), status: $("[data-status]"), overlay: $("[data-overlay]"), round: $("[data-round]"),
  score: $("[data-score]"), contract: $("[data-contract]"), trumpChip: $("[data-trump-chip]"),
  hint: $("[data-hint]"), sheet: $("[data-sheet]"), modeBtn: $("[data-mode]"),
  seats: Object.fromEntries(E.SEATS.map((s) => [s, $(`[data-seat="${s}"]`)])),
};

const deal = openDeal(Rules); // today's deal, or null for a normal match
let state = null;
// Keeps the match for the next visit (assets/player.js). Raise version if the state changes shape.
const keep = window.DATPlayer?.table({
  version: 1,
  read: () => ({ state }),
  write: (saved) => { state = saved.state; mode = state.mode; },
  render: () => render(),
  label: () => t("Round {n} of {total} · You {score}", { n: state.round, total: E.totalRounds(state), score: num(state.scores.SOUTH) }),
  ...deal?.keep,
});
let run = 0;
let said = {};        // per-seat speech for the current bidding phase
let hintAction = null;
let shownTrick = null;
let sel = { n: null, strain: null };
let dealtRound = 0;
let lastPlaque = "";
const trick = createTrick(el.trick, cardEl); // the cards on the table and how they move
const moments = createMoments(); // hearts broken, trump shown, bids made, the win

const inDecision = () => state && ["DASH_CALL", "AUCTION", "ANSWER_RAISE", "WITH_CHOOSE", "ESTIMATE", "FIXED_ESTIMATE"].includes(state.phase);
const myTurn = () => inDecision() && state.turn === "SOUTH";

// ── Rendering ────────────────────────────────────────────────────────────────

function cardEl(card) {
  const d = document.createElement("div");
  d.className = `pcard ${RED(card.suit) ? "red" : "black"}${FACE.has(card.rank) ? " face" : ""}`;
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", t("{rank} of {suit}", { rank: card.rank, suit: STRAIN_NAME[card.suit].toLowerCase() }));
  d.innerHTML = `<span class="pc-corner">${card.rank}<i>${GLYPH[card.suit]}</i></span><span class="pc-pip" data-rank="${card.rank}">${GLYPH[card.suit]}</span>`;
  return d;
}

function render() {
  if (!state) return;
  const total = E.totalRounds(state);
  el.round.innerHTML = `${state.fixedTrump ? `<span class="rp-speed">⚡<span class="wide-only"> ${t("Speed")}</span></span> ` : ""}${t("Round {n}", { n: `${state.round}<small>/${total}</small>` })}`;
  el.modeBtn.textContent = t(mode === "QUICK" ? "Quick · 10" : "Classic · 18");
  renderScores();
  renderSeats();
  renderChips();
  renderCentre();
  renderHand();
  renderPanel();
  el.hint.disabled = !(myTurn() || (state.phase === "PLAY" && state.turn === "SOUTH" && !shownTrick));
  el.table.classList.toggle("is-deciding", inDecision());
  el.table.classList.toggle("my-call", myTurn());
}

function renderScores() {
  const ranks = E.finalRanks(state);
  el.score.innerHTML = VIEW.map((s) => {
    const v = state.scores[s];
    return `<div class="es-row${s === "SOUTH" ? " me" : ""}${ranks[s] === 0 && state.results.length ? " lead" : ""}"><span>${ranks[s] === 0 && state.results.length ? "👑 " : ""}${NAMES[s]}</span><b class="${v < 0 ? "neg" : ""}">${num(v)}</b></div>`;
  }).join("");
}

function tallyFor(s) {
  if (!["PLAY", "ROUND_OVER", "GAME_OVER"].includes(state.phase) || !(s in state.estimates)) return "";
  const est = state.estimates[s];
  const tk = E.taken(state)[s];
  const left = 13 - state.tricks.length;
  let cls = "t-need";
  if (tk > est) cls = "t-bust";
  else if (tk === est) cls = "t-exact";
  else if (est - tk > left) cls = "t-bust";
  else if (est - tk === 1) cls = "t-close";
  return `<span class="tally ${cls}" title="${t("Tricks taken / estimate")}"><b>${tk}</b>/${est}</span>`;
}

function badgesFor(s) {
  const b = [];
  const playing = ["PLAY", "ROUND_OVER", "GAME_OVER"].includes(state.phase);
  if (state.caller === s && (playing || ["ESTIMATE", "WITH_CHOOSE"].includes(state.phase))) b.push(`<i class="bdg bdg-caller" title="${t("Caller")}">👑 ${t("Caller")}</i>`);
  else if (playing && state.withPlayers.includes(s)) b.push(`<i class="bdg bdg-with" title="${t("Said the Caller's number")}">${t("With")}</i>`);
  if (state.dashCallers.includes(s)) b.push(`<i class="bdg bdg-dash" title="${t("Dash Call: promised zero tricks")}">${t("Dash")}</i>`);
  if (playing && state.lastEstimator === s && state.risks > 0) b.push(`<i class="bdg bdg-risk" title="${t("Last estimator takes the Risk")}">${t("Risk")}×${state.risks}</i>`);
  if (state.voids.includes(s) && !playing) b.push(`<i class="bdg bdg-void" title="${t("Has no cards in at least one suit")}">${t("Void")}</i>`);
  return b.join("");
}

function renderSeats() {
  const playing = state.phase === "PLAY";
  for (const s of E.SEATS) {
    const seat = el.seats[s];
    const line = seat.querySelector("[data-line]");
    let text;
    if (playing || ["ROUND_OVER", "GAME_OVER"].includes(state.phase)) text = tallyFor(s) || "–";
    else if (said[s]) text = `<span class="say ${said[s].cls}">${said[s].html}</span>`;
    else if (state.turn === s && inDecision()) text = t(s === "SOUTH" ? "Your turn" : "Thinking…");
    else text = s === state.first ? t("Starts") : "–";
    line.innerHTML = text;
    seat.querySelector("[data-badges]").innerHTML = badgesFor(s);
    seat.classList.toggle("is-turn", state.turn === s && (inDecision() || playing) && !shownTrick);
    seat.classList.toggle("is-winner", !!shownTrick && shownTrick.winner === s);
    seat.classList.toggle("is-bidder", state.caller === s && playing);
  }
}

function renderChips() {
  const show = !!state.contract && ["PLAY", "ROUND_OVER", "GAME_OVER", "ESTIMATE", "WITH_CHOOSE"].includes(state.phase);
  el.contract.hidden = !show;
  el.trumpChip.hidden = !(show || state.fixedTrump);
  if (show) {
    const est = E.estimateTotal(state);
    const done = state.phase === "PLAY" || state.phase === "ROUND_OVER" || state.phase === "GAME_OVER";
    const ou = done ? (est > 13 ? `<span class="ou over">${t("Over")} <bdi>+${est - 13}</bdi></span>` : `<span class="ou under">${t("Under")} <bdi>−${13 - est}</bdi></span>`) : "";
    el.contract.innerHTML = `<span class="cc-kind">${state.contract.tricks}</span><span class="cc-main">${t("Caller")} <b>${NAMES[state.caller]}</b></span><span class="cc-pts">${t("Estimates")} ${est}/13 ${ou}</span>`;
  }
  const trump = show ? state.contract.strain : state.fixedTrump;
  if (trump) {
    const mult = state.carry > 1 ? `<em class="mult">×${state.carry}</em>` : "";
    el.trumpChip.className = "chip-trump" + (RED(trump) ? " red" : "");
    el.trumpChip.innerHTML = trump === "N" ? `<small>${t("Trump")}</small><b class="sans">${STRAIN_NAME.N}</b><span>${t("No trump")}</span>${mult}` : `<small>${t("Trump")}</small><b>${GLYPH[trump]}</b><span>${STRAIN_NAME[trump]}</span>${mult}`;
  }
}

function plaqueHtml() {
  if (state.phase === "DASH_CALL") {
    return `<div class="plaque"><small>${t("Round {n}", { n: state.round })} · ${t("before the auction")}</small><b>${t("Dash Call?")}</b><span>${t("Promise zero tricks: +33 if Under, +25 if Over")}</span></div>`;
  }
  if (state.phase === "AUCTION" || state.phase === "ANSWER_RAISE") {
    if (!state.contract) return `<div class="plaque"><small>${t("Auction")}</small><b>${t("Open")}</b><span>${t("Bid 4–13 tricks and a trump")}</span></div>`;
    return `<div class="plaque stamp"><small>${t("Top bid")} · ${NAMES[state.caller]}</small><b>${bidHtml(state.contract)}</b><span>${t("{n} tricks", { n: state.contract.tricks })}, ${trumpWords(state.contract.strain)}</span></div>`;
  }
  return "";
}

function meterHtml(preview = null) {
  const order = E.orderFrom(state.phase === "FIXED_ESTIMATE" ? state.first : state.caller || state.first);
  let sum = 0;
  const segs = [];
  for (const s of order) {
    if (!(s in state.estimates)) continue;
    const v = state.estimates[s];
    segs.push(`<i class="seg seg-${s.toLowerCase()}" style="--from:${sum};--w:${v}" title="${NAMES[s]} ${v}"></i>`);
    sum += v;
  }
  if (preview !== null) { segs.push(`<i class="seg seg-preview" style="--from:${sum};--w:${preview}"></i>`); sum += preview; }
  const full = Object.keys(state.estimates).length === 4 || preview !== null && Object.keys(state.estimates).length === 3;
  const verdict = full ? `<b class="ou ${sum > 13 ? "over" : "under"}">${overUnder(sum)}</b>` : `<span>${t("{n} to go", { n: 4 - Object.keys(state.estimates).length })}</span>`;
  const scale = Math.max(16, sum + 1);
  return `<div class="meter" style="--scale:${scale}"><div class="m-head"><small>${t("Estimates")}</small><b>${sum}</b><span>/ 13</span></div><div class="m-track">${segs.join("")}<span class="m-line" style="--at:13"></span></div><div class="m-verdict">${verdict}</div></div>`;
}

function renderCentre() {
  el.centre.replaceChildren();
  const deciding = inDecision();
  if (state.phase === "DASH_CALL" || state.phase === "AUCTION" || state.phase === "ANSWER_RAISE") {
    const html = plaqueHtml();
    // Only stamp when the top bid changes.
    const key = state.phase + (state.contract ? bidText(state.contract) + state.caller : "");
    el.centre.innerHTML = key === lastPlaque ? html.replace(" stamp", "") : html;
    lastPlaque = key;
  } else if (deciding) {
    el.centre.innerHTML = meterHtml(null);
    lastPlaque = "";
  }
  const plays = shownTrick ? shownTrick.cards : state.phase === "PLAY" ? state.currentTrick : [];
  trick.show(plays, shownTrick ? shownTrick.winner : plays.length ? E.trickWinner(plays, state.contract.strain) : null);
}

function renderHand() {
  el.hand.replaceChildren();
  const legal = state.phase === "PLAY" && state.turn === "SOUTH" && !shownTrick ? E.legalPlays(state.hands.SOUTH, state.currentTrick) : [];
  const trump = state.contract ? state.contract.strain : state.fixedTrump;
  const cards = E.sortHand(state.hands.SOUTH, trump);
  const fresh = dealtRound !== state.round;
  dealtRound = state.round;
  el.hand.classList.toggle("is-preview", state.phase !== "PLAY");
  const hintCard = hintAction && hintAction.type === "PLAY" ? hintAction.card : null;
  cards.forEach((card, i) => {
    const ok = legal.some((c) => E.sameCard(c, card));
    const b = document.createElement("button");
    b.type = "button";
    b.className = "hand-card" + (ok ? " is-legal" : "") + (hintCard && E.sameCard(hintCard, card) ? " is-hint" : "") + (fresh ? " deal-in" : "") + (trump && trump !== "N" && card.suit === trump ? " is-trump" : "");
    if (fresh) b.style.animationDelay = `${i * 45}ms`;
    b.disabled = !ok;
    b.appendChild(cardEl(card));
    b.addEventListener("click", () => onPlay(card));
    el.hand.appendChild(b);
  });
}

// ── Decision panel ───────────────────────────────────────────────────────────

const isHint = (a) => hintAction && JSON.stringify(hintAction) === JSON.stringify(a);

function actionButton(action, html, cls) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls + (isHint(action) ? " is-hint" : "");
  b.innerHTML = html;
  b.addEventListener("click", () => onAction(action));
  return b;
}

function renderPanel() {
  const mine = myTurn();
  el.panel.hidden = !mine;
  el.panel.replaceChildren();
  if (!mine) return;
  const legal = E.legalActions(state);
  const info = document.createElement("p");
  info.className = "panel-info";
  const row = document.createElement("div");
  row.className = "panel-row";

  if (state.phase === "DASH_CALL") {
    info.innerHTML = `<b>${t("Dash Call?")}</b> ${t("Promise to take zero tricks. Make it: +33 if the round goes Under, +25 if Over. Take a trick and you lose that much.")}`;
    row.append(
      actionButton({ type: "DASH", yes: false }, `<strong>${t("No, play normally")}</strong>`, "bid-btn bid-no pb-wide"),
      ...legal.filter((a) => a.yes).map((a) => actionButton(a, `<strong>${t("Dash Call")}</strong><small>${t("zero tricks")}</small>`, "bid-btn pb-dash pb-wide")),
    );
    el.panel.append(info, row);
    return;
  }

  if (state.phase === "AUCTION" || state.phase === "ANSWER_RAISE") {
    const bids = legal.filter((a) => a.type === "BID");
    const withA = legal.find((a) => a.type === "WITH");
    const pass = legal.find((a) => a.type === "PASS");
    const top = state.contract;
    if (state.phase === "ANSWER_RAISE") info.innerHTML = t("{name} raised to {bid}. Join at {n} (With), raise, or stay at your call.", { name: `<b>${NAMES[state.caller]}</b>`, bid: `<b>${bidHtml(top)}</b>`, n: top.tricks });
    else if (state.finalTurn && state.caller === "SOUTH") info.innerHTML = t("Everyone else is out. Keep {bid} and become Caller, or raise.", { bid: `<b>${bidHtml(top)}</b>` });
    else if (!top) info.innerHTML = t("Open the auction: how many tricks (4–13) and which trump? On a tie the higher trump wins, in this order: Sans, ♠, ♥, ♦, ♣.");
    else info.innerHTML = t("Top bid {bid}, {name}. Raise it, go With (you'll also say {n}), or pass.", { bid: `<b>${bidHtml(top)}</b>`, name: NAMES[state.caller], n: top.tricks });

    if (bids.length) {
      const ns = [...new Set(bids.map((a) => a.tricks))].sort((a, b) => a - b);
      const hintBid = hintAction && hintAction.type === "BID" ? hintAction : null;
      if (!ns.includes(sel.n)) sel.n = hintBid ? hintBid.tricks : ns[0];
      const okStrains = (n) => bids.filter((a) => a.tricks === n).map((a) => a.strain);
      if (!okStrains(sel.n).includes(sel.strain)) sel.strain = hintBid && hintBid.tricks === sel.n ? hintBid.strain : okStrains(sel.n)[0];

      const builder = document.createElement("div");
      builder.className = "bid-builder";
      const stepper = document.createElement("div");
      stepper.className = "stepper";
      const idx = ns.indexOf(sel.n);
      const step = (d) => { sel.n = ns[Math.max(0, Math.min(ns.length - 1, idx + d))]; renderPanel(); };
      const minus = Object.assign(document.createElement("button"), { type: "button", className: "step-btn", textContent: "−", disabled: idx === 0 });
      minus.setAttribute("aria-label", t("Fewer tricks"));
      minus.addEventListener("click", () => step(-1));
      const plus = Object.assign(document.createElement("button"), { type: "button", className: "step-btn", textContent: "+", disabled: idx === ns.length - 1 });
      plus.setAttribute("aria-label", t("More tricks"));
      plus.addEventListener("click", () => step(1));
      const num = document.createElement("output");
      num.className = "step-num";
      num.innerHTML = `${sel.n}<small>${t("tricks")}</small>`;
      stepper.append(minus, num, plus);

      const strains = document.createElement("div");
      strains.className = "strain-row";
      for (const st of E.STRAINS) {
        const ok = okStrains(sel.n).includes(st);
        const c = Object.assign(document.createElement("button"), { type: "button", className: `strain-chip${st === sel.strain ? " is-on" : ""}${RED(st) ? " red" : ""}${hintBid && hintBid.tricks === sel.n && hintBid.strain === st ? " is-hint" : ""}`, disabled: !ok });
        c.innerHTML = st === "N" ? `<b>${STRAIN_NAME.N}</b>` : `<b>${GLYPH[st]}</b>`;
        c.setAttribute("aria-label", STRAIN_NAME[st]);
        c.setAttribute("aria-pressed", String(st === sel.strain));
        c.addEventListener("click", () => { sel.strain = st; renderPanel(); });
        strains.appendChild(c);
      }
      builder.append(stepper, strains);
      el.panel.append(info, builder);
    } else el.panel.append(info);

    if (pass) {
      const label = state.phase === "AUCTION" && state.finalTurn && state.caller === "SOUTH" ? `<strong>${t("Keep {bid}", { bid: bidHtml(top) })}</strong><small>${t("become Caller")}</small>` : state.phase === "ANSWER_RAISE" ? `<strong>${t("Stay")}</strong><small>${t("keep your call")}</small>` : `<strong>${t("Pass")}</strong>`;
      row.appendChild(actionButton(pass, label, "bid-btn bid-pass"));
    }
    if (withA) row.appendChild(actionButton(withA, `<strong>${t("With {bid}", { bid: bidHtml(top) })}</strong><small>${t("say {n} too", { n: top.tricks })}</small>`, "bid-btn pb-with"));
    if (bids.length) {
      const a = { type: "BID", tricks: sel.n, strain: sel.strain };
      row.appendChild(actionButton(a, `<strong>${t("Bid {bid}", { bid: bidHtml(a) })}</strong><small>${trumpWords(sel.strain)}</small>`, "bid-btn pb-bid"));
    }
    el.panel.appendChild(row);
    return;
  }

  // Estimates
  const ests = legal.filter((a) => a.type === "EST");
  const forbidden = E.forbiddenEstimate(state);
  const fixed = state.phase === "FIXED_ESTIMATE";
  const low = fixed ? 0 : state.withFloors.SOUTH ?? 0;
  const high = fixed ? 13 : state.contract.tricks;
  if (fixed) info.innerHTML = t("Speed round, trump is {suit}. How many tricks will you take? The highest estimate becomes Caller.", { suit: `<b>${STRAIN_NAME[state.fixedTrump]}</b>` });
  else if (state.phase === "WITH_CHOOSE") info.innerHTML = t("You called {suit} earlier, so you're With. Choose {range} tricks.", { suit: STRAIN_NAME[state.contract.strain].toLowerCase(), range: `${low}–${high}` });
  else info.innerHTML = t("{name} is Caller with {bid}. How many tricks will you take?", { name: `<b>${NAMES[state.caller]}</b>`, bid: `<b>${bidHtml(state.contract)}</b>` }) + (forbidden !== null && forbidden <= high ? ` ${t("You're last: {n} would make 13, so it's blocked.", { n: `<b>${forbidden}</b>` })}` : "");
  const pm = document.createElement("div");
  pm.className = "panel-meter";
  pm.innerHTML = meterHtml(null);
  const grid = document.createElement("div");
  grid.className = "est-grid" + (high - low > 8 ? " is-wide" : "");
  for (let n = low; n <= high; n++) {
    const a = ests.find((x) => x.n === n);
    const blocked = n === forbidden;
    const withMark = !fixed && n === state.contract.tricks;
    const sub = blocked ? t("makes 13") : withMark ? t("= With") : "";
    const b = a ? actionButton(a, `<strong>${n}</strong>${sub ? `<small>${sub}</small>` : ""}`, "bid-btn est-chip" + (withMark ? " is-with" : "")) : Object.assign(document.createElement("button"), { type: "button", className: "est-chip is-blocked", disabled: true, innerHTML: `<strong>${n}</strong>${sub ? `<small>${sub}</small>` : ""}` });
    if (a) {
      b.addEventListener("mouseenter", () => previewMeter(n));
      b.addEventListener("focus", () => previewMeter(n));
      b.addEventListener("mouseleave", () => previewMeter(null));
    }
    grid.appendChild(b);
  }
  el.panel.append(info, pm, grid);
}

function previewMeter(n) {
  if (!myTurn() || !["ESTIMATE", "WITH_CHOOSE", "FIXED_ESTIMATE"].includes(state.phase)) return;
  const pm = el.panel.querySelector(".panel-meter");
  if (pm) pm.innerHTML = meterHtml(n);
}

// ── Game loop ────────────────────────────────────────────────────────────────

const setStatus = (html) => (el.status.innerHTML = html);

function sayFor(seat, a) {
  switch (a.type) {
    case "DASH": return a.yes ? { html: t("Dash Call!"), cls: "say-dash" } : { html: t("No dash"), cls: "say-pass" };
    case "BID": return { html: bidHtml(a), cls: "say-bid" };
    case "WITH": return { html: t("With {bid}", { bid: bidHtml(state.contract) }), cls: "say-with" };
    case "PASS": return { html: t(state.phase === "AUCTION" && state.finalTurn && seat === state.caller ? "Keeps it" : state.phase === "ANSWER_RAISE" ? "Stays" : "Pass"), cls: "say-pass" };
    case "EST": return { html: t("Says {n}", { n: a.n }), cls: "say-est" };
    default: return null;
  }
}
function phrase(seat, a) {
  switch (a.type) {
    case "DASH": return a.yes ? say(seat, "You make a Dash Call: zero tricks.", "{name} makes a Dash Call: zero tricks.") : say(seat, "You play normally.", "{name} plays normally.");
    case "BID": return say(seat, "You bid {bid}.", "{name} bids {bid}.", { bid: `<b>${bidHtml(a)}</b>` });
    case "WITH": return say(seat, "You go With {bid}.", "{name} goes With {bid}.", { bid: bidHtml(state.contract) });
    case "PASS": return say(seat, "You pass.", "{name} passes.");
    case "EST": return say(seat, "You say {n}.", "{name} says {n}.", { n: `<b>${a.n}</b>` });
    default: return "";
  }
}

function applyAction(seat, a) {
  const before = state;
  const s = sayFor(seat, a);
  setStatus(phrase(seat, a));
  state = E.apply(state, a);
  if (s) said[seat] = s;
  // Phase changes reset the speech bubbles, except Dash Calls which stay as badges.
  if (before.phase !== state.phase && !(before.phase === "AUCTION" && state.phase === "ANSWER_RAISE") && !(before.phase === "ANSWER_RAISE" && state.phase === "AUCTION")) {
    if (["ESTIMATE", "WITH_CHOOSE"].includes(state.phase) && ["AUCTION", "ANSWER_RAISE"].includes(before.phase)) {
      said = {};
      for (const [k, v] of Object.entries(state.estimates)) said[k] = { html: `${t(k === state.caller ? "Caller" : state.dashCallers.includes(k) ? "Dash" : "With")} ${v}`, cls: k === state.caller ? "say-bid" : "say-with" };
    } else if (state.phase === "AUCTION" && before.phase === "DASH_CALL") said = Object.fromEntries(state.dashCallers.map((d) => [d, { html: t("Dash Call"), cls: "say-dash" }]));
  }
  hintAction = null;
}

async function advance() {
  const token = ++run;
  while (state && token === run) {
    render();
    keep?.save();
    if (state.phase === "ROUND_OVER" || state.phase === "GAME_OVER") { await roundMoment(); if (token !== run) return; if (deal) deal.finish(state); else showRoundOver(); return; }
    if (inDecision()) {
      if (state.turn === "SOUTH") { setStatus(promptFor()); render(); return; }
      el.seats[state.turn].classList.add("is-turn");
      await sleep(SPEED.act);
      if (token !== run) return;
      if (!inDecision() || state.turn === "SOUTH") continue;
      const before = state.phase;
      applyAction(state.turn, E.chooseAction(state));
      if (state.phase === "PLAY" && before !== "PLAY") {
        render();
        await announcePlay(token);
        if (token !== run) return;
      }
    } else if (state.phase === "PLAY") {
      if (state.turn === "SOUTH") {
        setStatus(t(state.currentTrick.length === 0 ? "Your lead. Play any card." : "Your turn. Follow suit if you can."));
        render();
        return;
      }
      setStatus(t("{name} is thinking…", { name: NAMES[state.turn] }));
      await sleep(SPEED.play);
      if (token !== run) return;
      if (state.phase !== "PLAY" || state.turn === "SOUTH") continue;
      await playCard(state.turn, E.chooseCard(state), token);
      if (token !== run) return;
    }
  }
}

function promptFor() {
  switch (state.phase) {
    case "DASH_CALL": return t("Your call: Dash Call, or play normally?");
    case "AUCTION": return t(state.finalTurn && state.caller === "SOUTH" ? "Keep your bid, or raise?" : "Your bid.");
    case "ANSWER_RAISE": return t("Answer the raise.");
    default: return t("Your estimate.");
  }
}

async function announcePlay(token) {
  const est = E.estimateTotal(state);
  const risk = state.risks > 0 ? ` ${say(state.lastEstimator, "You take Risk {n}.", "{name} takes Risk {n}.", { n: `×${state.risks}` })}` : "";
  setStatus(`<b>${overUnder(est)}</b>.${risk} ${say(state.caller, "You lead.", "{name} leads.")}`);
  said = {};
  el.table.classList.add("verdict-" + (est > 13 ? "over" : "under"));
  const { strain, tricks } = state.contract;
  await Promise.all([sleep(SPEED.note), moments.trump({ suit: strain === "N" ? null : strain, cardEl, words: strain === "N" ? t("No trump") : t("Trump: {suit}", { suit: STRAIN_NAME[strain] }), sub: `${NAMES[state.caller]} ${tricks} · ${overUnder(est)}` })]);
  el.table.classList.remove("verdict-over", "verdict-under");
}

async function playCard(seat, card, token) {
  const before = state.tricks.length;
  state = E.apply(state, { type: "PLAY", card });
  if (seat === "SOUTH") window.DATAnalytics?.cardPlayed();
  hintAction = null;
  if (state.tricks.length > before) {
    shownTrick = state.lastTrick;
    render();
    const w = shownTrick.winner;
    const est = state.estimates[w];
    const tk = E.taken(state)[w];
    const note = tk === est ? ` ${t("Exactly on target.")}` : tk === est + 1 ? ` ${t("One too many!")}` : "";
    setStatus(`${say(w, "You take the trick.", "{name} takes the trick.")} <bdi>${tk}/${est}</bdi>.${note}`);
    await sleep(SPEED.trickHold);
    if (token === run) await trick.collect(shownTrick.winner);
    if (token !== run) return;
    shownTrick = null;
  } else render();
}

/** What you did in this round, if you made your estimate. */
function roundMoment() {
  const r = state.results.at(-1), me = r.players.SOUTH;
  if (r.skipped || !me.won) return;
  const wins = trickWinners(state.tricks);
  const cards = wins.filter((x) => x.seat === "SOUTH").map((x) => x.card);
  const dealt = () => state.tricks.map((x) => x.cards.find((p) => p.seat === "SOUTH").card).sort((a, b) => "SHCD".indexOf(a.suit) - "SHCD".indexOf(b.suit) || E.RANKS.indexOf(b.rank) - E.RANKS.indexOf(a.rank));
  const points = `+${me.total}`;
  if (me.dash) return moments.play("nil", { cards: dealt(), words: t("Dash Call made!"), sub: points });
  if (me.lines.some((x) => x.kind === "ONLY_WINNER") && cards.length) return moments.play("alone", { cards, words: t("Only winner!"), sub: points, dark: ["NORTH", "EAST", "WEST"] });
  if (me.estimate >= 8) return moments.play("big", { cards, words: t("Big call made!"), sub: points });
  if (cards.length && wins[12].seat === "SOUTH") return moments.play("clutch", { words: t("Made it!"), sub: t("On the last trick") });
  return moments.play("flourish", { strong: true });
}

function onAction(a) {
  if (!myTurn() || !E.isLegal(state, a)) return;
  const before = state.phase;
  applyAction("SOUTH", a);
  sel = { n: null, strain: null };
  if (state.phase === "PLAY" && before !== "PLAY") {
    const token = ++run;
    render();
    announcePlay(token).then(() => { if (token === run) advance(); });
    return;
  }
  advance();
}

async function onPlay(card) {
  if (!(state.phase === "PLAY" && state.turn === "SOUTH") || shownTrick) return;
  if (!E.isLegal(state, { type: "PLAY", card })) return;
  const token = run;
  await playCard("SOUTH", card, token);
  if (token === run) advance();
}

function onHint() {
  if (myTurn() || (state.phase === "PLAY" && state.turn === "SOUTH")) {
    hintAction = E.chooseAction(state, "SOUTH");
    if (hintAction.type === "BID") sel = { n: hintAction.tricks, strain: hintAction.strain };
    window.DATAnalytics?.hint?.();
    render();
  }
}

// ── Dialogs ──────────────────────────────────────────────────────────────────

function openDialog(html) {
  el.overlay.hidden = false;
  el.overlay.innerHTML = `<div class="dialog es-dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">${html}</div>`;
  el.sheet.disabled = true;
  return el.overlay;
}
function closeDialog() {
  el.overlay.hidden = true;
  el.overlay.replaceChildren();
  el.sheet.disabled = false;
}

function roundTitle(r) {
  if (r.skipped) return t("Round skipped");
  const c = r.contract;
  return `<bdi>${bidText(c)}</bdi> · ${overUnder(r.estimateTotal)}`;
}

function showRoundOver() {
  const r = state.results.at(-1);
  const gameDone = state.phase === "GAME_OVER";
  const me = r.players.SOUTH;
  window.DATAnalytics?.roundFinish({ round_number: state.results.length, result: me.won ? "won" : "lost" });
  if (gameDone) window.DATAnalytics?.finishMatch({ result: E.finalRanks(state).SOUTH === 0 ? "won" : "lost" });
  let head;
  let tone;
  if (r.skipped) { head = t("Round skipped"); tone = ""; }
  else if (me.won) { head = t(me.dash ? "Dash Call made! 🎯" : r.players.SOUTH.lines.some((l) => l.kind === "ONLY_WINNER") ? "Only winner! 🎯" : "Exactly right! 🎯"); tone = "good"; }
  else { head = me.taken > me.estimate ? t("{n} too many", { n: me.taken - me.estimate }) : t("{n} short", { n: me.estimate - me.taken }); tone = "bad"; }
  const rows = VIEW.map((s, i) => {
    const p = r.players[s];
    const role = p.caller ? "👑" : p.dash ? `<em class="r-dash">${t("Dash")}</em>` : p.with ? `<em class="r-with">${t("With")}</em>` : "";
    const lines = p.lines.map((l) => `${t(E.LINE_LABEL[l.kind])} <bdi>${signed(l.points)}</bdi>`).join(" · ");
    return `<tr class="${s === "SOUTH" ? "me" : ""} rr" style="--i:${i}"><th>${NAMES[s]} ${role}${lines ? `<small>${lines}</small>` : ""}</th><td>${r.skipped ? "–" : p.estimate}</td><td class="${p.won ? "good" : r.skipped ? "" : "bad"}">${r.skipped ? "–" : p.taken}</td><td class="${p.total > 0 ? "good" : p.total < 0 ? "bad" : ""}">${signed(p.total)}</td><td><strong>${num(state.scores[s])}</strong></td></tr>`;
  }).join("");
  const notes = [];
  if (r.skipped) notes.push(t("Nobody made a bid (or all four Dash Called), so this round doesn't count. The next round is worth double."));
  if (r.allLose) notes.push(t("💥 All four missed. Nobody scores this round, and the next round is worth double."));
  if (r.threeCallDouble && !r.allLose) notes.push(t("Three or more players called the same number (Caller + With), so this round counts ×2."));
  if (r.carryIn > 1 && r.multiplier > 0) notes.push(t("A double carried over from the last round: {n}.", { n: `<b>×${r.carryIn}</b>` }));
  if (r.trumpChanged) notes.push(t("A super call changed the trump, so this speed round's trump is played again."));
  const nextIsSpeed = !gameDone && !r.fixed && state.round === E.MODES[state.mode].openRounds;
  if (nextIsSpeed) notes.push(t("⚡ Speed rounds next. No auction: the trump is fixed (Sans, ♠, ♥, ♦, ♣), everyone estimates 0–13 and the highest estimate is Caller."));
  const ov = openDialog(`
    <p class="dlg-eyebrow">${t("Round {n}", { n: r.round })}${r.fixed ? ` · ${t("Speed")}` : ""} · ${roundTitle(r)}</p>
    <h2 id="dlg-title" class="${tone}">${head}</h2>
    <table class="score-table es-table"><thead><tr><th></th><th>${t("Said")}</th><th>${t("Took")}</th><th>${t("Round")}</th><th>${t("Total")}</th></tr></thead><tbody>${rows}</tbody></table>
    ${notes.map((n) => `<p class="dlg-note">${n}</p>`).join("")}
    <button class="dlg-btn" type="button" data-next autofocus>${t(gameDone ? "See final result" : "Next round")}</button>`);
  ov.querySelector("[data-next]").addEventListener("click", () => {
    closeDialog();
    if (gameDone) return showGameOver();
    state = E.apply(state, { type: "NEXT" });
    said = {};
    hintAction = null;
    shownTrick = null;
    advance();
  });
}

async function showGameOver() {
  const token = run;
  const ranks = E.finalRanks(state);
  const order = E.SEATS.slice().sort((a, b) => state.scores[b] - state.scores[a]);
  const mine = ranks.SOUTH;
  if (mine === 0) await moments.play("win", { words: t("You win!"), sub: t("You're the King! 👑") });
  if (token !== run) return;
  const head = mine === 0 ? t("You're the King! 👑") : mine === 3 ? t("You hold the Kooz ☕") : t("You finished {place}", { place: t(E.RANK_NAMES[mine]) });
  const items = order.map((s) => `<li class="${s === "SOUTH" ? "me" : ""} rank-${ranks[s]}"><span>${ranks[s] === 0 ? "👑" : ranks[s] === 3 ? "☕" : ranks[s] + 1}</span><b>${NAMES[s]}</b><small>${t(E.RANK_NAMES[ranks[s]])}</small><em>${num(state.scores[s])}</em></li>`).join("");
  const ov = openDialog(`
    <p class="dlg-eyebrow">${t("Bola complete")} · ${t(E.MODES[state.mode].label)}</p>
    <h2 id="dlg-title" class="${mine === 0 ? "good" : mine === 3 ? "bad" : ""}">${head}</h2>
    <ol class="final-list es-final">${items}</ol>
    <button class="dlg-btn" type="button" data-again autofocus>${t("Play again")}</button>`);
  ov.querySelector("[data-again]").addEventListener("click", newGame);
}

function showSheet() {
  if (!state || !el.overlay.hidden) return;
  const head = `<tr><th>#</th>${VIEW.map((s) => `<th>${NAMES[s]}</th>`).join("")}</tr>`;
  const running = Object.fromEntries(E.SEATS.map((s) => [s, 0]));
  const rows = state.results.map((r) => {
    const cells = VIEW.map((s) => {
      const p = r.players[s];
      running[s] += p.total;
      return `<td class="${p.won ? "good" : r.skipped ? "" : "bad"}"><small>${r.skipped ? "–" : `${p.taken}/${p.estimate}`}</small>${signed(p.total)}</td>`;
    }).join("");
    return `<tr><th>${r.round}<small>${r.skipped ? t("skip") : bidText(r.contract)}</small></th>${cells}</tr>`;
  }).join("") || `<tr><td colspan="5">${t("No rounds finished yet.")}</td></tr>`;
  const totals = `<tr class="tot"><th>${t("Total")}</th>${VIEW.map((s) => `<td><strong>${num(state.scores[s])}</strong></td>`).join("")}</tr>`;
  const ov = openDialog(`
    <p class="dlg-eyebrow">${t(E.MODES[state.mode].label)} · ${t("Round {n} of {total}", { n: state.round, total: E.totalRounds(state) })}</p>
    <h2 id="dlg-title">${t("Score sheet")}</h2>
    <div class="sheet-wrap"><table class="score-table es-sheet"><thead>${head}</thead><tbody>${rows}${totals}</tbody></table></div>
    <p class="dlg-note">${t("Each cell shows tricks taken / estimate, then the round's points.")}</p>
    <button class="dlg-btn" type="button" data-close>${t("Back to the table")}</button>`);
  ov.querySelector("[data-close]").addEventListener("click", closeDialog);
}

function showModePicker() {
  if (!el.overlay.hidden) return;
  const ov = openDialog(`
    <p class="dlg-eyebrow">${t("New Bola")}</p>
    <h2 id="dlg-title">${t("Choose a game length")}</h2>
    <div class="mode-grid">
      <button type="button" class="mode-btn${mode === "QUICK" ? " is-on" : ""}" data-pick="QUICK"><strong>${t("Quick Bola")}</strong><span>${t("10 rounds · 5 auction + 5 speed")}</span><small>${t("About 15 minutes")}</small></button>
      <button type="button" class="mode-btn${mode === "CLASSIC" ? " is-on" : ""}" data-pick="CLASSIC"><strong>${t("Classic Bola")}</strong><span>${t("18 rounds · 13 auction + 5 speed")}</span><small>${t("The full café game")}</small></button>
    </div>
    <button class="dlg-btn dlg-ghost" type="button" data-close>${t("Keep playing this game")}</button>`);
  ov.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", (event) => {
    mode = b.dataset.pick;
    try { localStorage.setItem(MODE_KEY, mode); } catch { /* ignore */ }
    newGame(event);
  }));
  ov.querySelector("[data-close]").addEventListener("click", closeDialog);
}

function newGame(event) {
  if (!deal) window.DATAnalytics?.startMatch(event);
  run++;
  moments.clear();
  closeDialog();
  said = {};
  hintAction = null;
  shownTrick = null;
  sel = { n: null, strain: null };
  dealtRound = 0;
  lastPlaque = "";
  state = deal ? deal.begin() : E.newGame(mode);
  advance();
}

$("[data-new]").addEventListener("click", newGame);
el.hint.addEventListener("click", onHint);
el.sheet.addEventListener("click", showSheet);
el.modeBtn.addEventListener("click", showModePicker);
document.body.dataset.game = "estimation";
if (!deal?.already()) {
  if (keep?.resume()) advance();
  else newGame();
}
