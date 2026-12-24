// Browser Egyptian Estimation: you (South) against three computer players.
import * as E from "./engine.js";

const NAMES = { SOUTH: "You", EAST: "Nadia", NORTH: "Faisal", WEST: "Omar" };
const VIEW = ["SOUTH", "EAST", "NORTH", "WEST"]; // display order, starting with you
const GLYPH = { S: "♠", H: "♥", C: "♣", D: "♦", N: "NT" };
const STRAIN_NAME = { S: "Spades", H: "Hearts", C: "Clubs", D: "Diamonds", N: "Sans" };
const RED = (s) => s === "H" || s === "D";
const FACE = new Set(["J", "Q", "K"]);
const FAST = new URLSearchParams(location.search).has("fast"); // test mode: skip the pacing delays
const SPEED = FAST ? { act: 5, play: 5, trickHold: 5, note: 5 } : { act: 750, play: 650, trickHold: 1050, note: 1300 };
const STORE = "https://play.google.com/store/apps/details?id=com.datgames.estimation&amp;utm_source=website&amp;utm_medium=web_game&amp;utm_campaign=play_estimation";
const MODE_KEY = "dat_estimation_mode";

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strainHtml = (st, cls = "") => st === "N" ? `<span class="st-sans ${cls}">Sans</span>` : `<span class="${RED(st) ? "st-red" : "st-black"} ${cls}">${GLYPH[st]}</span>`;
const bidHtml = (b) => `${b.tricks}&thinsp;${strainHtml(b.strain)}`;
const bidText = (b) => `${b.tricks} ${b.strain === "N" ? "Sans" : GLYPH[b.strain]}`;
const signed = (n) => (n > 0 ? "+" + n : n < 0 ? "−" + Math.abs(n) : "0");
const num = (n) => (n < 0 ? "−" + Math.abs(n) : String(n));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

let mode = "QUICK";
try { if (localStorage.getItem(MODE_KEY) === "CLASSIC") mode = "CLASSIC"; } catch { /* private mode */ }

const el = {
  table: $("[data-table]"), centre: $("[data-centre]"), trick: $("[data-trick]"), panel: $("[data-panel]"),
  hand: $("[data-hand]"), status: $("[data-status]"), overlay: $("[data-overlay]"), round: $("[data-round]"),
  score: $("[data-score]"), contract: $("[data-contract]"), trumpChip: $("[data-trump-chip]"),
  hint: $("[data-hint]"), sheet: $("[data-sheet]"), modeBtn: $("[data-mode]"),
  seats: Object.fromEntries(E.SEATS.map((s) => [s, $(`[data-seat="${s}"]`)])),
};

let state = null;
// Keeps the match for the next visit (assets/player.js). Raise version if the state changes shape.
const keep = window.DATPlayer?.table({
  version: 1,
  read: () => ({ state }),
  write: (saved) => { state = saved.state; mode = state.mode; },
  render: () => render(),
  label: () => `Round ${state.round} of ${E.totalRounds(state)} · You ${num(state.scores.SOUTH)}`,
});
let run = 0;
let said = {};        // per-seat speech for the current bidding phase
let hintAction = null;
let shownTrick = null;
let sel = { n: null, strain: null };
let dealtRound = 0;
let lastPlaque = "";
const seenTrick = new Set();

const inDecision = () => state && ["DASH_CALL", "AUCTION", "ANSWER_RAISE", "WITH_CHOOSE", "ESTIMATE", "FIXED_ESTIMATE"].includes(state.phase);
const myTurn = () => inDecision() && state.turn === "SOUTH";

// ── Rendering ────────────────────────────────────────────────────────────────

function cardEl(card) {
  const d = document.createElement("div");
  d.className = `pcard ${RED(card.suit) ? "red" : "black"}${FACE.has(card.rank) ? " face" : ""}`;
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", `${card.rank} of ${STRAIN_NAME[card.suit].toLowerCase()}`);
  d.innerHTML = `<span class="pc-corner">${card.rank}<i>${GLYPH[card.suit]}</i></span><span class="pc-pip" data-rank="${card.rank}">${GLYPH[card.suit]}</span>`;
  return d;
}

function render() {
  if (!state) return;
  const total = E.totalRounds(state);
  el.round.innerHTML = state.fixedTrump ? `<span class="rp-speed">⚡<span class="wide-only"> Speed</span></span> Round ${state.round}<small>/${total}</small>` : `Round ${state.round}<small>/${total}</small>`;
  el.modeBtn.textContent = mode === "QUICK" ? "Quick · 10" : "Classic · 18";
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
  return `<span class="tally ${cls}" title="Tricks taken / estimate"><b>${tk}</b>/${est}</span>`;
}

