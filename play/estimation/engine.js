// Egyptian Estimation (Pocket Estimation rules) and computer players.
// Ported from the Android app's estimation-rules (EstimationEngine.kt, Scoring.kt,
// EstimationRules.kt defaults). Pure functions on plain objects, no DOM.
//
// Seats run anticlockwise: NORTH → WEST → SOUTH → EAST. Strains rank Clubs < Diamonds <
// Hearts < Spades < Sans (no trump). Rounds 1..openRounds have Dash Call + auction +
// estimates; the last five rounds use a fixed trump (Sans, ♠, ♥, ♦, ♣).

export const SEATS = ["NORTH", "WEST", "SOUTH", "EAST"];
export const SUITS = ["S", "H", "D", "C"];
export const STRAINS = ["C", "D", "H", "S", "N"]; // ascending; N = Sans
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
export const FIXED_TRACK = ["N", "S", "H", "D", "C"];
export const MODES = { QUICK: { openRounds: 5, label: "Quick Bola" }, CLASSIC: { openRounds: 13, label: "Classic Bola" } };

const RULES = {
  maxDash: 4, loneBidderMax: 12, riskDivisor: 2, superCallScoring: true, threeCallDouble: true,
  allLoseDoublesNext: true, carryStacks: true, maxFixedReplays: 20, withAnyCall: true, withChoose: true,
  onlyBonusForDashCalls: true, onlyWinnerForSuperCalls: true, onlyLoserForSuperCalls: true,
};

export const next = (seat) => SEATS[(SEATS.indexOf(seat) + 1) % 4];
export const orderFrom = (seat) => [0, 1, 2, 3].map((i) => SEATS[(SEATS.indexOf(seat) + i) % 4]);
export const rankOrder = (r) => RANKS.indexOf(r);
export const sameCard = (a, b) => a.suit === b.suit && a.rank === b.rank;
export const cardId = (c) => c.suit + c.rank;
export const strainIdx = (s) => STRAINS.indexOf(s);
const beats = (bid, contract) => bid.tricks > contract.tricks || (bid.tricks === contract.tricks && strainIdx(bid.strain) > strainIdx(contract.strain));
const total = (est) => Object.values(est).reduce((a, b) => a + b, 0);
const size = (o) => Object.keys(o).length;
const without = (o, k) => { const c = { ...o }; delete c[k]; return c; };
const sameBid = (a, b) => !!a && !!b && a.tricks === b.tricks && a.strain === b.strain;

export function shuffle(deck, rng = Math.random) {
  const a = deck.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sortHand(hand, trump = null) {
  // Alternate colours; the trump suit goes first.
  const base = ["S", "H", "C", "D"];
  const order = trump && trump !== "N" ? [trump, ...base.filter((s) => s !== trump)] : base;
  return hand.slice().sort((a, b) => order.indexOf(a.suit) - order.indexOf(b.suit) || rankOrder(b.rank) - rankOrder(a.rank));
}

// ── Game flow ────────────────────────────────────────────────────────────────

export function newGame(mode = "QUICK", rng = Math.random) {
  return newRound({ mode, round: 1, fixedLeft: FIXED_TRACK.slice(), scores: zeros(), carry: 1, results: [], fixedReplays: 0, rng });
}
const zeros = () => Object.fromEntries(SEATS.map((s) => [s, 0]));

function newRound({ mode, round, fixedLeft, scores, carry, results, fixedReplays, rng = Math.random }) {
  const first = SEATS[(round - 1) % 4];
  const deck = shuffle(SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank }))), rng);
  const hands = Object.fromEntries(SEATS.map((seat, i) => [seat, deck.filter((_, k) => k % 4 === i)]));
  const fixed = round > MODES[mode].openRounds ? fixedLeft[0] : null;
  const voids = SEATS.filter((s) => SUITS.some((suit) => !hands[s].some((c) => c.suit === suit)));
  return {
    mode, round, fixedLeft, first, hands, voids,
    phase: fixed ? "FIXED_ESTIMATE" : "DASH_CALL", turn: first,
    dashCallers: [], dashDecisions: 0, auctionLog: [], calls: [], activeBidders: [], followers: {}, stayedCalls: {},
    finalTurn: false, answerQueue: [], finishAfterAnswers: false,
    caller: null, contract: null, withPlayers: [], withFloors: {}, estimateQueue: [], estimates: {},
    lastEstimator: null, risks: 0, tricks: [], currentTrick: [], carry, scores, results,
    skipped: false, fixedTrump: fixed, superCaller: null, fixedReplays, lastTrick: null,
  };
}

