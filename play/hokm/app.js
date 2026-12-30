import * as E from "./engine.js";
import { createTrick, leader } from "../trick.js";
import { createMoments, trickWinners } from "../moments.js";
import * as Rules from "./deal.js";
import { openDeal } from "../deal.js";
import { t } from "../text.js";

const NAMES = { SOUTH: t("You"), EAST: t("Emma"), NORTH: t("Arthur"), WEST: t("William") };
const GLYPH = { S: "♠", H: "♥", C: "♣", D: "♦" };
const SUIT_NAME = { S: t("Spades"), H: t("Hearts"), C: t("Clubs"), D: t("Diamonds") };
/** What happened at a seat, said to you or about someone else. */
const say = (seat, you, other, vars) => t(seat === "SOUTH" ? you : other, { name: NAMES[seat], ...vars });
const FAST = new URLSearchParams(location.search).has("fast"); // test mode: skip the pacing delays
const SPEED = FAST ? { play: 5, trickHold: 5, draw: 5 } : { play: 700, trickHold: 800, draw: 1800 };

const $ = (sel) => document.querySelector(sel);
const el = {
  score: $("[data-score]"),
  round: $("[data-round]"),
  hand: $("[data-hand]"),
  trick: $("[data-trick]"),
  trumpPanel: $("[data-trump-panel]"),
  trumpInfo: $("[data-trump-info]"),
  trumpButtons: $("[data-trump-buttons]"),
  trumpChip: $("[data-trump-chip]"),
  hakemChip: $("[data-hakem]"),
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
  label: () => t("Hand {n} · Us {us}, Them {them}", { n: state.handNumber, us: state.teamScores[1], them: state.teamScores[2] }),
  ...deal?.keep,
});
let run = 0;
let hintCard = null;
let hintTrump = null;
let shownTrick = null;
const trick = createTrick(el.trick, cardEl); // the cards on the table and how they move
const moments = createMoments(); // hearts broken, trump shown, bids made, the win
const sleep = (ms) => new Promise((r) => setTimeout(r, window.DATTable?.wait(ms) ?? ms));
const isRed = (c) => c.suit === "H" || c.suit === "D";
const FACE = new Set(["J", "Q", "K"]);
const teamTricks = (team) => E.SEATS.filter((s) => E.teamOf(s) === team).reduce((n, s) => n + state.tricksWon[s], 0);
const fmtSuit = (s) => `${GLYPH[s]} ${SUIT_NAME[s]}`;

function cardEl(card) {
  const d = document.createElement("div");
  d.className = `pcard ${isRed(card) ? "red" : "black"}${FACE.has(card.rank) ? " face" : ""}`;
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", t("{rank} of {suit}", { rank: card.rank, suit: SUIT_NAME[card.suit].toLowerCase() }));
  d.innerHTML = `<span class="pc-corner">${card.rank}<i>${GLYPH[card.suit]}</i></span><span class="pc-pip" data-rank="${card.rank}">${GLYPH[card.suit]}</span><span class="pc-corner pc-br">${card.rank}<i>${GLYPH[card.suit]}</i></span>`;
  return d;
}

