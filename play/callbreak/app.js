import * as E from "./engine.js";
import { createTrick, leader } from "../trick.js";
import { createMoments, trickWinners } from "../moments.js";
import * as Rules from "./deal.js";
import { openDeal } from "../deal.js";
import { t } from "../text.js";

const NAMES = { SOUTH: t("You"), EAST: t("Emma"), NORTH: t("Arthur"), WEST: t("William") };
const SUIT_NAME = { S: t("Spades"), H: t("Hearts"), C: t("Clubs"), D: t("Diamonds") };
/** What happened at a seat, said to you or about someone else. */
const say = (seat, you, other, vars) => t(seat === "SOUTH" ? you : other, { name: NAMES[seat], ...vars });
const GLYPH = { S: "♠", H: "♥", C: "♣", D: "♦" };
const FAST = new URLSearchParams(location.search).has("fast"); // test mode: skip the pacing delays
const SPEED = FAST ? { bid: 5, play: 5, trickHold: 5 } : { bid: 650, play: 750, trickHold: 800 };

const $ = (sel) => document.querySelector(sel);
const el = {
  deal: $("[data-deal]"),
  hand: $("[data-hand]"),
  trick: $("[data-trick]"),
  bid: $("[data-bid]"),
  bidButtons: $("[data-bid-buttons]"),
  status: $("[data-status]"),
  overlay: $("[data-overlay]"),
  hint: $("[data-hint]"),
  seats: Object.fromEntries(E.SEATS.map((s) => [s, $(`[data-seat="${s}"]`)])),
};

const deal = openDeal(Rules); // today's deal, or null for a normal match
let state = null;
// Keeps the match for the next visit (assets/player.js). Raise version if the state changes shape.
const keep = window.DATPlayer?.table({
  version: 1,
  read: () => ({ state }),
  write: (saved) => { state = saved.state; },
  render: () => render(),
  label: () => t("Deal {n} of {total} · You {score}", { n: state.gameNumber, total: state.totalGames, score: state.matchScores.SOUTH.toFixed(1) }),
  ...deal?.keep,
});
let run = 0; // bumps on "new match" so stale timers stop
let hintCard = null;
let hintBid = null;
let shownTrick = null; // { plays, winner } while a finished trick is on display
const trick = createTrick(el.trick, cardEl); // the cards on the table and how they move
const moments = createMoments(); // hearts broken, trump shown, bids made, the win
const sleep = (ms) => new Promise((r) => setTimeout(r, window.DATTable?.wait(ms) ?? ms));
const isRed = (c) => c.suit === "H" || c.suit === "D";
const FACE = new Set(["J", "Q", "K"]);

function cardEl(card, extra = "") {
  const d = document.createElement("div");
  d.className = `pcard ${isRed(card) ? "red" : "black"}${FACE.has(card.rank) ? " face" : ""} ${extra}`.trim();
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", t("{rank} of {suit}", { rank: card.rank, suit: SUIT_NAME[card.suit].toLowerCase() }));
  d.innerHTML = `<span class="pc-corner">${card.rank}<i>${GLYPH[card.suit]}</i></span><span class="pc-pip" data-rank="${card.rank}">${GLYPH[card.suit]}</span><span class="pc-corner pc-br">${card.rank}<i>${GLYPH[card.suit]}</i></span>`;
  return d;
}

function render() {
  if (!state) return;
  el.deal.textContent = t("Deal {n} of {total}", { n: Math.min(state.gameNumber, state.totalGames), total: state.totalGames });

  for (const s of E.SEATS) {
    const seat = el.seats[s];
    const bid = state.bids[s];
    const won = state.tricksWon[s];
    seat.querySelector("[data-name]").textContent = NAMES[s];
    seat.querySelector("[data-score]").textContent = state.matchScores[s].toFixed(1);
    seat.querySelector("[data-call]").textContent = bid ? `${won}/${bid}` : "–";
    seat.classList.toggle("is-turn", state.turn === s && (state.phase === "BIDDING" || state.phase === "PLAYING") && !shownTrick);
    seat.classList.toggle("is-winner", !!shownTrick && shownTrick.winner === s);
  }

  // Your hand
  el.hand.replaceChildren();
  const legal = state.phase === "PLAYING" && state.turn === "SOUTH" && !shownTrick ? E.legalMoves(state, "SOUTH") : [];
  state.hands.SOUTH.forEach((card) => {
    const isLegal = legal.some((c) => E.sameCard(c, card));
    const b = document.createElement("button");
    b.type = "button";
    b.className = "hand-card" + (isLegal ? " is-legal" : "") + (hintCard && E.sameCard(hintCard, card) ? " is-hint" : "");
    b.disabled = !isLegal;
    b.appendChild(cardEl(card));
    b.addEventListener("click", () => onPlay(card));
    el.hand.appendChild(b);
  });

  // Trick in the middle
  const plays = (shownTrick ? shownTrick.plays : state.currentTrick).map((p) => ({ seat: p.player, card: p.card }));
  trick.show(plays, shownTrick ? shownTrick.winner : leader(plays, "S"));

  // Bidding panel
  const bidding = state.phase === "BIDDING" && state.turn === "SOUTH";
  el.bid.hidden = !bidding;
  if (bidding && !el.bidButtons.children.length) {
    for (let n = E.MIN_BID; n <= E.MAX_BID; n++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "bid-btn";
      b.textContent = n;
      b.dataset.bid = n;
      b.addEventListener("click", () => onBid(n));
      el.bidButtons.appendChild(b);
    }
  }
  if (!bidding) el.bidButtons.replaceChildren();
  el.bidButtons.querySelectorAll(".bid-btn").forEach((b) => b.classList.toggle("is-hint", hintBid === Number(b.dataset.bid)));

  el.hint.disabled = !(bidding || legal.length);
}