export const totalRounds = (s) => MODES[s.mode].openRounds + 5 + s.fixedReplays;
export const estimateTotal = (s) => total(s.estimates);
export const taken = (s) => Object.fromEntries(SEATS.map((seat) => [seat, s.tricks.filter((t) => t.winner === seat).length]));

export function legalActions(s) {
  switch (s.phase) {
    case "DASH_CALL":
      return [{ type: "DASH", yes: false }, ...(s.dashCallers.length < RULES.maxDash ? [{ type: "DASH", yes: true }] : [])];
    case "AUCTION":
    case "ANSWER_RAISE":
      return auctionActions(s);
    case "WITH_CHOOSE":
    case "ESTIMATE":
      return estimates(s, s.withFloors[s.turn] ?? 0, s.contract.tricks);
    case "FIXED_ESTIMATE": {
      const supers = [];
      for (let n = 8; n <= 13; n++) for (const st of STRAINS) if (st !== s.fixedTrump) supers.push({ type: "SUPER", tricks: n, strain: st });
      return [...estimates(s, 0, 13), ...supers];
    }
    case "PLAY":
      return legalPlays(s.hands[s.turn], s.currentTrick).map((card) => ({ type: "PLAY", card }));
    case "ROUND_OVER":
      return [{ type: "NEXT" }];
    default:
      return [];
  }
}

function estimates(s, low, high) {
  const out = [];
  const zerosSoFar = s.dashCallers.length + Object.entries(s.estimates).filter(([k, v]) => v === 0 && !s.dashCallers.includes(k)).length;
  for (let n = low; n <= high; n++) {
    if (size(s.estimates) === 3 && total(s.estimates) + n === 13) continue;
    if (n === 0 && zerosSoFar >= RULES.maxDash) continue;
    out.push({ type: "EST", n });
  }
  return out;
}

/** The number the last estimator may not say (it would make the total 13), or null. */
export function forbiddenEstimate(s) {
  if (!["ESTIMATE", "WITH_CHOOSE", "FIXED_ESTIMATE"].includes(s.phase) || size(s.estimates) !== 3) return null;
  const n = 13 - total(s.estimates);
  return n >= 0 ? n : null;
}

function auctionActions(s) {
  const max = s.dashCallers.length === 3 ? RULES.loneBidderMax : 13;
  const opts = [];
  for (let n = 4; n <= max; n++) for (const strain of STRAINS) {
    const bid = { tricks: n, strain };
    if (!s.contract || beats(bid, s.contract)) opts.push({ type: "BID", tricks: n, strain });
  }
  if (s.caller && s.caller !== s.turn) opts.push({ type: "WITH" });
  opts.push({ type: "PASS" });
  const endsOnAnswer = s.phase === "ANSWER_RAISE" && s.finishAfterAnswers && s.answerQueue.length === 1;
  const ownFinal = s.phase === "AUCTION" && s.finalTurn && s.turn === s.caller;
  const hasFollowers = Object.values(s.followers).includes(s.caller);
  return opts.filter((a) => {
    const canEnd = a.type === "BID" ? ownFinal && !hasFollowers : ownFinal || endsOnAnswer;
    if (!canEnd) return true;
    const after = auctionStep(s, a);
    return !(size(after.estimates) === 4 && total(after.estimates) === 13);
  });
}

const actionKey = (a) => a.type === "PLAY" ? "PLAY" + cardId(a.card) : JSON.stringify(a);
export const isLegal = (s, a) => legalActions(s).some((x) => actionKey(x) === actionKey(a));