function render() {
  if (!state) return;
  el.score.innerHTML = `<span class="sc-us">${t("Us")} <b>${state.teamScores[1]}</b></span><span class="sc-them">${t("Them")} <b>${state.teamScores[2]}</b></span><small>${t("to {n}", { n: E.POINTS_TO_WIN })}</small>`;
  el.round.textContent = t("Hand {n}", { n: state.handNumber });

  const playing = state.phase === "PLAYING" || state.phase === "ROUND_OVER" || state.phase === "MATCH_OVER";
  for (const s of E.SEATS) {
    const seat = el.seats[s];
    seat.querySelector("[data-name]").textContent = s === "NORTH" ? t("{name} (partner)", { name: NAMES[s] }) : NAMES[s];
    seat.querySelector("[data-call]").textContent = playing ? t(state.tricksWon[s] === 1 ? "{n} trick" : "{n} tricks", { n: state.tricksWon[s] }) : s === state.hakem ? t("Hâkem") : "–";
    seat.classList.toggle("is-turn", state.turn === s && state.phase !== "ROUND_OVER" && state.phase !== "MATCH_OVER" && !shownTrick);
    seat.classList.toggle("is-winner", !!shownTrick && shownTrick.winner === s);
    seat.classList.toggle("is-bidder", s === state.hakem);
  }

  const hakem = t("Hâkem: {name}", { name: `<b>${NAMES[state.hakem]}</b>` });
  el.hakemChip.innerHTML = playing
    ? `${hakem} · ${t("tricks {us}–{them} (first to {n})", { us: `<b>${teamTricks(1)}</b>`, them: `<b>${teamTricks(2)}</b>`, n: E.TRICKS_TO_WIN_HAND })}`
    : hakem;
  el.trumpChip.hidden = !playing;
  if (playing) {
    el.trumpChip.className = "chip-trump " + (state.trump === "H" || state.trump === "D" ? "red" : "");
    el.trumpChip.innerHTML = `${t("Trump")} <b>${GLYPH[state.trump]}</b> ${SUIT_NAME[state.trump]}`;
  }

  // Hand. While trump is being chosen only the Hâkem's first five cards are known.
  el.hand.replaceChildren();
  const choosing = state.phase === "TRUMP_SELECT";
  const legal = state.phase === "PLAYING" && state.turn === "SOUTH" && !shownTrick ? E.legalMoves(state, "SOUTH") : [];
  const cards = choosing ? (state.hakem === "SOUTH" ? state.hakemInitialFive.slice().sort((a, b) => E.SUITS.indexOf(a.suit) - E.SUITS.indexOf(b.suit) || E.RANKS.indexOf(b.rank) - E.RANKS.indexOf(a.rank)) : []) : state.hands.SOUTH;
  cards.forEach((card) => {
    const isLegal = legal.some((c) => E.sameCard(c, card));
    const b = document.createElement("button");
    b.type = "button";
    b.className = "hand-card" + (isLegal ? " is-legal" : "") + (hintCard && E.sameCard(hintCard, card) ? " is-hint" : "");
    b.disabled = !isLegal;
    b.appendChild(cardEl(card));
    b.addEventListener("click", () => onPlay(card));
    el.hand.appendChild(b);
  });

  // Trick
  const plays = (shownTrick ? shownTrick.plays : state.currentTrick).map((p) => ({ seat: p.player, card: p.card }));
  trick.show(plays, shownTrick ? shownTrick.winner : leader(plays, state.trump));

  // Trump panel (Hâkem = you)
  const picking = choosing && state.hakem === "SOUTH";
  el.trumpPanel.hidden = !picking;
  el.trumpButtons.replaceChildren();
  if (picking) {
    el.trumpInfo.textContent = t("You are the Hâkem. Pick trump from your first five cards.");
    for (const suit of E.SUITS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "suit-btn " + (suit === "H" || suit === "D" ? "red" : "") + (hintTrump === suit ? " is-hint" : "");
      btn.innerHTML = `<b>${GLYPH[suit]}</b><span>${SUIT_NAME[suit]}</span>`;
      btn.addEventListener("click", () => onTrump(suit));
      el.trumpButtons.appendChild(btn);
    }
  }

  el.hint.disabled = !(picking || legal.length);
}

const setStatus = (text) => (el.status.textContent = text);

