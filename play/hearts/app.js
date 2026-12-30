import * as E from "./engine.js";
import { createTrick, leader } from "../trick.js";
import { createMoments, trickWinners } from "../moments.js";

// The same page script runs Hearts and Bray; <html data-game="bray"> picks the Bray rules.
const GAME = document.documentElement.dataset.game === "bray"
  ? {
      rules: E.BRAY,
      play: "com.datgames.bray",
      ios: "1607650705",
      campaign: "play_bray",
    }
  : {
      rules: E.HEARTS,
      play: "com.datgames.hearts",
      ios: "1620761646",
      campaign: "play_hearts",
    };
const NAMES = { SOUTH: "You", WEST: "William", NORTH: "Arthur", EAST: "Emma" };
const GLYPH = { S: "♠", H: "♥", C: "♣", D: "♦" };
const SUIT_NAME = { S: "Spades", H: "Hearts", C: "Clubs", D: "Diamonds" };
const DIR_TEXT = { LEFT: "to the left", RIGHT: "to the right", ACROSS: "across to your partner seat", HOLD: "" };
const FAST = new URLSearchParams(location.search).has("fast"); // test mode: skip the pacing delays
const SPEED = FAST ? { play: 5, trickHold: 5 } : { play: 700, trickHold: 800 };

const $ = (sel) => document.querySelector(sel);
const el = {
  score: $("[data-score]"),
  round: $("[data-round]"),
  hand: $("[data-hand]"),
  trick: $("[data-trick]"),
  passPanel: $("[data-pass]"),
  passInfo: $("[data-pass-info]"),
  passBtn: $("[data-pass-btn]"),
  dirChip: $("[data-dir]"),
  brokenChip: $("[data-broken]"),
  status: $("[data-status]"),
  overlay: $("[data-overlay]"),
  hint: $("[data-hint]"),
  seats: Object.fromEntries(E.POSITIONS.map((s) => [s, $(`[data-seat="${s}"]`)])),
};

let state = null;
// Keeps the match for the next visit (assets/player.js). Raise version if the state changes shape.
const keep = window.DATPlayer?.table({
  version: 1,
  read: () => ({ state }),
  write: (saved) => { state = saved.state; },
  render: () => render(),
  label: () => `Deal ${state.dealNumber} · You ${state.matchScores.SOUTH} points`,
});
let bot = E.createBot();
let run = 0;
let selected = []; // cards chosen to pass
let hintCards = []; // highlighted by the Hint button
let shownTrick = null;
const trick = createTrick(el.trick, cardEl); // the cards on the table and how they move
const moments = createMoments(); // hearts broken, trump shown, bids made, the win
const sleep = (ms) => new Promise((r) => setTimeout(r, window.DATTable?.wait(ms) ?? ms));
const isRed = (c) => c.suit === "H" || c.suit === "D";
const FACE = new Set(["J", "Q", "K"]);
const has = (list, c) => list.some((x) => E.sameCard(x, c));

function cardEl(card) {
  const d = document.createElement("div");
  d.className = `pcard ${isRed(card) ? "red" : "black"}${FACE.has(card.rank) ? " face" : ""}`;
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", `${card.rank} of ${SUIT_NAME[card.suit].toLowerCase()}`);
  d.innerHTML = `<span class="pc-corner">${card.rank}<i>${GLYPH[card.suit]}</i></span><span class="pc-pip" data-rank="${card.rank}">${GLYPH[card.suit]}</span><span class="pc-corner pc-br">${card.rank}<i>${GLYPH[card.suit]}</i></span>`;
  return d;
}

function dealPoints(seat) {
  return state.completedTricks.reduce((n, t) => {
    const lead = t[0].card.suit;
    const w = t.filter((p) => p.card.suit === lead).reduce((b, p) => (E.RANKS.indexOf(p.card.rank) > E.RANKS.indexOf(b.card.rank) ? p : b));
    return w.position === seat ? n + t.reduce((m, p) => m + E.penalty(p.card, state.rules), 0) : n;
  }, 0);
}