function setStatus(text) {
  el.status.textContent = text;
}

async function advance() {
  const token = run;
  while (state && token === run) {
    render();
    keep?.save();
    if (state.phase === "BIDDING") {
      const call = state.turn === "SOUTH" && deal?.asked(Rules.choices(state));
      if (call) {
        state = E.applyBid(state, "SOUTH", Number(call));
        continue;
      }
      if (state.turn === "SOUTH") {
        setStatus(t("How many tricks will you win? Pick your call."));
        return;
      }
      setStatus(t("{name} is calling…", { name: NAMES[state.turn] }));
      await sleep(SPEED.bid);
      if (token !== run) return;
      state = E.applyBid(state, state.turn, E.chooseBid(state, state.turn));
    } else if (state.phase === "PLAYING") {
      if (state.turn === "SOUTH") {
        const lead = state.currentTrick.length === 0;
        setStatus(t(lead ? "Your lead. Play any card." : "Your turn. Glowing cards are legal plays."));
        return;
      }
      setStatus(t("{name} is thinking…", { name: NAMES[state.turn] }));
      await sleep(SPEED.play);
      if (token !== run) return;
      await playCard(state.turn, E.chooseCard(state, state.turn, deal?.luck(state)), token);
      if (token !== run) return;
    } else if (state.phase === "ROUND_OVER") {
      await dealMoment();
      if (token !== run) return;
      if (deal) deal.finish(state);
      else showRoundOver();
      return;
    } else if (deal) {
      deal.finish(state);
      return;
    } else {
      showMatchOver();
      return;
    }
  }
}

async function playCard(seat, card, token) {
  const before = state.completedTricks.length;
  state = E.play(state, seat, card);
  if (seat === "SOUTH") window.DATAnalytics?.cardPlayed();
  hintCard = null;
  if (state.completedTricks.length > before) {
    const plays = state.lastCompletedTrick;
    const lead = plays[0].card.suit;
    const winner = plays.reduce((b, p) => (rank(p.card, lead) > rank(b.card, lead) ? p : b)).player;
    shownTrick = { plays, winner };
    render();
    setStatus(say(winner, "You take the trick.", "{name} takes the trick."));
    await sleep(SPEED.trickHold);
    if (token === run) await trick.collect(shownTrick.winner);
    if (token !== run) return;
    shownTrick = null;
    if (winner === "SOUTH" && state.phase === "PLAYING" && state.tricksWon.SOUTH === state.bids.SOUTH) moments.play("flourish");
  }
}

/** The best thing you did in this deal, if there is one. */
function dealMoment() {
  const r = state.roundResult, bid = r.bids.SOUTH, won = r.tricksWon.SOUTH;
  const tricks = trickWinners(state.completedTricks, "S"), last = tricks.slice(-4);
  const cards = tricks.filter((x) => x.seat === "SOUTH").map((x) => x.card);
  const calls = state.roundResults;
  if (won < bid) return;
  if (won === 13) return moments.play("sweep", { cards, words: t("Every trick!"), sub: t("{n} of {total}", { n: 13, total: 13 }) });
  if (calls.length === 5 && calls.every((x) => x.tricksWon.SOUTH >= x.bids.SOUTH)) return moments.play("perfect", { bids: calls.map((x) => `${x.bids.SOUTH}`), words: t("Perfect match!"), sub: t("All five calls made") });
  if (bid >= 8) return moments.play("big", { cards, words: t("Big call made!"), sub: t("Called {bid}, won {won}", { bid, won }) });
  if (won === bid && last.every((x) => x.seat === "SOUTH")) return moments.play("row", { cards: last.map((x) => x.card), words: t("Four in a row!"), sub: t("You needed every one") });
  if (won === bid && last[3].seat === "SOUTH") return moments.play("clutch", { words: t("Made it!"), sub: t("On the last trick") });
}

function rank(card, lead) {
  const o = E.RANKS.indexOf(card.rank) + 1;
  return card.suit === "S" ? 100 + o : card.suit === lead ? 50 + o : o;
}