export function apply(s, a) {
  if (!isLegal(s, a)) throw new Error(`Illegal ${actionKey(a)} in ${s.phase}, round ${s.round}, turn ${s.turn}`);
  let r;
  switch (a.type) {
    case "DASH": r = dashStep(s, a.yes); break;
    case "BID": case "WITH": case "PASS": r = auctionStep({ ...s, auctionLog: [...s.auctionLog, { seat: s.turn, action: a }] }, a); break;
    case "EST": r = estimateStep(s, a.n); break;
    case "SUPER": {
      const bid = { tricks: a.tricks, strain: a.strain };
      r = advanceAuction({
        ...s, phase: "AUCTION", caller: s.turn, contract: bid, superCaller: s.turn, estimates: {}, lastEstimator: null, risks: 0,
        calls: [{ seat: s.turn, bid }], activeBidders: SEATS.slice(), auctionLog: [...s.auctionLog, { seat: s.turn, action: a }],
      }, s.turn);
      break;
    }
    case "PLAY": r = playStep(s, a.card); break;
    case "NEXT": return advanceRound(s);
  }
  return r.phase === "ROUND_OVER" && s.phase !== "ROUND_OVER" ? completeRound(r) : r;
}

function dashStep(s, yes) {
  const callers = yes ? [...s.dashCallers, s.turn] : s.dashCallers;
  const u = { ...s, dashCallers: callers, estimates: Object.fromEntries(callers.map((c) => [c, 0])), dashDecisions: s.dashDecisions + 1, turn: next(s.turn) };
  if (u.dashDecisions < 4) return u;
  if (callers.length === 4) return { ...u, phase: "ROUND_OVER", skipped: true };
  const active = SEATS.filter((x) => !callers.includes(x));
  return { ...u, phase: "AUCTION", activeBidders: active, turn: orderFrom(s.first).find((x) => active.includes(x)) };
}

function auctionStep(s, a) {
  const actor = s.turn;
  if (a.type === "BID") {
    const bid = { tricks: a.tricks, strain: a.strain };
    const oldTop = s.caller;
    const answering = s.phase === "ANSWER_RAISE";
    const raisingOwn = oldTop === actor;
    const queue = raisingOwn ? orderFrom(next(actor)).filter((x) => s.followers[x] === actor) : [];
    const following = Object.fromEntries(Object.entries(s.followers).filter(([k, v]) => v !== oldTop && k !== actor));
    let active = s.activeBidders.includes(actor) ? s.activeBidders.slice() : [...s.activeBidders, actor];
    if (answering && oldTop && !active.includes(oldTop)) active.push(oldTop);
    const raised = {
      ...s, caller: actor, contract: bid, calls: [...s.calls, { seat: actor, bid }], stayedCalls: without(s.stayedCalls, actor),
      followers: following, activeBidders: active, answerQueue: queue, phase: "AUCTION", finalTurn: false,
      finishAfterAnswers: raisingOwn && s.finalTurn,
    };
    if (queue.length) return { ...raised, phase: "ANSWER_RAISE", turn: queue[0] };
    if (raisingOwn && s.finalTurn) return finishAuction(raised);
    return advanceAuction(raised, actor);
  }
  // WITH or PASS
  if (s.phase === "AUCTION" && actor === s.caller && a.type === "PASS") return finishAuction(s);
  const joined = a.type === "WITH";
  let stayed = s.stayedCalls;
  if (joined) stayed = without(s.stayedCalls, actor);
  else if (s.phase === "ANSWER_RAISE") stayed = { ...s.stayedCalls, [actor]: s.calls.filter((c) => c.seat === actor).at(-1).bid };
  const u = {
    ...s, activeBidders: s.activeBidders.filter((x) => x !== actor),
    calls: joined ? [...s.calls, { seat: actor, bid: { ...s.contract } }] : s.calls,
    followers: joined ? { ...s.followers, [actor]: s.caller } : without(s.followers, actor),
    stayedCalls: stayed,
  };
  if (s.phase === "ANSWER_RAISE") {
    const remaining = s.answerQueue.slice(1);
    if (remaining.length) return { ...u, answerQueue: remaining, turn: remaining[0] };
    if (s.finishAfterAnswers) return finishAuction({ ...u, answerQueue: [] });
    return advanceAuction({ ...u, answerQueue: [], phase: "AUCTION" }, s.caller);
  }
  return advanceAuction(u, actor);
}

function advanceAuction(s, after) {
  const candidates = s.activeBidders.filter((x) => x !== s.caller);
  if (candidates.length) return { ...s, phase: "AUCTION", turn: orderFrom(next(after)).find((x) => candidates.includes(x)), finalTurn: false };
  if (!s.caller) return { ...s, phase: "ROUND_OVER", skipped: true };
  return { ...s, phase: "AUCTION", turn: s.caller, finalTurn: true };
}