function render() {
  if (!state) return;
  el.score.innerHTML = `<span>You <b>${state.matchScores.SOUTH}</b></span><small>lowest wins · game to ${state.rules.target}</small>`;
  el.round.textContent = `Deal ${state.dealNumber}`;

  const playing = state.phase === "PLAYING";
  for (const s of E.POSITIONS) {
    const seat = el.seats[s];
    seat.querySelector("[data-name]").textContent = NAMES[s] + (s === "SOUTH" ? "" : "");
    const dp = state.phase === "PASSING" || state.phase === "PASS_EXCHANGE" ? 0 : dealPoints(s);
    seat.querySelector("[data-call]").textContent = `${dp} pts · total ${state.matchScores[s]}`;
    seat.classList.toggle("is-turn", playing && state.turn === s && !shownTrick);
    seat.classList.toggle("is-winner", !!shownTrick && shownTrick.winner === s);
  }

  if (state.rules.freeLead) {
    el.dirChip.textContent = `${NAMES[E.POSITIONS[(state.dealNumber - 1) % 4]]} leads this deal`;
    el.brokenChip.className = "chip-trump red";
    el.brokenChip.innerHTML = `<b>♥</b> Any card may be led`;
  } else {
    el.dirChip.textContent = state.passDirection === "HOLD" ? "No passing this deal" : `Pass ${state.passDirection.toLowerCase()}`;
    el.brokenChip.className = "chip-trump " + (state.heartsBroken ? "red" : "");
    el.brokenChip.innerHTML = state.heartsBroken ? `<b>♥</b> Hearts broken` : `<b>♥</b> Hearts not broken`;
  }

  // Hand
  el.hand.replaceChildren();
  const passing = state.phase === "PASSING";
  const legal = playing && state.turn === "SOUTH" && !shownTrick ? E.legalMoves(state, "SOUTH") : [];
  const received = !state.completedTricks.length && state.received.SOUTH ? state.received.SOUTH : [];
  state.hands.SOUTH.forEach((c) => {
    const isLegal = has(legal, c);
    const b = document.createElement("button");
    b.type = "button";
    b.className =
      "hand-card" +
      (isLegal ? " is-legal" : "") +
      (passing ? " is-pickable" : "") +
      (passing && has(selected, c) ? " is-selected" : "") +
      (has(hintCards, c) ? " is-hint" : "") +
      (has(received, c) ? " is-new" : "");
    b.disabled = !(isLegal || passing);
    b.appendChild(cardEl(c));
    b.addEventListener("click", () => (passing ? togglePass(c) : onPlay(c)));
    el.hand.appendChild(b);
  });

  // Trick
  const plays = (shownTrick ? shownTrick.plays : state.currentTrick).map((p) => ({ seat: p.position, card: p.card }));
  trick.show(plays, shownTrick ? shownTrick.winner : leader(plays));
  moments.dread(plays.find((p) => isQueen(p.card))?.card, wantHer());

  // Pass panel
  el.passPanel.hidden = !passing;
  if (passing) {
    el.passInfo.textContent = `Choose 3 cards to pass ${DIR_TEXT[state.passDirection]} (${selected.length}/3)`;
    el.passBtn.disabled = selected.length !== 3;
  }

  el.hint.disabled = !(passing || legal.length);
}

const setStatus = (t) => (el.status.textContent = t);

function togglePass(c) {
  if (state.phase !== "PASSING") return;
  hintCards = [];
  if (has(selected, c)) selected = selected.filter((x) => !E.sameCard(x, c));
  else if (selected.length < 3) selected = [...selected, c];
  render();
}

function confirmPass() {
  if (state.phase !== "PASSING" || selected.length !== 3) return;
  state = E.selectPass(state, "SOUTH", selected);
  for (const p of E.POSITIONS) if (p !== "SOUTH") state = E.selectPass(state, p, bot.choosePass(state, p));
  selected = [];
  hintCards = [];
  state = E.finishPassExchange(state);
  advance();
}

async function advance() {
  const token = run;
  while (state && token === run) {
    render();
    keep?.save();
    if (state.phase === "PASSING") {
      setStatus(`Select 3 cards to pass ${DIR_TEXT[state.passDirection]}, then tap Pass cards.`);
      return;
    }
    if (state.phase === "PLAYING") {
      if (state.turn === "SOUTH") {
        const first = state.completedTricks.length === 0;
        const got = !state.completedTricks.length && state.received.SOUTH && state.currentTrick.length === 0 && state.passDirection !== "HOLD";
        setStatus(
          first && state.currentTrick.length === 0
            ? GAME.rules.freeLead
              ? "You lead the first trick. Any card is fine."
              : "You hold the 2♣, so you lead it."
            : state.currentTrick.length === 0
              ? "Your lead."
              : "Your turn. Glowing cards are legal plays.",
        );
        void got;
        return;
      }
      setStatus(`${NAMES[state.turn]} is thinking…`);
      await sleep(SPEED.play);
      if (token !== run) return;
      await playCard(state.turn, bot.chooseCard(state, state.turn), token);
      if (token !== run) return;
    } else {
      await dealMoment();
      if (token === run) showDealOver();
      return;
    }
  }
}