function badgesFor(s) {
  const b = [];
  const playing = ["PLAY", "ROUND_OVER", "GAME_OVER"].includes(state.phase);
  if (state.caller === s && (playing || ["ESTIMATE", "WITH_CHOOSE"].includes(state.phase))) b.push(`<i class="bdg bdg-caller" title="Caller">👑 Caller</i>`);
  else if (playing && state.withPlayers.includes(s)) b.push(`<i class="bdg bdg-with" title="Said the Caller's number">With</i>`);
  if (state.dashCallers.includes(s)) b.push(`<i class="bdg bdg-dash" title="Dash Call: promised zero tricks">Dash</i>`);
  if (playing && state.lastEstimator === s && state.risks > 0) b.push(`<i class="bdg bdg-risk" title="Last estimator takes the Risk">Risk×${state.risks}</i>`);
  if (state.voids.includes(s) && !playing) b.push(`<i class="bdg bdg-void" title="Has no cards in at least one suit">Void</i>`);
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
    else if (state.turn === s && inDecision()) text = s === "SOUTH" ? "Your turn" : "Thinking…";
    else text = s === state.first ? "Starts" : "–";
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
    const ou = done ? (est > 13 ? `<span class="ou over">Over +${est - 13}</span>` : `<span class="ou under">Under −${13 - est}</span>`) : "";
    el.contract.innerHTML = `<span class="cc-kind">${state.contract.tricks}</span><span class="cc-main">Caller <b>${NAMES[state.caller]}</b></span><span class="cc-pts">Estimates ${est}/13 ${ou}</span>`;
  }
  const trump = show ? state.contract.strain : state.fixedTrump;
  if (trump) {
    const mult = state.carry > 1 ? `<em class="mult">×${state.carry}</em>` : "";
    el.trumpChip.className = "chip-trump" + (RED(trump) ? " red" : "");
    el.trumpChip.innerHTML = trump === "N" ? `<small>Trump</small><b class="sans">Sans</b><span>No trump</span>${mult}` : `<small>Trump</small><b>${GLYPH[trump]}</b><span>${STRAIN_NAME[trump]}</span>${mult}`;
  }
}