function finishAuction(s) {
  const caller = s.caller;
  const bid = s.contract;
  const afterCaller = orderFrom(next(caller)).filter((x) => x !== caller);
  const withCalls = {};
  for (const seat of afterCaller) {
    const history = s.calls.filter((c) => c.seat === seat);
    const call = RULES.withAnyCall ? history.filter((c) => c.bid.strain === bid.strain).at(-1) : history.at(-1)?.bid.strain === bid.strain ? history.at(-1) : undefined;
    if (call) withCalls[seat] = call.bid;
  }
  const keep = Object.fromEntries(Object.entries(withCalls).filter(([seat, call]) => !RULES.withChoose || call.tricks === bid.tricks || sameBid(s.stayedCalls[seat], call)));
  const choose = afterCaller.filter((x) => x in withCalls && !(x in keep));
  const ordinary = afterCaller.filter((x) => !(x in withCalls) && !s.dashCallers.includes(x));
  const queue = [...choose, ...ordinary];
  const est = { ...Object.fromEntries(s.dashCallers.map((d) => [d, 0])), [caller]: bid.tricks, ...Object.fromEntries(Object.entries(keep).map(([k, v]) => [k, v.tricks])) };
  const u = {
    ...s, withPlayers: Object.keys(withCalls), withFloors: Object.fromEntries(choose.map((x) => [x, withCalls[x].tricks])),
    estimates: est, estimateQueue: queue, answerQueue: [], lastEstimator: null,
  };
  if (!queue.length) return beginPlay(u);
  return { ...u, phase: queue[0] in u.withFloors ? "WITH_CHOOSE" : "ESTIMATE", turn: queue[0] };
}

function estimateStep(s, n) {
  const est = { ...s.estimates, [s.turn]: n };
  if (s.phase === "FIXED_ESTIMATE") {
    const u = { ...s, estimates: est, lastEstimator: s.turn };
    if (size(est) < 4) return { ...u, turn: next(s.turn) };
    const order = orderFrom(s.first);
    const caller = order.reduce((b, x) => (est[x] > est[b] ? x : b), order[0]);
    const c = est[caller];
    return beginPlay({ ...u, caller, contract: { tricks: c, strain: s.fixedTrump }, withPlayers: SEATS.filter((x) => x !== caller && est[x] === c) });
  }
  const queue = s.estimateQueue.slice(1);
  const u = {
    ...s, estimates: est, estimateQueue: queue, lastEstimator: s.turn,
    withPlayers: n === s.contract.tricks && !s.withPlayers.includes(s.turn) ? [...s.withPlayers, s.turn] : s.withPlayers,
  };
  if (!queue.length) return beginPlay(u);
  return { ...u, turn: queue[0], phase: queue[0] in s.withFloors ? "WITH_CHOOSE" : "ESTIMATE" };
}

const beginPlay = (s) => ({ ...s, phase: "PLAY", turn: s.caller, risks: s.lastEstimator ? Math.floor(Math.abs(total(s.estimates) - 13) / RULES.riskDivisor) : 0 });

export function legalPlays(hand, trick) {
  if (!trick.length) return hand.slice();
  const led = trick[0].card.suit;
  const follow = hand.filter((c) => c.suit === led);
  return follow.length ? follow : hand.slice();
}

export function trickWinner(cards, strain) {
  const trump = strain === "N" ? null : strain;
  const led = cards[0].card.suit;
  const suit = trump && cards.some((p) => p.card.suit === trump) ? trump : led;
  return cards.filter((p) => p.card.suit === suit).reduce((b, p) => (rankOrder(p.card.rank) > rankOrder(b.card.rank) ? p : b)).seat;
}
/** Who is winning a trick in progress (null when empty). */
export function currentWinner(s) {
  if (!s.currentTrick.length) return null;
  const trump = s.contract.strain === "N" ? null : s.contract.strain;
  const led = s.currentTrick[0].card.suit;
  const suit = trump && s.currentTrick.some((p) => p.card.suit === trump) ? trump : led;
  return s.currentTrick.filter((p) => p.card.suit === suit).reduce((b, p) => (rankOrder(p.card.rank) > rankOrder(b.card.rank) ? p : b));
}