async function playCard(seat, c, token) {
  const before = state.completedTricks.length;
  const wasBroken = state.heartsBroken;
  state = E.play(state, seat, c);
  if (seat === "SOUTH") window.DATAnalytics?.cardPlayed();
  hintCards = [];
  let sign;
  if (!wasBroken && state.heartsBroken && !state.rules.freeLead) {
    render();
    setStatus("Hearts are broken.");
    sign = moments.sign({ look: "heart", words: "Hearts broken", sub: "Hearts can be led now", place: "under", delay: 330, hold: 1000 });
  }
  if (state.completedTricks.length > before) {
    shownTrick = { plays: state.lastCompletedTrick, winner: state.lastTrickWinner };
    render();
    const pts = state.lastCompletedTrick.reduce((n, p) => n + E.penalty(p.card, state.rules), 0);
    setStatus(`${NAMES[state.lastTrickWinner]} takes the trick${pts ? ` and ${pts} point${pts > 1 ? "s" : ""}` : ""}.`);
    const winner = shownTrick.winner, gold = wantHer();
    const queen = shownTrick.plays.some((p) => isQueen(p.card));
    const paid = moments.points({
      plays: shownTrick.plays, winner, gold,
      worth: (p) => (isQueen(p.card) ? { points: state.rules.queenOfSpadesValue, kind: "queen" } : p.card.suit === "H" && { points: 1, kind: "heart" }),
    });
    await Promise.all([sleep(SPEED.trickHold * (queen ? 1.2 : 1)), sign]);
    if (token !== run) return;
    moments.dread(null);
    await trick.collect(winner);
    if (token !== run) return;
    const flown = paid?.fly();
    if (queen && flown) {
      await flown;
      moments.hit(winner, gold);
    }
    if (token !== run) return;
    shownTrick = null;
  } else if (state.turn !== "SOUTH") await sign;
}

const isQueen = (c) => c.suit === "S" && c.rank === "Q";
/** You are on the way to the moon: every point so far is yours, with six hearts or more. Then she is welcome. */
function wantHer() {
  if (!state.rules.moonEnabled) return false;
  const paid = state.completedTricks.filter((x) => x.some((p) => E.penalty(p.card, state.rules)));
  return paid.flat().filter((p) => p.card.suit === "H").length >= 6 && trickWinners(paid).every((x) => x.seat === "SOUTH");
}

/** The best thing you did in this deal, if there is one. */
function dealMoment() {
  const r = state.dealResult;
  const others = E.POSITIONS.filter((p) => p !== "SOUTH");
  const scored = state.completedTricks.flat().map((p) => p.card).filter((c) => E.penalty(c, state.rules));
  const sorted = scored.sort((a, b) => E.RANKS.indexOf(b.rank) - E.RANKS.indexOf(a.rank));
  if (r.moonShooter === "SOUTH") return moments.play("moon", { cards: sorted, others, cost: E.MOON, words: "You shot the moon!", sub: `Everyone else takes ${E.MOON}` });
  if (r.moonShooter) return;
  if (r.zeroTrickPlayers.includes("SOUTH")) return moments.play("zero", { words: "Not one trick!", sub: `${state.rules.zeroTrickBonus} points`.replace("-", "−") });
  const nearly = state.rules.moonEnabled && others.find((p) => r.rawPoints[p] === E.MOON - 1);
  if (nearly && r.rawPoints.SOUTH === 1) {
    const taken = state.completedTricks.find((x, i) => trickWinners(state.completedTricks)[i].seat === "SOUTH" && x.some((p) => p.card.suit === "H")).find((p) => p.card.suit === "H").card;
    return moments.play("eclipse", { seat: nearly, count: `${E.MOON - 1} of ${E.MOON}`, card: taken, words: "Moon stopped!", sub: `One heart kept ${NAMES[nearly]} from it` });
  }
  if (r.dealScores.SOUTH === 0) return moments.play("clean", { words: "Clean deal!" });
}

async function onPlay(c) {
  if (!(state.phase === "PLAYING" && state.turn === "SOUTH") || shownTrick) return;
  if (!E.isLegal(state, "SOUTH", c)) return;
  const token = run;
  await playCard("SOUTH", c, token);
  if (token === run) advance();
}

function onHint() {
  if (state.phase === "PASSING") {
    hintCards = bot.choosePass(state, "SOUTH");
    selected = hintCards.slice();
  } else if (state.phase === "PLAYING" && state.turn === "SOUTH") {
    hintCards = [bot.chooseCard(state, "SOUTH", { deterministic: true })];
  }
  render();
}

// ── Overlays ────────────────────────────────────────────────────────────────

function ranking() {
  return E.POSITIONS.slice().sort((a, b) => state.matchScores[a] - state.matchScores[b]);
}