function plaqueHtml() {
  if (state.phase === "DASH_CALL") {
    return `<div class="plaque"><small>Round ${state.round} · before the auction</small><b>Dash Call?</b><span>Promise zero tricks: +33 if Under, +25 if Over</span></div>`;
  }
  if (state.phase === "AUCTION" || state.phase === "ANSWER_RAISE") {
    if (!state.contract) return `<div class="plaque"><small>Auction</small><b>Open</b><span>Bid 4–13 tricks and a trump</span></div>`;
    return `<div class="plaque stamp"><small>Top bid · ${NAMES[state.caller]}</small><b>${bidHtml(state.contract)}</b><span>${state.contract.tricks} tricks, ${state.contract.strain === "N" ? "no trump" : STRAIN_NAME[state.contract.strain].toLowerCase() + " trump"}</span></div>`;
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
  const verdict = full ? (sum > 13 ? `<b class="ou over">Over by ${sum - 13}</b>` : `<b class="ou under">Under by ${13 - sum}</b>`) : `<span>${4 - Object.keys(state.estimates).length} to go</span>`;
  const scale = Math.max(16, sum + 1);
  return `<div class="meter" style="--scale:${scale}"><div class="m-head"><small>Estimates</small><b>${sum}</b><span>/ 13</span></div><div class="m-track">${segs.join("")}<span class="m-line" style="--at:13"></span></div><div class="m-verdict">${verdict}</div></div>`;
}

function renderCentre() {
  el.centre.replaceChildren();
  el.trick.replaceChildren();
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
  if (state.phase === "PLAY" || shownTrick) {
    const plays = shownTrick ? shownTrick.cards : state.currentTrick;
    if (!plays.length) seenTrick.clear();
    for (const p of plays) {
      const slot = document.createElement("div");
      slot.className = `trick-slot slot-${p.seat.toLowerCase()}` + (seenTrick.has(E.cardId(p.card)) ? "" : " fresh") + (shownTrick && shownTrick.winner === p.seat ? " is-winner" : "");
      seenTrick.add(E.cardId(p.card));
      slot.appendChild(cardEl(p.card));
      el.trick.appendChild(slot);
    }
  }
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
    info.innerHTML = `<b>Dash Call?</b> Promise to take <b>zero</b> tricks. Make it: <b>+33</b> if the round goes Under, <b>+25</b> if Over. Take a trick and you lose that much.`;
    row.append(
      actionButton({ type: "DASH", yes: false }, "<strong>No, play normally</strong>", "bid-btn bid-no pb-wide"),
      ...legal.filter((a) => a.yes).map((a) => actionButton(a, "<strong>Dash Call</strong><small>zero tricks</small>", "bid-btn pb-dash pb-wide")),
    );
    el.panel.append(info, row);
    return;
  }

  if (state.phase === "AUCTION" || state.phase === "ANSWER_RAISE") {
    const bids = legal.filter((a) => a.type === "BID");
    const withA = legal.find((a) => a.type === "WITH");
    const pass = legal.find((a) => a.type === "PASS");
    const top = state.contract;
    if (state.phase === "ANSWER_RAISE") info.innerHTML = `<b>${NAMES[state.caller]}</b> raised to <b>${bidHtml(top)}</b>. Join at ${top.tricks} (With), raise, or stay at your call.`;
    else if (state.finalTurn && state.caller === "SOUTH") info.innerHTML = `Everyone else is out. Keep <b>${bidHtml(top)}</b> and become Caller, or raise.`;
    else if (!top) info.innerHTML = `Open the auction: how many tricks (4–13) and which trump? Ties go to the higher trump: Sans › ♠ › ♥ › ♦ › ♣.`;
    else info.innerHTML = `Top bid <b>${bidHtml(top)}</b> by ${NAMES[state.caller]}. Raise it, go <b>With</b> (you'll also say ${top.tricks}), or pass.`;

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
      minus.setAttribute("aria-label", "Fewer tricks");
      minus.addEventListener("click", () => step(-1));
      const plus = Object.assign(document.createElement("button"), { type: "button", className: "step-btn", textContent: "+", disabled: idx === ns.length - 1 });
      plus.setAttribute("aria-label", "More tricks");
      plus.addEventListener("click", () => step(1));
      const num = document.createElement("output");
      num.className = "step-num";
      num.innerHTML = `${sel.n}<small>tricks</small>`;
      stepper.append(minus, num, plus);

      const strains = document.createElement("div");
      strains.className = "strain-row";
      for (const st of E.STRAINS) {
        const ok = okStrains(sel.n).includes(st);
        const c = Object.assign(document.createElement("button"), { type: "button", className: `strain-chip${st === sel.strain ? " is-on" : ""}${RED(st) ? " red" : ""}${hintBid && hintBid.tricks === sel.n && hintBid.strain === st ? " is-hint" : ""}`, disabled: !ok });
        c.innerHTML = st === "N" ? "<b>Sans</b>" : `<b>${GLYPH[st]}</b>`;
        c.setAttribute("aria-label", STRAIN_NAME[st]);
        c.setAttribute("aria-pressed", String(st === sel.strain));
        c.addEventListener("click", () => { sel.strain = st; renderPanel(); });
        strains.appendChild(c);
      }
      builder.append(stepper, strains);
      el.panel.append(info, builder);
    } else el.panel.append(info);

    if (pass) {
      const label = state.phase === "AUCTION" && state.finalTurn && state.caller === "SOUTH" ? `<strong>Keep ${bidHtml(top)}</strong><small>become Caller</small>` : state.phase === "ANSWER_RAISE" ? "<strong>Stay</strong><small>keep your call</small>" : "<strong>Pass</strong>";
      row.appendChild(actionButton(pass, label, "bid-btn bid-pass"));
    }
    if (withA) row.appendChild(actionButton(withA, `<strong>With ${bidHtml(top)}</strong><small>say ${top.tricks} too</small>`, "bid-btn pb-with"));
    if (bids.length) {
      const a = { type: "BID", tricks: sel.n, strain: sel.strain };
      row.appendChild(actionButton(a, `<strong>Bid ${bidHtml(a)}</strong><small>${sel.strain === "N" ? "no trump" : STRAIN_NAME[sel.strain].toLowerCase() + " trump"}</small>`, "bid-btn pb-bid"));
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
  if (fixed) info.innerHTML = `<b>Speed round</b>, trump is <b>${STRAIN_NAME[state.fixedTrump]}</b>. How many tricks will you take? The highest estimate becomes Caller.`;
  else if (state.phase === "WITH_CHOOSE") info.innerHTML = `You called ${STRAIN_NAME[state.contract.strain].toLowerCase()} earlier, so you're With. Choose ${low}–${high} tricks.`;
  else info.innerHTML = `<b>${NAMES[state.caller]}</b> is Caller with <b>${bidHtml(state.contract)}</b>. How many tricks will you take?` + (forbidden !== null && forbidden <= high ? ` You're last: <b>${forbidden}</b> would make 13, so it's blocked.` : "");
  const pm = document.createElement("div");
  pm.className = "panel-meter";
  pm.innerHTML = meterHtml(null);
  const grid = document.createElement("div");
  grid.className = "est-grid" + (high - low > 8 ? " is-wide" : "");
  for (let n = low; n <= high; n++) {
    const a = ests.find((x) => x.n === n);
    const blocked = n === forbidden;
    const withMark = !fixed && n === state.contract.tricks;
    const sub = blocked ? "makes 13" : withMark ? "= With" : "";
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

const setStatus = (t) => (el.status.innerHTML = t);

function sayFor(seat, a) {
  switch (a.type) {
    case "DASH": return a.yes ? { html: "Dash Call!", cls: "say-dash" } : { html: "No dash", cls: "say-pass" };
    case "BID": return { html: bidHtml(a), cls: "say-bid" };
    case "WITH": return { html: `With ${bidHtml(state.contract)}`, cls: "say-with" };
    case "PASS": return { html: state.phase === "AUCTION" && state.finalTurn && seat === state.caller ? "Keeps it" : state.phase === "ANSWER_RAISE" ? "Stays" : "Pass", cls: "say-pass" };
    case "EST": return { html: `Says ${a.n}`, cls: "say-est" };
    default: return null;
  }
}
function phrase(seat, a) {
  const who = NAMES[seat];
  const you = seat === "SOUTH";
  switch (a.type) {
    case "DASH": return a.yes ? `${who} ${you ? "make" : "makes"} a <b>Dash Call</b>: zero tricks.` : `${who} ${you ? "play" : "plays"} normally.`;
    case "BID": return `${who} ${you ? "bid" : "bids"} <b>${bidHtml(a)}</b>.`;
    case "WITH": return `${who} ${you ? "go" : "goes"} <b>With</b> ${bidHtml(state.contract)}.`;
    case "PASS": return `${who} ${you ? "pass" : "passes"}.`;
    case "EST": return `${who} ${you ? "say" : "says"} <b>${a.n}</b>.`;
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
      for (const [k, v] of Object.entries(state.estimates)) said[k] = { html: k === state.caller ? `Caller ${v}` : state.dashCallers.includes(k) ? "Dash 0" : `With ${v}`, cls: k === state.caller ? "say-bid" : "say-with" };
    } else if (state.phase === "AUCTION" && before.phase === "DASH_CALL") said = Object.fromEntries(state.dashCallers.map((d) => [d, { html: "Dash Call", cls: "say-dash" }]));
  }
  hintAction = null;
}

async function advance() {
  const token = ++run;
  while (state && token === run) {
    render();
    keep?.save();
    if (state.phase === "ROUND_OVER" || state.phase === "GAME_OVER") { showRoundOver(); return; }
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
        setStatus(state.currentTrick.length === 0 ? "Your lead. Play any card." : "Your turn. Follow suit if you can.");
        render();
        return;
      }
      setStatus(`${NAMES[state.turn]} is thinking…`);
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
    case "DASH_CALL": return "Your call: Dash Call, or play normally?";
    case "AUCTION": return state.finalTurn && state.caller === "SOUTH" ? "Keep your bid, or raise?" : "Your bid.";
    case "ANSWER_RAISE": return "Answer the raise.";
    default: return "Your estimate.";
  }
}

async function announcePlay(token) {
  const est = E.estimateTotal(state);
  const ou = est > 13 ? `Over by ${est - 13}` : `Under by ${13 - est}`;
  const risk = state.risks > 0 ? ` ${NAMES[state.lastEstimator]} ${state.lastEstimator === "SOUTH" ? "take" : "takes"} Risk ×${state.risks}.` : "";
  setStatus(`<b>${ou}</b>.${risk} ${NAMES[state.caller]} ${state.caller === "SOUTH" ? "lead" : "leads"}.`);
  said = {};
  el.table.classList.add("verdict-" + (est > 13 ? "over" : "under"));
  await sleep(SPEED.note);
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
    const note = tk === est ? " Exactly on target." : tk === est + 1 ? " One too many!" : "";
    setStatus(`${NAMES[w]} ${w === "SOUTH" ? "take" : "takes"} the trick (${tk}/${est}).${note}`);
    await sleep(SPEED.trickHold);
    if (token !== run) return;
    shownTrick = null;
  } else render();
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
  if (r.skipped) return "Round skipped";
  const c = r.contract;
  return `${bidText(c)} · ${r.over ? `Over by ${r.estimateTotal - 13}` : `Under by ${13 - r.estimateTotal}`}`;
}