function playStep(s, card) {
  const hands = { ...s.hands, [s.turn]: s.hands[s.turn].filter((c) => !sameCard(c, card)) };
  const trick = [...s.currentTrick, { seat: s.turn, card }];
  if (trick.length < 4) return { ...s, hands, currentTrick: trick, turn: next(s.turn) };
  const winner = trickWinner(trick, s.contract.strain);
  const tricks = [...s.tricks, { cards: trick, winner }];
  return { ...s, hands, currentTrick: [], tricks, lastTrick: { cards: trick, winner }, turn: winner, phase: tricks.length === 13 ? "ROUND_OVER" : "PLAY" };
}

function completeRound(s) {
  const result = scoreRound(s);
  const scores = Object.fromEntries(SEATS.map((x) => [x, s.scores[x] + result.players[x].total]));
  const consumes = !!s.fixedTrump && (!result.trumpChanged || s.fixedReplays >= RULES.maxFixedReplays);
  const remaining = consumes ? s.fixedLeft.slice(1) : s.fixedLeft;
  return { ...s, results: [...s.results, result], scores, phase: remaining.length ? "ROUND_OVER" : "GAME_OVER" };
}

function advanceRound(s) {
  const result = s.results.at(-1);
  const replay = result.trumpChanged && s.fixedReplays < RULES.maxFixedReplays;
  const track = s.fixedTrump && !replay ? s.fixedLeft.slice(1) : s.fixedLeft;
  return newRound({ mode: s.mode, round: s.round + 1, fixedLeft: track, scores: s.scores, carry: result.carryOut, results: s.results, fixedReplays: s.fixedReplays + (replay ? 1 : 0) });
}

// ── Scoring (Pocket SCR-1…SCR-9) ─────────────────────────────────────────────

export const LINE_LABEL = {
  BASE: "Estimate", CALLER: "Caller", WITH: "With", RISK: "Risk", ONLY_WINNER: "Only winner",
  ONLY_LOSER: "Only loser", DASH_CALL: "Dash Call", SUPER_CALL: "Super call",
};

export function scoreRound(s) {
  const t = taken(s);
  const won = Object.fromEntries(SEATS.map((x) => [x, !s.skipped && s.estimates[x] === t[x]]));
  const winners = Object.values(won).filter(Boolean).length;
  const allLose = !s.skipped && winners === 0;
  const calls = 1 + s.withPlayers.length;
  const threeCallDouble = !s.skipped && RULES.threeCallDouble && calls >= 3;
  const multiplier = s.skipped || (allLose && RULES.allLoseDoublesNext) ? 0 : s.carry * (threeCallDouble ? 2 : 1);
  const over = total(s.estimates) > 13;
  const players = {};
  for (const x of SEATS) {
    const b = s.estimates[x] ?? 0;
    const tk = t[x];
    const win = won[x];
    const sign = win ? 1 : -1;
    const dash = s.dashCallers.includes(x);
    const caller = x === s.caller;
    const withP = s.withPlayers.includes(x);
    const superCall = (caller || withP) && b >= 8;
    const raw = [];
    if (!s.skipped) {
      if (RULES.superCallScoring && superCall) raw.push(["SUPER_CALL", win ? b * b : -Math.floor((b * b) / 2)]);
      else {
        if (!dash) raw.push(["BASE", win ? 10 + b : -Math.abs(b - tk)]);
        if (dash) raw.push(["DASH_CALL", sign * (over ? 25 : 33)]);
        if (caller || withP) raw.push([caller ? "CALLER" : "WITH", sign * 10]);
      }
      if (x === s.lastEstimator && s.risks > 0) raw.push(["RISK", sign * s.risks * 10]);
      const onlyAllowed = (!dash || RULES.onlyBonusForDashCalls) && (!superCall || (win ? RULES.onlyWinnerForSuperCalls : RULES.onlyLoserForSuperCalls));
      if (onlyAllowed && win && winners === 1) raw.push(["ONLY_WINNER", 10]);
      if (onlyAllowed && !win && winners === 3) raw.push(["ONLY_LOSER", -10]);
    }
    const lines = raw.map(([kind, raw]) => ({ kind, raw, points: raw * multiplier }));
    players[x] = { estimate: b, taken: tk, won: win, caller, with: withP, dash, superCall, lastEstimator: x === s.lastEstimator, risks: x === s.lastEstimator ? s.risks : 0, lines, total: lines.reduce((a, l) => a + l.points, 0) };
  }
  const carryOut = s.skipped || (allLose && RULES.allLoseDoublesNext) ? (RULES.carryStacks ? s.carry * 2 : 2) : 1;
  return {
    round: s.round, players, contract: s.contract, caller: s.caller, estimateTotal: total(s.estimates), over, risks: s.risks,
    skipped: s.skipped, allLose, threeCallDouble, carryIn: s.carry, carryOut, multiplier, fixed: !!s.fixedTrump,
    trumpChanged: !!s.fixedTrump && !!s.contract && s.contract.strain !== s.fixedTrump,
  };
}