function showDealOver() {
  const r = state.dealResult;
  const matchDone = state.phase === "MATCH_OVER";
  window.DATAnalytics?.roundFinish({ round_number: state.dealNumber, result: r.dealScores.SOUTH <= 0 ? "clean" : "points_taken" });
  if (matchDone) window.DATAnalytics?.finishMatch({ result: ranking()[0] === "SOUTH" ? "won" : "lost" });
  const low = Math.min(...E.POSITIONS.map((p) => state.matchScores[p]));
  const rows = [...E.POSITIONS]
    .sort((a, b) => state.matchScores[a] - state.matchScores[b])
    .map(
      (p) =>
        `<tr class="${p === "SOUTH" ? "me" : ""}"><th>${NAMES[p]}</th><td class="${r.dealScores[p] === 0 ? "good" : r.dealScores[p] >= 13 ? "bad" : ""}">${r.dealScores[p] > 0 ? "+" : ""}${r.dealScores[p]}</td><td><strong>${state.matchScores[p]}</strong>${state.matchScores[p] === low ? " ★" : ""}</td></tr>`,
    )
    .join("");
  const moon = r.moonShooter
    ? `<p class="dlg-note moon">🌙 <b>${r.moonShooter === "SOUTH" ? "You shot" : NAMES[r.moonShooter] + " shot"} the moon!</b> ${r.moonShooter === "SOUTH" ? "Everyone else takes" : "You and the others take"} 26.</p>`
    : "";
  const zero = r.zeroTrickPlayers.length
    ? `<p class="dlg-note moon">🧤 <b>${r.zeroTrickPlayers.map((p) => NAMES[p]).join(", ")}</b> took no tricks: ${r.zeroTrickPlayers.includes("SOUTH") && r.zeroTrickPlayers.length === 1 ? "a" : "each a"} <b>${GAME.rules.zeroTrickBonus}</b> bonus.</p>`
    : "";
  const title = r.moonShooter === "SOUTH" ? "You shot the moon!" : r.zeroTrickPlayers.includes("SOUTH") ? "No tricks: −12 bonus!" : r.dealScores.SOUTH === 0 ? "A clean deal!" : `You took ${r.dealScores.SOUTH} point${r.dealScores.SOUTH === 1 ? "" : "s"}`;
  el.overlay.hidden = false;
  el.overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <p class="dlg-eyebrow">Deal ${state.dealNumber} of the match</p>
      <h2 id="dlg-title" class="${r.dealScores.SOUTH <= 5 ? "good" : "bad"}">${title}</h2>
      <table class="score-table">
        <thead><tr><th></th><th>This deal</th><th>Total</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${moon}${zero}
      <p class="dlg-note">Lowest total wins. The game ends when someone reaches ${state.rules.target}.</p>
      <button class="dlg-btn" type="button" data-next autofocus>${matchDone ? "See final result" : "Next deal"}</button>
    </div>`;
  el.overlay.querySelector("[data-next]").addEventListener("click", () => {
    el.overlay.hidden = true;
    if (matchDone) return showMatchOver();
    state = E.nextDeal(state);
    selected = [];
    hintCards = [];
    advance();
  });
}

async function showMatchOver() {
  const token = run;
  const order = ranking();
  const place = order.indexOf("SOUTH") + 1;
  const won = order[0] === "SOUTH";
  window.DATAnalytics?.finishMatch({ result: won ? 'won' : 'lost' });
  if (won) await moments.play("win", { words: "You win!", sub: `Lowest score: ${state.matchScores.SOUTH}` });
  if (token !== run) return;
  const list = order
    .map((s, i) => `<li class="${s === "SOUTH" ? "me" : ""}"><span>${i + 1}</span><strong>${NAMES[s]}</strong><em>${state.matchScores[s]}</em></li>`)
    .join("");
  el.overlay.hidden = false;
  el.overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <p class="dlg-eyebrow">Match complete</p>
      <h2 id="dlg-title" class="${won ? "good" : "bad"}">${won ? "You won the match! 🏆" : `You finished ${place}${["st", "nd", "rd", "th"][Math.min(place, 4) - 1]}`}</h2>
      <ol class="final-list">${list}</ol>
      <button class="dlg-btn" type="button" data-again autofocus>Play again</button>
    </div>`;
  el.overlay.querySelector("[data-again]").addEventListener("click", newMatch);
}

function newMatch(event) {
  window.DATAnalytics?.startMatch(event);
  run++;
  moments.clear();
  el.overlay.hidden = true;
  selected = [];
  hintCards = [];
  shownTrick = null;
  bot = E.createBot();
  state = E.newDeal(1, undefined, Math.random, GAME.rules);
  advance();
}

$("[data-new]").addEventListener("click", newMatch);
el.hint.addEventListener("click", onHint);
el.passBtn.addEventListener("click", confirmPass);
if (keep?.resume()) advance();
else newMatch();
