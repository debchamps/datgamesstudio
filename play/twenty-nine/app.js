import * as E from "./engine.js";
import * as Rules from "./deal.js";
import { createTrick } from "../trick.js";
import { createMoments, trickWinners } from "../moments.js";
import { openDeal } from "../deal.js";
import { t } from "../text.js";

const NAMES = { SOUTH: t("You"), EAST: t("Emma"), NORTH: t("Arthur"), WEST: t("William") };
const GLYPH = { S: "♠", H: "♥", C: "♣", D: "♦" };
const SUIT_NAME = { S: t("Spades"), H: t("Hearts"), C: t("Clubs"), D: t("Diamonds") };
/** What happened at a seat, said to you or about someone else. */
const say = (seat, you, other, vars) => t(seat === "SOUTH" ? you : other, { name: NAMES[seat], ...vars });
const FAST = new URLSearchParams(location.search).has("fast"); // test mode: skip the pacing delays
const SPEED = FAST ? { bid: 5, play: 5, trickHold: 5 } : { bid: 750, play: 750, trickHold: 800 };
const ctxNow = () => ({ ourSetScore: match.us, theirSetScore: match.them, positiveScoring: false });
const STEP_LABEL = { DOUBLE: t("Double"), REDOUBLE: t("Redouble"), SINGLE_HAND: t("Single Hand") };

const $ = (sel) => document.querySelector(sel);
const el = {
  score: $("[data-score]"),
  round: $("[data-round]"),
  hand: $("[data-hand]"),
  trick: $("[data-trick]"),
  bid: $("[data-bid]"),
  bidInfo: $("[data-bid-info]"),
  bidButtons: $("[data-bid-buttons]"),
  trumpPanel: $("[data-trump-panel]"),
  challenge: $("[data-challenge]"),
  challengeInfo: $("[data-challenge-info]"),
  challengeButtons: $("[data-challenge-buttons]"),
  trumpButtons: $("[data-trump-buttons]"),
  trumpChip: $("[data-trump-chip]"),
  contract: $("[data-contract]"),
  reveal: $("[data-reveal]"),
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
  read: () => ({ state, match, bubbles }),
  write: (saved) => { ({ state, match, bubbles } = saved); },
  render: () => render(),
  label: () => t("Round {n} · Us {us}, Them {them}", { n: match.round, us: fmt(match.us), them: fmt(match.them) }),
  ...deal?.keep,
});
let match = { us: 0, them: 0, dealer: "WEST", round: 1 };
let run = 0;
let hintCard = null;
let hintBid = undefined; // number = bid this, null = pass, undefined = none
let hintTrump = null;
let hintReveal = false;
let hintChallenge = undefined; // true = call it, false = decline, undefined = none
let shownTrick = null;
const trick = createTrick(el.trick, cardEl); // the cards on the table and how they move
const moments = createMoments(); // hearts broken, trump shown, bids made, the win
let bubbles = {}; // seat -> short text shown on the chip during bidding
const sleep = (ms) => new Promise((r) => setTimeout(r, window.DATTable?.wait(ms) ?? ms));
const isRed = (c) => c.suit === "H" || c.suit === "D";
const FACE = new Set(["J", "Q", "K"]);

function cardEl(card) {
  const d = document.createElement("div");
  d.className = `pcard ${isRed(card) ? "red" : "black"}${FACE.has(card.rank) ? " face" : ""}`;
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", t("{rank} of {suit}", { rank: card.rank, suit: SUIT_NAME[card.suit].toLowerCase() }));
  d.innerHTML = `<span class="pc-corner">${card.rank}<i>${GLYPH[card.suit]}</i></span><span class="pc-pip" data-rank="${card.rank}">${GLYPH[card.suit]}</span><span class="pc-corner pc-br">${card.rank}<i>${GLYPH[card.suit]}</i></span><span class="pc-pts">${E.pts(card) ? E.pts(card) : ""}</span>`;
  return d;
}