export const RANK_NAMES = ["King", "Sub-King", "Sub-Kooz", "Kooz"];
/** Competition ranking with shared places on ties. */
export function finalRanks(s) {
  return Object.fromEntries(SEATS.map((x) => [x, SEATS.filter((y) => s.scores[y] > s.scores[x]).length]));
}

// ── Computer players ─────────────────────────────────────────────────────────
// Simple, readable heuristics: count likely tricks, bid/estimate that, then play to hit
// the estimate exactly (win while short, duck once made).

const HIGH = (r) => rankOrder(r);
function suitCards(hand, suit) { return hand.filter((c) => c.suit === suit).sort((a, b) => HIGH(b.rank) - HIGH(a.rank)); }

/** Expected tricks for a hand with the given strain as trump ("N" = no trump). */
export function expectedTricks(hand, strain) {
  const trump = strain === "N" ? null : strain;
  let e = 0;
  const trumps = trump ? suitCards(hand, trump).length : 0;
  let spareTrumps = Math.max(0, trumps - 3);
  for (const suit of SUITS) {
    const cards = suitCards(hand, suit);
    const len = cards.length;
    const has = (r) => cards.some((c) => c.rank === r);
    if (suit === trump) {
      e += (has("A") ? 1 : 0) + (has("K") && len >= 2 ? 0.85 : 0) + (has("Q") && len >= 3 ? 0.6 : 0) + (has("J") && len >= 4 ? 0.35 : 0);
      e += Math.max(0, len - 3) * 0.9;
      continue;
    }
    e += (has("A") ? (trump && len >= 6 ? 0.75 : 0.95) : 0) + (has("K") && len >= 2 ? (len >= 6 && trump ? 0.4 : 0.7) : has("K") ? 0.15 : 0) + (has("Q") && len >= 3 && len <= 5 ? 0.3 : 0);
    if (!trump && len >= 5 && (has("A") || has("K"))) e += (len - 4) * 0.55;
    if (trump && trumps >= 2) {
      const ruff = len === 0 ? 1 : len === 1 ? 0.5 : len === 2 ? 0.15 : 0;
      const use = Math.min(ruff, spareTrumps + (len === 0 ? 0.6 : 0.3));
      e += use;
      spareTrumps = Math.max(0, spareTrumps - use);
    }
  }
  return e;
}

function bestStrain(hand) {
  let best = { strain: "C", e: -1 };
  for (const st of STRAINS) {
    const e = expectedTricks(hand, st) + (st === "N" ? -0.3 : 0);
    if (e > best.e) best = { strain: st, e };
  }
  return best;
}

const pickClosest = (opts, target) => opts.reduce((b, o) => (Math.abs(o.n - target) < Math.abs(b.n - target) || (Math.abs(o.n - target) === Math.abs(b.n - target) && o.n < b.n) ? o : b));