async function advance() {
  const token = run;
  while (state && token === run) {
    render();
    keep?.save();
    if (state.phase === "TRUMP_SELECT") {
      const call = state.hakem === "SOUTH" && deal?.asked(Rules.choices(state));
      if (call) {
        state = E.selectTrump(state, "SOUTH", call);
        continue;
      }
      if (state.hakem === "SOUTH") {
        setStatus(t("You are the Hâkem. Choose the trump suit."));
        return;
      }
      setStatus(t("{name} is the Hâkem and is choosing trump…", { name: NAMES[state.hakem] }));
      await sleep(SPEED.play * 1.3);
      if (token !== run) return;
      state = E.selectTrump(state, state.hakem, E.chooseTrump(state, state.hakem));
      await showTrump();
      if (token !== run) return;
    } else if (state.phase === "PLAYING") {
      if (state.turn === "SOUTH") {
        setStatus(t(state.currentTrick.length === 0 ? "Your lead. Play any card." : "Your turn. Glowing cards are legal plays."));
        return;
      }
      setStatus(t("{name} is thinking…", { name: NAMES[state.turn] }));
      await sleep(SPEED.play);
      if (token !== run) return;
      await playCard(state.turn, E.chooseCard(state, state.turn), token);
      if (token !== run) return;
    } else {
      await handMoment();
      if (token !== run) return;
      if (deal) deal.finish(state);
      else showRoundOver();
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
    shownTrick = { plays: state.lastCompletedTrick, winner: state.lastTrickWinner };
    render();
    setStatus(say(state.lastTrickWinner, "You take the trick.", "{name} takes the trick."));
    await sleep(SPEED.trickHold);
    if (token === run) await trick.collect(shownTrick.winner);
    if (token !== run) return;
    shownTrick = null;
  }
}

const US = ["SOUTH", "NORTH"];
/** The Hâkem names the trump: everyone sees it. */
function showTrump() {
  render();
  setStatus(t("Trump: {suit}", { suit: SUIT_NAME[state.trump] }));
  return moments.trump({ suit: state.trump, cardEl, words: t("Trump: {suit}", { suit: SUIT_NAME[state.trump] }), sub: say(state.hakem, "You are the Hâkem", "{name} is the Hâkem") });
}

/** The best thing your team did in this hand, if there is one. */
function handMoment() {
  const r = state.roundResult;
  if (r.winningTeam !== 1) return;
  const cards = trickWinners(state.completedTricks, r.trump).filter((x) => US.includes(x.seat)).map((x) => x.card);
  if (r.kot) return moments.play("kot", { cards, from: r.hakemTeam === 2 ? state.hakem : null, words: t("Kot!"), sub: t("{n} of {total}", { n: 7, total: 7 }) });
  if (r.teamTricks[2] === 6) return moments.play("clutch", { words: t("Made it!"), sub: t("On the last trick") });
  return moments.play("flourish", { strong: true });
}

function onTrump(suit) {
  if (state.phase !== "TRUMP_SELECT" || state.hakem !== "SOUTH") return;
  hintTrump = null;
  state = E.selectTrump(state, "SOUTH", suit);
  const token = run;
  showTrump().then(() => { if (token === run) advance(); });
}

async function onPlay(card) {
  if (!(state.phase === "PLAYING" && state.turn === "SOUTH") || shownTrick) return;
  if (!E.isLegal(state, "SOUTH", card)) return;
  const token = run;
  await playCard("SOUTH", card, token);
  if (token === run) advance();
}

function onHint() {
  if (state.phase === "TRUMP_SELECT" && state.hakem === "SOUTH") hintTrump = E.chooseTrump(state, "SOUTH");
  else if (state.phase === "PLAYING" && state.turn === "SOUTH") hintCard = E.chooseCard(state, "SOUTH");
  render();
}

// ── Overlays ────────────────────────────────────────────────────────────────

function showRoundOver() {
  const r = state.roundResult;
  const matchDone = state.phase === "MATCH_OVER";
  const weWon = r.winningTeam === 1;
  window.DATAnalytics?.roundFinish({ round_number: state.handNumber, result: weWon ? "won" : "lost" });
  if (matchDone) window.DATAnalytics?.finishMatch({ result: state.matchWinnerTeam === 1 ? "won" : "lost" });
  const hakemUs = r.hakemTeam === 1;
  const kotNote = r.kot
    ? `<p class="dlg-note moon">🧹 <b>${t("Kot!")}</b> ${t(weWon ? "Your team took all {n} tricks: {points} points." : "They took all {n} tricks: {points} points.", { n: E.TRICKS_TO_WIN_HAND, points: `<b>${r.points}</b>` })}</p>`
    : "";
  const nextHakem = r.hakemLost ? E.nextSeat(state.hakem) : state.hakem;
  const next = matchDone
    ? ""
    : `<p class="dlg-note">${r.hakemLost
      ? say(nextHakem, "The Hâkem's team lost, so you are the next Hâkem.", "The Hâkem's team lost, so {name} is the next Hâkem.", { name: `<b>${NAMES[nextHakem]}</b>` })
      : say(state.hakem, "The Hâkem's team won, so you stay Hâkem.", "The Hâkem's team won, so {name} stays Hâkem.", { name: `<b>${NAMES[state.hakem]}</b>` })}</p>`;
  el.overlay.hidden = false;
  el.overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <p class="dlg-eyebrow">${t("Hand {n}", { n: state.handNumber })} · ${t("Trump")} ${fmtSuit(r.trump)}</p>
      <h2 id="dlg-title" class="${weWon ? "good" : "bad"}">${t(weWon ? "You won the hand!" : "They won the hand")}</h2>
      <table class="score-table">
        <thead><tr><th></th><th>${t("Tricks")}</th><th>${t("Points")}</th><th>${t("Total")}</th></tr></thead>
        <tbody>
          <tr class="me"><th>${t(hakemUs ? "Us (Hâkem)" : "Us")}</th><td>${r.teamTricks[1]}</td><td class="${r.delta[1] ? "good" : ""}">${r.delta[1] ? "+" + r.delta[1] : "0"}</td><td><strong>${r.teamScores[1]}</strong></td></tr>
          <tr><th>${t(hakemUs ? "Them" : "Them (Hâkem)")}</th><td>${r.teamTricks[2]}</td><td class="${r.delta[2] ? "good" : ""}">${r.delta[2] ? "+" + r.delta[2] : "0"}</td><td><strong>${r.teamScores[2]}</strong></td></tr>
        </tbody>
      </table>
      ${kotNote}
      ${next}
      <button class="dlg-btn" type="button" data-next autofocus>${t(matchDone ? "See final result" : "Next hand")}</button>
    </div>`;
  el.overlay.querySelector("[data-next]").addEventListener("click", () => {
    el.overlay.hidden = true;
    if (matchDone) return showMatchOver();
    state = E.nextRound(state);
    hintCard = hintTrump = null;
    advance();
  });
}

async function showMatchOver() {
  const token = run;
  const won = state.matchWinnerTeam === 1;
  window.DATAnalytics?.finishMatch({ result: won ? 'won' : 'lost' });
  if (won) await moments.play("win", { words: t("You win!"), sub: `${state.teamScores[1]} – ${state.teamScores[2]}` });
  if (token !== run) return;
  el.overlay.hidden = false;
  el.overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <p class="dlg-eyebrow">${t("Match complete")}</p>
      <h2 id="dlg-title" class="${won ? "good" : "bad"}">${t(won ? "You won the match! 🏆" : "The opponents won the match")}</h2>
      <p class="dlg-score">${t("Final:")} <b>${t("Us")} ${state.teamScores[1]}</b> · <b>${t("Them")} ${state.teamScores[2]}</b></p>
      <button class="dlg-btn" type="button" data-again autofocus>${t("Play again")}</button>
    </div>`;
  el.overlay.querySelector("[data-again]").addEventListener("click", newMatch);
}

async function newMatch(event) {
  if (!deal) window.DATAnalytics?.startMatch(event);
  run++;
  moments.clear();
  const token = run;
  el.overlay.hidden = true;
  hintCard = hintTrump = null;
  shownTrick = null;
  if (deal) { // you are the Hâkem, so there is no draw
    state = deal.begin();
    return advance();
  }
  const draw = E.drawFirstHakem();
  state = E.startGame(draw.hakem);
  render();
  const last = draw.flips[draw.flips.length - 1];
  setStatus(`${t("The first Ace picks the Hâkem.")} ${say(last.player, "You get the {card}, so you are the Hâkem.", "{name} gets the {card} and is the Hâkem.", { card: last.card.rank + GLYPH[last.card.suit] })}`);
  await sleep(SPEED.draw);
  if (token !== run) return;
  advance();
}

$("[data-new]").addEventListener("click", newMatch);
el.hint.addEventListener("click", onHint);
if (!deal?.already()) {
  if (keep?.resume()) advance();
  else newMatch();
}