function showRoundOver() {
  const r = state.results.at(-1);
  const gameDone = state.phase === "GAME_OVER";
  const me = r.players.SOUTH;
  window.DATAnalytics?.roundFinish({ round_number: state.results.length, result: me.won ? "won" : "lost" });
  if (gameDone) window.DATAnalytics?.finishMatch({ result: E.finalRanks(state).SOUTH === 0 ? "won" : "lost" });
  let head;
  let tone;
  if (r.skipped) { head = "Round skipped"; tone = ""; }
  else if (me.won) { head = me.dash ? "Dash Call made! 🎯" : r.players.SOUTH.lines.some((l) => l.kind === "ONLY_WINNER") ? "Only winner! 🎯" : "Exactly right! 🎯"; tone = "good"; }
  else { head = me.taken > me.estimate ? `${me.taken - me.estimate} too many` : `${me.estimate - me.taken} short`; tone = "bad"; }
  const rows = VIEW.map((s, i) => {
    const p = r.players[s];
    const role = p.caller ? "👑" : p.dash ? "<em class=\"r-dash\">Dash</em>" : p.with ? "<em class=\"r-with\">With</em>" : "";
    const lines = p.lines.map((l) => `${E.LINE_LABEL[l.kind]} ${signed(l.points)}`).join(" · ");
    return `<tr class="${s === "SOUTH" ? "me" : ""} rr" style="--i:${i}"><th>${NAMES[s]} ${role}${lines ? `<small>${lines}</small>` : ""}</th><td>${r.skipped ? "–" : p.estimate}</td><td class="${p.won ? "good" : r.skipped ? "" : "bad"}">${r.skipped ? "–" : p.taken}</td><td class="${p.total > 0 ? "good" : p.total < 0 ? "bad" : ""}">${signed(p.total)}</td><td><strong>${num(state.scores[s])}</strong></td></tr>`;
  }).join("");
  const notes = [];
  if (r.skipped) notes.push("Nobody made a bid (or all four Dash Called), so this round doesn't count. The next round is worth <b>double</b>.");
  if (r.allLose) notes.push("💥 <b>All four missed.</b> Nobody scores this round, and the next round is worth <b>double</b>.");
  if (r.threeCallDouble && !r.allLose) notes.push("Three or more players called the same number (Caller + With), so this round counts <b>×2</b>.");
  if (r.carryIn > 1 && r.multiplier > 0) notes.push(`A double carried over from the last round: <b>×${r.carryIn}</b>.`);
  if (r.trumpChanged) notes.push("A super call changed the trump, so this speed round's trump is played again.");
  const nextIsSpeed = !gameDone && !r.fixed && state.round === E.MODES[state.mode].openRounds;
  if (nextIsSpeed) notes.push("⚡ <b>Speed rounds next.</b> No auction: the trump is fixed (Sans, ♠, ♥, ♦, ♣), everyone estimates 0–13 and the highest estimate is Caller.");
  const ov = openDialog(`
    <p class="dlg-eyebrow">Round ${r.round}${r.fixed ? " · speed" : ""} · ${roundTitle(r)}</p>
    <h2 id="dlg-title" class="${tone}">${head}</h2>
    <table class="score-table es-table"><thead><tr><th></th><th>Said</th><th>Took</th><th>Round</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>
    ${notes.map((n) => `<p class="dlg-note">${n}</p>`).join("")}
    <button class="dlg-btn" type="button" data-next autofocus>${gameDone ? "See final result" : "Next round"}</button>`);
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

function showGameOver() {
  const ranks = E.finalRanks(state);
  const order = E.SEATS.slice().sort((a, b) => state.scores[b] - state.scores[a]);
  const mine = ranks.SOUTH;
  const head = mine === 0 ? "You're the King! 👑" : mine === 3 ? "You hold the Kooz ☕" : `You finished ${E.RANK_NAMES[mine]}`;
  const items = order.map((s) => `<li class="${s === "SOUTH" ? "me" : ""} rank-${ranks[s]}"><span>${ranks[s] === 0 ? "👑" : ranks[s] === 3 ? "☕" : ranks[s] + 1}</span><b>${NAMES[s]}</b><small>${E.RANK_NAMES[ranks[s]]}</small><em>${num(state.scores[s])}</em></li>`).join("");
  const ov = openDialog(`
    <p class="dlg-eyebrow">Bola complete · ${E.MODES[state.mode].label}</p>
    <h2 id="dlg-title" class="${mine === 0 ? "good" : mine === 3 ? "bad" : ""}">${head}</h2>
    <ol class="final-list es-final">${items}</ol>
    <button class="dlg-btn" type="button" data-again autofocus>Play again</button>
    <div class="dlg-promo">
      <p><strong>Like it? Get the full game.</strong> Arabic and Franco, super calls, nine lessons, a Bola score calculator, stats and trophies.</p>
      <div class="store-row">
        <a class="store-btn" href="${STORE}&amp;utm_content=match_over" rel="noopener"><svg aria-hidden="true"><use href="#i-play"/></svg><span><small>Get it on</small>Google Play</span></a>
        <span class="store-btn is-soon"><svg aria-hidden="true"><use href="#i-apple"/></svg><span><small>iPhone</small>Coming soon</span></span>
      </div>
    </div>`);
  if (mine === 0 && !FAST) confetti();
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
    return `<tr><th>${r.round}<small>${r.skipped ? "skip" : bidText(r.contract)}</small></th>${cells}</tr>`;
  }).join("") || `<tr><td colspan="5">No rounds finished yet.</td></tr>`;
  const totals = `<tr class="tot"><th>Total</th>${VIEW.map((s) => `<td><strong>${num(state.scores[s])}</strong></td>`).join("")}</tr>`;
  const ov = openDialog(`
    <p class="dlg-eyebrow">${E.MODES[state.mode].label} · round ${state.round} of ${E.totalRounds(state)}</p>
    <h2 id="dlg-title">Score sheet</h2>
    <div class="sheet-wrap"><table class="score-table es-sheet"><thead>${head}</thead><tbody>${rows}${totals}</tbody></table></div>
    <p class="dlg-note">Each cell shows tricks taken / estimate, then the round's points.</p>
    <button class="dlg-btn" type="button" data-close>Back to the table</button>`);
  ov.querySelector("[data-close]").addEventListener("click", closeDialog);
}