function onBid(n) {
  if (state.phase !== "BIDDING" || state.turn !== "SOUTH") return;
  hintBid = null;
  state = E.applyBid(state, "SOUTH", n);
  advance();
}

async function onPlay(card) {
  if (!(state.phase === "PLAYING" && state.turn === "SOUTH") || shownTrick) return;
  if (!E.isLegal(state, "SOUTH", card)) return;
  const token = run;
  await playCard("SOUTH", card, token);
  if (token === run) advance();
}

function onHint() {
  if (state.phase === "BIDDING" && state.turn === "SOUTH") hintBid = E.chooseBid(state, "SOUTH");
  else if (state.phase === "PLAYING" && state.turn === "SOUTH") hintCard = E.chooseCard(state, "SOUTH");
  render();
}

// ── Overlays ────────────────────────────────────────────────────────────────

function scoreTable(result, withDeal) {
  const rows = E.SEATS.map((s) => {
    const made = result.tricksWon[s] >= result.bids[s];
    const d = result.roundScores[s];
    return `<tr class="${s === "SOUTH" ? "me" : ""}"><th>${NAMES[s]}</th><td>${result.bids[s]}</td><td>${result.tricksWon[s]}</td><td class="${made ? "good" : "bad"}">${d > 0 ? "+" : ""}${d.toFixed(1)}</td><td><strong>${result.matchScores[s].toFixed(1)}</strong></td></tr>`;
  }).join("");
  return `<table class="score-table"><thead><tr><th></th><th>${t("Call")}</th><th>${t("Won")}</th><th>${t("Deal")}</th><th>${t("Total")}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function showRoundOver() {
  const r = state.roundResult;
  const last = state.gameNumber >= state.totalGames;
  window.DATAnalytics?.roundFinish({ round_number: state.gameNumber, result: r.roundScores.SOUTH >= r.bids.SOUTH ? "won" : "lost" });
  if (last) {
    const winner = E.SEATS.reduce((best, seat) => state.matchScores[seat] > state.matchScores[best] ? seat : best);
    window.DATAnalytics?.finishMatch({ result: winner === "SOUTH" ? "won" : "lost" });
  }
  el.overlay.hidden = false;
  el.overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <p class="dlg-eyebrow">${t("Deal {n} of {total}", { n: state.gameNumber, total: state.totalGames })}</p>
      <h2 id="dlg-title" class="${r.roundScores.SOUTH >= r.bids.SOUTH ? "good" : "bad"}">${t(r.roundScores.SOUTH >= r.bids.SOUTH ? "You made your call" : "Call missed")}</h2>
      ${scoreTable(r)}
      <button class="dlg-btn" type="button" data-next autofocus>${t(last ? "See final result" : "Next deal")}</button>
    </div>`;
  el.overlay.querySelector("[data-next]").addEventListener("click", () => {
    el.overlay.hidden = true;
    state = E.nextRound(state);
    hintBid = hintCard = null;
    advance();
  });
}

async function showMatchOver() {
  const token = run;
  render();
  const ranked = E.SEATS.slice().sort((a, b) => state.matchScores[b] - state.matchScores[a]);
  const youWon = state.matchWinner === "SOUTH";
  window.DATAnalytics?.finishMatch({ result: youWon ? 'won' : 'lost' });
  if (youWon) await moments.play("win", { words: t("You win!") });
  if (token !== run) return;
  const place = ranked.indexOf("SOUTH") + 1;
  const list = ranked
    .map((s, i) => `<li class="${s === "SOUTH" ? "me" : ""}"><span>${i + 1}</span><strong>${NAMES[s]}</strong><em>${state.matchScores[s].toFixed(1)}</em></li>`)
    .join("");
  el.overlay.hidden = false;
  el.overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <p class="dlg-eyebrow">${t("Match complete")}</p>
      <h2 id="dlg-title" class="${youWon ? "good" : ""}">${t(youWon ? "You won the match! 🏆" : ["You finished 2nd", "You finished 3rd", "You finished 4th"][Math.max(place, 2) - 2])}</h2>
      <ol class="final-list">${list}</ol>
      <button class="dlg-btn" type="button" data-again autofocus>${t("Play again")}</button>
    </div>`;
  el.overlay.querySelector("[data-again]").addEventListener("click", newMatch);
}

function newMatch(event) {
  if (!deal) window.DATAnalytics?.startMatch(event);
  run++;
  moments.clear();
  el.overlay.hidden = true;
  el.bidButtons.replaceChildren();
  hintBid = hintCard = shownTrick = null;
  state = deal ? deal.begin() : E.startGame(E.SEATS[Math.floor(Math.random() * 4)]);
  advance();
}

document.querySelector("[data-new]").addEventListener("click", newMatch);
el.hint.addEventListener("click", onHint);
if (!deal?.already()) {
  if (keep?.resume()) advance();
  else newMatch();
}