function render() {
  if (!state) return;
  el.score.innerHTML = `<span class="sc-us">${t("Us")} <b>${fmt(match.us)}</b></span><span class="sc-them">${t("Them")} <b>${fmt(match.them)}</b></span>`;
  el.round.textContent = t("Round {n}", { n: match.round });

  const bidderSeat = state.phase === "BIDDING" ? null : state.bidding.highestBidder || E.SEATS.find((s) => s === state.trumpSetter);
  for (const s of E.SEATS) {
    const seat = el.seats[s];
    seat.querySelector("[data-name]").textContent = s === "NORTH" ? t("{name} (partner)", { name: NAMES[s] }) : NAMES[s];
    const pts = state.pointsWon[s];
    const tricks = state.tricksWon[s];
    const call = bubbles[s] ? bubbles[s] : E.sitOutSeat(state) === s ? t("Sitting out") : state.phase === "PLAYING" || state.phase === "ROUND_OVER" ? t("{tricks} tricks · {points} pts", { tricks, points: pts }) : "";
    seat.querySelector("[data-call]").textContent = call || "–";
    seat.classList.toggle("is-turn", state.turn === s && state.phase !== "ROUND_OVER" && !shownTrick);
    seat.classList.toggle("is-winner", !!shownTrick && shownTrick.winner === s);
    seat.classList.toggle("is-bidder", !!bidderSeat && state.phase !== "BIDDING" && state.trumpSetter === s);
    seat.classList.toggle("is-sitout", E.sitOutSeat(state) === s);
  }

  // Contract + trump chips
  const inPlay = state.phase === "PLAYING" || state.phase === "ROUND_OVER";
  el.contract.hidden = !inPlay;
  if (inPlay) {
    const target = E.winningBid(state.bidding);
    const stake = state.multiplier === 4 ? ` · ${t("Redoubled ×4")}` : state.multiplier === 2 ? ` · ${t("Doubled ×2")}` : "";
    el.contract.textContent = state.isSingleHand
      ? t("{name}: Single Hand · all 8 tricks", { name: NAMES[state.singleHandPlayer] }) + stake
      : t("{name}: bid {n}", { name: NAMES[state.trumpSetter], n: target }) + stake;
  }
  el.trumpChip.hidden = !inPlay;
  if (inPlay) {
    const revealed = E.isTrumpRevealed(state) || (state.phase === "ROUND_OVER" && !state.isSingleHand);
    if (state.isSingleHand) {
      el.trumpChip.className = "chip-trump hidden-trump";
      el.trumpChip.innerHTML = `${t("No trump")} <b>–</b> ${t("Single Hand")}`;
    } else if (revealed) {
      el.trumpChip.className = "chip-trump " + (state.trump === "H" || state.trump === "D" ? "red" : "");
      el.trumpChip.innerHTML = `${t("Trump")} <b>${GLYPH[state.trump]}</b> ${SUIT_NAME[state.trump]}`;
    } else if (state.trumpSetter === "SOUTH") {
      el.trumpChip.className = "chip-trump mine " + (state.trump === "H" || state.trump === "D" ? "red" : "");
      el.trumpChip.innerHTML = `${t("Your trump")} <b>${GLYPH[state.trump]}</b> ${t("hidden")}`;
    } else {
      el.trumpChip.className = "chip-trump hidden-trump";
      el.trumpChip.innerHTML = `${t("Trump")} <b>?</b> ${t("hidden")}`;
    }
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

  // Trick
  const plays = (shownTrick ? shownTrick.plays : state.currentTrick).map((p) => ({ seat: p.player, card: p.card }));
  trick.show(plays, shownTrick ? shownTrick.winner : plays.length ? E.trickWinner(state, state.currentTrick).player : null);

  // Bidding panel
  const bidding = state.phase === "BIDDING" && state.turn === "SOUTH";
  el.bid.hidden = !bidding;
  el.bidButtons.replaceChildren();
  if (bidding) {
    const b = state.bidding;
    el.bidInfo.textContent = b.highestBidder
      ? t("Current bid: {n}, {name}", { n: b.highest, name: NAMES[b.highestBidder] })
      : t("No bid yet. The minimum bid is 16.");
    const pass = document.createElement("button");
    pass.type = "button";
    pass.className = "bid-btn bid-pass" + (hintBid === null ? " is-hint" : "");
    pass.textContent = t("Pass");
    pass.addEventListener("click", () => onBid(null));
    el.bidButtons.appendChild(pass);
    for (let n = E.minimumLegalBid(state, "SOUTH"); n <= E.MAX_BID; n++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "bid-btn" + (hintBid === n ? " is-hint" : "");
      btn.textContent = n;
      btn.addEventListener("click", () => onBid(n));
      el.bidButtons.appendChild(btn);
    }
  }

  // Trump selection panel
  const choosing = state.phase === "TRUMP_SELECTION" && state.turn === "SOUTH";
  el.trumpPanel.hidden = !choosing;
  el.trumpButtons.replaceChildren();
  if (choosing) {
    for (const suit of E.SUITS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "suit-btn " + (suit === "H" || suit === "D" ? "red" : "") + (hintTrump === suit ? " is-hint" : "");
      btn.innerHTML = `<b>${GLYPH[suit]}</b><span>${SUIT_NAME[suit]}</span>`;
      btn.addEventListener("click", () => onTrump(suit));
      el.trumpButtons.appendChild(btn);
    }
  }

  // Double / Redouble / Single Hand panel
  const asking = state.phase === "CHALLENGE" && E.challengeDecider(state) === "SOUTH";
  el.challenge.hidden = !asking;
  el.challengeButtons.replaceChildren();
  if (asking) {
    const step = state.challenge.step;
    el.challenge.dataset.step = step;
    const stakeNote = { DOUBLE: t("Double: stakes ×2 for both sides."), REDOUBLE: t("{name} doubled. Redouble for ×4?", { name: NAMES[state.doubler] }), SINGLE_HAND: t("Single Hand: win all 8 tricks alone for +3 (−3 if you lose one). Your partner sits out.") }[step];
    el.challengeInfo.textContent = step === "DOUBLE" ? `${t("{name}: bid {n}", { name: NAMES[state.trumpSetter], n: E.winningBid(state.bidding) })}. ${stakeNote}` : stakeNote;
    const yes = document.createElement("button");
    yes.type = "button";
    yes.className = "bid-btn bid-yes" + (hintChallenge === true ? " is-hint" : "");
    yes.textContent = STEP_LABEL[step] + (step === "DOUBLE" ? " ×2" : step === "REDOUBLE" ? " ×4" : "");
    yes.addEventListener("click", () => onChallenge(true));
    const no = document.createElement("button");
    no.type = "button";
    no.className = "bid-btn bid-pass" + (hintChallenge === false ? " is-hint" : "");
    no.textContent = t(step === "SINGLE_HAND" ? "No, play normally" : "Pass");
    no.addEventListener("click", () => onChallenge(false));
    el.challengeButtons.append(yes, no);
  }

  // Show-trump button (only when you are void in the suit led)
  const canReveal = state.phase === "PLAYING" && state.turn === "SOUTH" && !shownTrick && E.canRevealTrump(state, "SOUTH");
  el.reveal.hidden = !canReveal;
  el.reveal.classList.toggle("is-hint", canReveal && hintReveal);

  el.hint.disabled = !(bidding || choosing || asking || legal.length || canReveal);
}

const fmt = (n) => (n > 0 ? `+${n}` : `${n}`);
const setStatus = (text) => (el.status.textContent = text);

// ── Game flow ───────────────────────────────────────────────────────────────

async function advance() {
  const token = run;
  while (state && token === run) {
    render();
    keep?.save();
    if (state.phase === "BIDDING") {
      const call = state.turn === "SOUTH" && deal?.asked(Rules.choices(state));
      if (call) {
        state = call === "pass" ? E.applyPass(state, "SOUTH") : E.applyBid(state, "SOUTH", Number(call));
        bubbles.SOUTH = call === "pass" ? t("Pass") : t("Bid {n}", { n: call });
        continue;
      }
      if (state.turn === "SOUTH") {
        setStatus(t(state.bidding.highestBidder ? "Your turn to bid. Raise or pass." : "Your turn. Bid at least 16, or pass."));
        return;
      }
      setStatus(t("{name} is bidding…", { name: NAMES[state.turn] }));
      await sleep(SPEED.bid);
      if (token !== run) return;
      const seat = state.turn;
      const bid = E.chooseBid(state, seat);
      if (bid === null) {
        state = E.applyPass(state, seat);
        bubbles[seat] = t("Pass");
      } else {
        state = E.applyBid(state, seat, bid);
        bubbles[seat] = t("Bid {n}", { n: bid });
      }
    } else if (state.phase === "TRUMP_SELECTION") {
      bubbles = {};
      if (state.turn === "SOUTH") {
        setStatus(t("You won the bid. Choose the trump suit. It stays hidden."));
        return;
      }
      setStatus(t("{name} won the bid at {n} and is choosing trump…", { name: NAMES[state.turn], n: E.winningBid(state.bidding) }));
      await sleep(SPEED.bid * 1.2);
      if (token !== run) return;
      state = E.selectTrump(state, E.chooseTrump(state, state.turn));
    } else if (state.phase === "CHALLENGE" && deal) {
      state = E.challengeAnswer(state, false); // no doubles or Single Hands in today's deal
    } else if (state.phase === "CHALLENGE") {
      const seat = E.challengeDecider(state);
      const step = state.challenge.step;
      if (seat === "SOUTH") {
        setStatus(t(step === "SINGLE_HAND" ? "Do you want to play a Single Hand?" : step === "DOUBLE" ? "Do you want to Double?" : "Do you want to Redouble?"));
        return;
      }
      setStatus(`${STEP_LABEL[step]}? ${t("{name} is thinking…", { name: NAMES[seat] })}`);
      await sleep(step === "SINGLE_HAND" ? SPEED.bid * 0.45 : SPEED.bid);
      if (token !== run) return;
      const call = E.chooseChallenge(state, seat, ctxNow());
      state = E.challengeAnswer(state, call);
      if (call) {
        bubbles[seat] = `${STEP_LABEL[step]}!`;
        render();
        setStatus(t(step === "DOUBLE" ? "{name} doubles! Stakes are ×2." : step === "REDOUBLE" ? "{name} redoubles! Stakes are ×4." : "{name} plays a Single Hand: all 8 tricks alone.", { name: NAMES[seat] }));
        await Promise.all([sleep(SPEED.bid * 1.3), step === "SINGLE_HAND" ? null : showStake(step, seat)]);
        if (token !== run) return;
      }
      if (state.phase === "PLAYING") {
        bubbles = {};
        if (state.isSingleHand) {
          setStatus(say(state.singleHandPlayer, "You play a Single Hand: all 8 tricks alone.", "{name} plays a Single Hand: all 8 tricks alone."));
          render();
          await sleep(SPEED.bid * 1.3);
          if (token !== run) return;
        }
      }
    } else if (state.phase === "PLAYING") {
      if (state.turn === "SOUTH") {
        const lead = state.currentTrick.length === 0;
        const reveal = E.canRevealTrump(state, "SOUTH");
        setStatus(t(lead
          ? "Your lead. Play any card."
          : reveal
            ? "You can't follow suit. Show the trump to cut, or throw a card."
            : "Your turn. Glowing cards are legal plays."));
        return;
      }
      setStatus(t("{name} is thinking…", { name: NAMES[state.turn] }));
      await sleep(SPEED.play);
      if (token !== run) return;
      const seat = state.turn;
      if (E.canRevealTrump(state, seat) && E.shouldRevealTrump(state, seat)) {
        state = E.revealTrump(state, seat);
        render();
        setStatus(t("{name} asks to see trump: {suit}!", { name: NAMES[seat], suit: SUIT_NAME[state.trump] }));
        await Promise.all([sleep(SPEED.play + 300), showTrump(seat)]);
        if (token !== run) return;
      }
      await playCard(seat, E.chooseCard(state, seat), token);
      if (token !== run) return;
    } else {
      await roundMoment();
      if (token !== run) return;
      if (deal) deal.finish(state);
      else showRoundOver();
      return;
    }
  }
}

async function playCard(seat, card, token) {
  const before = state.completedTricks.length;
  const hadPair = state.pairDeclaredBy;
  state = E.play(state, seat, card);
  if (seat === "SOUTH") window.DATAnalytics?.cardPlayed();
  hintCard = null;
  hintReveal = false;
  let sign;
  if (!hadPair && state.pairDeclaredBy) {
    const by = state.pairDeclaredBy, bidder = E.roundBidder(state), bid = E.winningBid(state.bidding), target = E.adjustedTarget(state, bidder, bid);
    render();
    setStatus(say(by, "You declared the K+Q pair of trump!", "{name} declared the K+Q pair of trump!"));
    sign = moments.pair({ suit: state.trump, cardEl, mine: by === "SOUTH", words: say(by, "Your pair!", "{name}'s pair!"), sub: target === bid ? "" : t("Target {from} → {to}", { from: bid, to: target }) });
  }
  if (state.completedTricks.length > before) {
    const last = state.completedTricks[state.completedTricks.length - 1];
    shownTrick = { plays: last.plays, winner: last.winner };
    render();
    const trickPts = last.plays.reduce((n, p) => n + E.pts(p.card), 0);
    setStatus(`${say(last.winner, "You take the trick.", "{name} takes the trick.")}${trickPts ? ` +${trickPts}` : ""}`);
    const { plays, winner } = last, ours = US.includes(winner);
    const jackLost = !ours && plays.some((p) => p.player === "SOUTH" && p.card.rank === "J");
    const paid = moments.points({ plays, winner, worth: (p) => E.pts(p.card) && { points: E.pts(p.card), kind: p.card.rank !== "J" ? "coin" : jackLost && p.player === "SOUTH" ? "lost" : "jack" } });
    await Promise.all([sleep(SPEED.trickHold), sign]);
    if (token === run) await trick.collect(winner);
    if (token !== run) return;
    if (jackLost && paid) moments.hit("SOUTH");
    await paid?.fly();
    if (token !== run) return;
    shownTrick = null;
    const bidder = E.roundBidder(state), points = state.pointsWon.SOUTH + state.pointsWon.NORTH;
    const target = E.adjustedTarget(state, bidder, E.winningBid(state.bidding));
    if (ours && US.includes(bidder) && !state.isSingleHand && state.phase === "PLAYING" && points >= target && points - trickPts < target) moments.play("flourish");
  } else if (state.turn !== "SOUTH") await sign;
}

const US = ["SOUTH", "NORTH"];
const showTrump = (seat) => moments.trump({ place: "under", suit: state.trump, cardEl, words: t("Trump: {suit}", { suit: SUIT_NAME[state.trump] }), sub: say(seat, "You showed the trump", "{name} showed the trump") });
const showStake = (step, seat) => moments.stake({ times: step === "DOUBLE" ? "×2" : "×4", words: `${STEP_LABEL[step]}!`, sub: NAMES[seat] });

/** The best thing your team did in this round, if there is one. */
function roundMoment() {
  const r = state.roundResult, tricks = state.completedTricks, last = tricks.at(-1);
  if (r.bidderUs !== r.succeeded) return;
  const cards = trickWinners(tricks).filter((x) => US.includes(x.seat)).map((x) => x.card);
  const took = t("Bid {n}, took {points}", { n: r.effectiveTarget, points: r.bidderUs ? r.ourPoints : r.theirPoints });
  if (r.isSingleHand) {
    if (r.bidderUs) return moments.play("alone", { cards, words: t("Single Hand made!"), sub: t("All 8 tricks, alone"), dark: E.SEATS.filter((s) => s !== r.bidder) });
    return moments.play("set", { bid: 8, seat: r.bidder, card: cards.at(-1), words: t("Stopped!"), sub: t("No Single Hand today") });
  }
  if (r.multiplier > 1) return moments.play("double", { times: r.multiplier, words: t(r.bidderUs ? "Doubled and made!" : "Doubled and set!"), sub: took });
  if (r.ourTricks === 8) return moments.play("sweep", { cards, words: t("Every trick!"), sub: t("{n} of {total}", { n: 8, total: 8 }), dark: ["EAST", "WEST"] });
  if (!r.bidderUs) {
    if (r.bidTarget >= 20) return moments.play("set", { bid: r.bidTarget, seat: r.bidder, card: cards.at(-1), words: t("Set!"), sub: took });
    return;
  }
  if (r.bidTarget >= 20) return moments.play("big", { cards, words: t("Big bid made!"), sub: took });
  const lastPoints = last.plays.reduce((n, p) => n + E.pts(p.card), 0);
  if (US.includes(last.winner) && r.ourPoints - lastPoints < r.effectiveTarget) return moments.play("clutch", { words: t("Made it!"), sub: t("On the last trick") });
}

function onBid(value) {
  if (state.phase !== "BIDDING" || state.turn !== "SOUTH") return;
  hintBid = undefined;
  if (value === null) {
    state = E.applyPass(state, "SOUTH");
    bubbles.SOUTH = t("Pass");
  } else {
    state = E.applyBid(state, "SOUTH", value);
    bubbles.SOUTH = t("Bid {n}", { n: value });
  }
  advance();
}

function onTrump(suit) {
  if (state.phase !== "TRUMP_SELECTION" || state.turn !== "SOUTH") return;
  hintTrump = null;
  state = E.selectTrump(state, suit);
  advance();
}

function onChallenge(call) {
  if (state.phase !== "CHALLENGE" || E.challengeDecider(state) !== "SOUTH") return;
  const step = state.challenge.step;
  hintChallenge = undefined;
  state = E.challengeAnswer(state, call);
  if (call) bubbles.SOUTH = `${STEP_LABEL[step]}!`;
  if (call && step !== "SINGLE_HAND") showStake(step, "SOUTH");
  if (state.phase === "PLAYING") bubbles = {};
  advance();
}

async function onPlay(card) {
  if (!(state.phase === "PLAYING" && state.turn === "SOUTH") || shownTrick) return;
  if (!E.isLegal(state, "SOUTH", card)) return;
  const token = run;
  await playCard("SOUTH", card, token);
  if (token === run) advance();
}

function onReveal() {
  if (!E.canRevealTrump(state, "SOUTH")) return;
  state = E.revealTrump(state, "SOUTH");
  hintReveal = false;
  showTrump("SOUTH");
  const mustCut = E.legalMoves(state, "SOUTH").every((c) => c.suit === state.trump);
  render();
  setStatus(`${t("Trump is {suit}.", { suit: SUIT_NAME[state.trump] })} ${t(mustCut ? "You must play a trump." : "You hold no trump, so play any card.")}`);
}

function onHint() {
  if (state.phase === "BIDDING" && state.turn === "SOUTH") hintBid = E.chooseBid(state, "SOUTH");
  else if (state.phase === "TRUMP_SELECTION" && state.turn === "SOUTH") hintTrump = E.chooseTrump(state, "SOUTH");
  else if (state.phase === "CHALLENGE" && E.challengeDecider(state) === "SOUTH") hintChallenge = E.chooseChallenge(state, "SOUTH", ctxNow(), () => 1);
  else if (state.phase === "PLAYING" && state.turn === "SOUTH") {
    if (E.canRevealTrump(state, "SOUTH") && E.shouldRevealTrump(state, "SOUTH")) hintReveal = true;
    else hintCard = E.chooseCard(state, "SOUTH");
  }
  render();
}

// ── Overlays ────────────────────────────────────────────────────────────────

function showRoundOver() {
  const r = state.roundResult;
  match.us += r.ourDelta;
  match.them += r.theirDelta;
  match.us = Math.max(-E.MATCH_SCORE, Math.min(E.MATCH_SCORE, match.us));
  match.them = Math.max(-E.MATCH_SCORE, Math.min(E.MATCH_SCORE, match.them));
  render();

  const decided = match.us >= E.MATCH_SCORE || match.them >= E.MATCH_SCORE || match.us <= -E.MATCH_SCORE || match.them <= -E.MATCH_SCORE;
    const bidderPts = r.bidderUs ? r.ourPoints : r.theirPoints;
  const pairNote = r.pairDeclaredBy
    ? `<p class="dlg-note">${t("K+Q pair, {name}: the target moved to {n}.", { name: NAMES[r.pairDeclaredBy], n: `<b>${r.effectiveTarget}</b>` })}</p>`
    : "";
  const title = t(r.isSingleHand
    ? r.bidderUs
      ? r.succeeded ? "Single Hand made!" : "Single Hand lost"
      : r.succeeded ? "Opponents made a Single Hand" : "You stopped the Single Hand!"
    : r.bidderUs
      ? r.succeeded ? "You made the bid!" : "Bid missed"
      : r.succeeded ? "Opponents made their bid" : "You set them!");
  const good = r.bidderUs === r.succeeded;
  window.DATAnalytics?.roundFinish({ round_number: match.round, result: good ? "won" : "lost" });
  if (decided) window.DATAnalytics?.finishMatch({ result: match.us >= E.MATCH_SCORE || match.them <= -E.MATCH_SCORE ? "won" : "lost" });
  el.overlay.hidden = false;
  el.overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <p class="dlg-eyebrow">${t("Round {n}", { n: match.round })} · ${r.isSingleHand ? t("Single Hand") : `${t("Trump")} ${GLYPH[r.trump]} ${SUIT_NAME[r.trump]}`}${r.multiplier > 1 ? ` · ${t(r.multiplier === 4 ? "Redoubled ×4" : "Doubled ×2")}` : ""}</p>
      <h2 id="dlg-title" class="${good ? "good" : "bad"}">${title}</h2>
      <table class="score-table">
        <thead><tr><th></th><th>${t("Card points")}</th><th>${t("Tricks")}</th></tr></thead>
        <tbody>
          <tr class="me"><th>${t("Us")}</th><td><strong>${r.ourPoints}</strong></td><td>${r.ourTricks}</td></tr>
          <tr><th>${t("Them")}</th><td><strong>${r.theirPoints}</strong></td><td>${r.theirTricks}</td></tr>
        </tbody>
      </table>
      <p class="dlg-note">${
        r.isSingleHand
          ? t(r.succeeded ? "{name}: all 8 tricks alone, +3." : "{name}: lost a trick, −3.", { name: NAMES[r.bidder] })
          : `${t(r.bidderUs ? "Your team bid {n} and took {points}." : "Opponents bid {n} and took {points}.", { n: `<b>${r.bidTarget}</b>`, points: `<b>${bidderPts}</b>` })} ${t(r.succeeded ? "Bid made" : "Bid missed")}: ${fmt(r.bidderUs ? r.ourDelta : r.theirDelta)}${r.multiplier > 1 ? ` (×${r.multiplier})` : ""}`
      }</p>
      ${pairNote}
      <p class="dlg-score">${t("Match:")} <b>${t("Us")} ${fmt(match.us)}</b> · <b>${t("Them")} ${fmt(match.them)}</b> <small>${t("(first to +{n} wins)", { n: E.MATCH_SCORE })}</small></p>
      <button class="dlg-btn" type="button" data-next autofocus>${t(decided ? "See final result" : "Next round")}</button>
    </div>`;
  el.overlay.querySelector("[data-next]").addEventListener("click", () => {
    el.overlay.hidden = true;
    if (decided) return showMatchOver();
    match.round += 1;
    match.dealer = E.nextSeat(match.dealer);
    startRound();
  });
}

async function showMatchOver() {
  const token = run;
  const won = match.us >= E.MATCH_SCORE || match.them <= -E.MATCH_SCORE;
  window.DATAnalytics?.finishMatch({ result: won ? 'won' : 'lost' });
  if (won) await moments.play("win", { words: t("You win!") });
  if (token !== run) return;
  el.overlay.hidden = false;
  el.overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <p class="dlg-eyebrow">${t("Match complete")}</p>
      <h2 id="dlg-title" class="${won ? "good" : "bad"}">${t(won ? "You won the match! 🏆" : "The opponents won the match")}</h2>
      <p class="dlg-score">${t("Final:")} <b>${t("Us")} ${fmt(match.us)}</b> · <b>${t("Them")} ${fmt(match.them)}</b></p>
      <button class="dlg-btn" type="button" data-again autofocus>${t("Play again")}</button>
    </div>`;
  el.overlay.querySelector("[data-again]").addEventListener("click", newMatch);
}

function resetHints() {
  hintCard = hintTrump = null;
  hintBid = undefined;
  hintReveal = false;
  hintChallenge = undefined;
}

function startRound() {
  run++;
  moments.clear();
  bubbles = {};
  shownTrick = null;
  resetHints();
  state = deal ? deal.begin() : E.startRound(match.dealer);
  advance();
}

function newMatch(event) {
  if (!deal) window.DATAnalytics?.startMatch(event);
  match = { us: 0, them: 0, dealer: "WEST", round: 1 };
  el.overlay.hidden = true;
  startRound();
}

$("[data-new]").addEventListener("click", newMatch);
el.hint.addEventListener("click", onHint);
el.reveal.addEventListener("click", onReveal);
if (!deal?.already()) {
  if (keep?.resume()) advance();
  else newMatch();
}