function showModePicker() {
  if (!el.overlay.hidden) return;
  const ov = openDialog(`
    <p class="dlg-eyebrow">New Bola</p>
    <h2 id="dlg-title">Choose a game length</h2>
    <div class="mode-grid">
      <button type="button" class="mode-btn${mode === "QUICK" ? " is-on" : ""}" data-pick="QUICK"><strong>Quick Bola</strong><span>10 rounds · 5 auction + 5 speed</span><small>About 15 minutes</small></button>
      <button type="button" class="mode-btn${mode === "CLASSIC" ? " is-on" : ""}" data-pick="CLASSIC"><strong>Classic Bola</strong><span>18 rounds · 13 auction + 5 speed</span><small>The full café game</small></button>
    </div>
    <button class="dlg-btn dlg-ghost" type="button" data-close>Keep playing this game</button>`);
  ov.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", (event) => {
    mode = b.dataset.pick;
    try { localStorage.setItem(MODE_KEY, mode); } catch { /* ignore */ }
    newGame(event);
  }));
  ov.querySelector("[data-close]").addEventListener("click", closeDialog);
}

function confetti() {
  const box = document.createElement("div");
  box.className = "confetti";
  box.setAttribute("aria-hidden", "true");
  const colors = ["#D4AF37", "#f1d27a", "#3fb8b0", "#e2566a", "#fff"];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement("i");
    p.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${Math.random() * 0.8}s;animation-duration:${2.2 + Math.random() * 1.6}s;transform:rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 4500);
}

function newGame(event) {
  window.DATAnalytics?.startMatch(event);
  run++;
  closeDialog();
  said = {};
  hintAction = null;
  shownTrick = null;
  sel = { n: null, strain: null };
  dealtRound = 0;
  lastPlaque = "";
  state = E.newGame(mode);
  advance();
}

$("[data-new]").addEventListener("click", newGame);
el.hint.addEventListener("click", onHint);
el.sheet.addEventListener("click", showSheet);
el.modeBtn.addEventListener("click", showModePicker);
document.body.dataset.game = "estimation";
if (keep?.resume()) advance();
else newGame();