export function chooseAction(s, seat = s.turn) {
  const legal = legalActions(s);
  const hand = s.hands[seat];
  switch (s.phase) {
    case "DASH_CALL": {
      const highs = hand.filter((c) => ["A", "K"].includes(c.rank)).length + hand.filter((c) => c.rank === "Q").length * 0.5;
      const maxLen = Math.max(...SUITS.map((x) => suitCards(hand, x).length));
      const dash = highs === 0 && maxLen <= 4 && expectedTricks(hand, "N") < 0.3 && hand.filter((c) => HIGH(c.rank) >= 9).length <= 1;
      return legal.find((a) => a.yes === dash) || legal[0];
    }
    case "AUCTION":
    case "ANSWER_RAISE": {
      const best = bestStrain(hand);
      const want = Math.round(best.e);
      if (s.phase === "AUCTION" && s.finalTurn && s.turn === s.caller) return legal.find((a) => a.type === "PASS") || legal[0];
      const withA = legal.find((a) => a.type === "WITH");
      if (withA && s.contract) {
        const fit = expectedTricks(hand, s.contract.strain);
        if (fit >= s.contract.tricks - 0.25 && s.contract.tricks <= 6) return withA;
      }
      if (want >= 4) {
        const bids = legal.filter((a) => a.type === "BID" && a.tricks <= want && (a.strain === best.strain || expectedTricks(hand, a.strain) >= a.tricks - 0.2));
        if (bids.length) {
          const own = bids.filter((a) => a.strain === best.strain);
          return (own.length ? own : bids)[0];
        }
      }
      return legal.find((a) => a.type === "PASS") || legal[0];
    }
    case "WITH_CHOOSE":
    case "ESTIMATE":
    case "FIXED_ESTIMATE": {
      const strain = s.phase === "FIXED_ESTIMATE" ? s.fixedTrump : s.contract.strain;
      let target = expectedTricks(hand, strain);
      if (s.phase !== "FIXED_ESTIMATE") target -= 0.25; // the Caller leads and has the trump length
      const ests = legal.filter((a) => a.type === "EST");
      return pickClosest(ests, Math.max(0, target));
    }
    case "PLAY":
      return { type: "PLAY", card: chooseCard(s, seat) };
    default:
      return legal[0];
  }
}

export function chooseCard(s, seat = s.turn) {
  const hand = s.hands[seat];
  const legal = legalPlays(hand, s.currentTrick);
  if (legal.length === 1) return legal[0];
  const trump = s.contract.strain === "N" ? null : s.contract.strain;
  const need = (s.estimates[seat] ?? 0) - taken(s)[seat];
  const left = 13 - s.tricks.length;
  const wantWin = need > 0;
  const urgent = need >= left; // must win every remaining trick
  const power = (c) => (c.suit === trump ? 100 : 0) + HIGH(c.rank);
  const asc = (a, b) => power(a) - power(b);
  const sorted = legal.slice().sort(asc);

  if (!s.currentTrick.length) {
    // Leading
    if (wantWin) {
      const aces = sorted.filter((c) => c.rank === "A" && c.suit !== trump);
      if (aces.length && !urgent) return aces[aces.length - 1];
      const trumps = sorted.filter((c) => c.suit === trump);
      if (trumps.length >= 3) return trumps[trumps.length - 1];
      const kings = sorted.filter((c) => c.rank === "K" && suitCards(hand, c.suit).length >= 2 && c.suit !== trump);
      if (kings.length) return kings[0];
      return sorted[sorted.length - 1];
    }
    // Ducking: lead the lowest card of the longest non-trump suit.
    const side = sorted.filter((c) => c.suit !== trump);
    const pool = side.length ? side : sorted;
    return pool.slice().sort((a, b) => HIGH(a.rank) - HIGH(b.rank) || suitCards(hand, b.suit).length - suitCards(hand, a.suit).length)[0];
  }

  const winning = currentWinner(s);
  const led = s.currentTrick[0].card.suit;
  const winsIt = (c) => {
    const w = winning.card;
    if (c.suit === w.suit) return HIGH(c.rank) > HIGH(w.rank);
    return c.suit === trump && w.suit !== trump;
  };
  const winners = sorted.filter(winsIt);
  const losers = sorted.filter((c) => !winsIt(c));
  const lastToPlay = s.currentTrick.length === 3;
  if (wantWin) {
    if (winners.length) {
      // Last seat: cheapest winner. Earlier: a solid winner (highest of the led suit) or cheapest trump.
      if (lastToPlay) return winners[0];
      const followWin = winners.filter((c) => c.suit === led);
      return followWin.length ? followWin[followWin.length - 1] : winners[0];
    }
    // Can't win: throw the least useful card.
    return losers.slice().sort((a, b) => HIGH(a.rank) - HIGH(b.rank))[0];
  }
  // Avoid winning: highest card that still loses, else forced to win — dump the biggest.
  if (losers.length) return losers.slice().sort((a, b) => power(b) - power(a))[0];
  return sorted[sorted.length - 1];
}
