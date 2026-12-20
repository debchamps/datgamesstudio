// Gin Rummy rules for the browser game: two players, ten cards each, after pagat.com and the
// DAT Games Android app (gin-rules GinConfig): knock at 10 or less, gin +25, big gin +31,
// undercut +25, game bonus 100 (200 on a shutout), 25 per hand won, void when two stock cards remain.
// Seat 0 is the human, seat 1 the computer.

export const SUITS = ["S", "H", "D", "C"];
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const MODES = {
  CLASSIC: { label: "Classic", target: 100, blurb: "Knock at 10 or less" },
  QUICK: { label: "Quick", target: 50, blurb: "Classic rules, first to 50" },
  OKLAHOMA: { label: "Oklahoma", target: 150, blurb: "The upcard sets the knock limit" },
  STRAIGHT: { label: "Straight Gin", target: 100, blurb: "Gin is the only way out" },
};
export const RULES = { ginBonus: 25, bigGinBonus: 31, undercutBonus: 25, gameBonus: 100, boxBonus: 25, stockEnd: 2 };

export const value = (c) => Math.min(c.r, 10);
export const isRed = (c) => c.s === "H" || c.s === "D";
export const rankName = (c) => RANKS[c.r - 1];
const byRankSuit = (a, b) => a.r - b.r || SUITS.indexOf(a.s) - SUITS.indexOf(b.s);
const bySuitRank = (a, b) => SUITS.indexOf(a.s) - SUITS.indexOf(b.s) || a.r - b.r;

function makeDeck() {
  const deck = [];
  for (const s of SUITS) for (let r = 1; r <= 13; r++) deck.push({ r, s, id: `${RANKS[r - 1]}${s}` });
  return deck;
}

function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ── Melds ────────────────────────────────────────────────────────────────────

/** Every set (3 or 4 of a rank) and run (3+ in a suit, ace low) inside `cards`, as index lists. */
function candidateMelds(cards) {
  const melds = [];
  const ranks = new Map();
  cards.forEach((c, i) => { if (!ranks.has(c.r)) ranks.set(c.r, []); ranks.get(c.r).push(i); });
  for (const idx of ranks.values()) {
    if (idx.length >= 3) melds.push(idx.slice());
    if (idx.length === 4) for (let skip = 0; skip < 4; skip++) melds.push(idx.filter((_, k) => k !== skip));
  }
  for (const s of SUITS) {
    const bySlot = new Map();
    cards.forEach((c, i) => { if (c.s === s) bySlot.set(c.r, i); });
    for (let start = 1; start <= 11; start++) {
      const run = [];
      for (let r = start; r <= 13 && bySlot.has(r); r++) {
        run.push(bySlot.get(r));
        if (run.length >= 3) melds.push(run.slice());
      }
    }
  }
  return melds.map((m) => ({ idx: m, mask: m.reduce((a, i) => a | (1 << i), 0) }));
}

/**
 * Minimum-deadwood arrangement of `cards`.
 * Returns { deadwood, melds: Card[][], unmatched: Card[], alternatives: [{melds, unmatched}] }.
 */
export function analyze(cards, altLimit = 0) {
  const n = cards.length;
  const melds = candidateMelds(cards);
  const memo = new Map();
  const best = (mask) => {
    if (mask === 0) return 0;
    if (memo.has(mask)) return memo.get(mask);
    let low = 0;
    while (!(mask & (1 << low))) low++;
    let v = value(cards[low]) + best(mask & ~(1 << low));
    for (const m of melds) {
      if ((m.mask & (1 << low)) && (m.mask & mask) === m.mask) v = Math.min(v, best(mask & ~m.mask));
    }
    memo.set(mask, v);
    return v;
  };
  const full = (1 << n) - 1;
  const deadwood = best(full);

  // Walk every optimal path (bounded) to recover arrangements.
  const out = [];
  const limit = Math.max(1, altLimit + 1);
  const walk = (mask, picked, loose) => {
    if (out.length >= limit) return;
    if (mask === 0) { out.push({ melds: picked.slice(), unmatched: loose.slice() }); return; }
    let low = 0;
    while (!(mask & (1 << low))) low++;
    const target = best(mask);
    for (const m of melds) {
      if ((m.mask & (1 << low)) && (m.mask & mask) === m.mask && best(mask & ~m.mask) === target) {
        picked.push(m.idx);
        walk(mask & ~m.mask, picked, loose);
        picked.pop();
      }
    }
    if (value(cards[low]) + best(mask & ~(1 << low)) === target) {
      loose.push(low);
      walk(mask & ~(1 << low), picked, loose);
      loose.pop();
    }
  };
  walk(full, [], []);
  const toCards = (g) => ({
    melds: g.melds.map((m) => m.map((i) => cards[i]).sort(meldOrder)),
    unmatched: g.unmatched.map((i) => cards[i]).sort(byRankSuit),
  });
  const groupings = out.map(toCards);
  return { deadwood, ...groupings[0], alternatives: groupings.slice(1) };
}

export const deadwood = (cards) => analyze(cards).deadwood;

function meldOrder(a, b) { return a.r - b.r || SUITS.indexOf(a.s) - SUITS.indexOf(b.s); }
export const isRun = (meld) => meld.length >= 3 && meld.every((c) => c.s === meld[0].s) && meld[0].r !== meld[1].r;

/** All ways to split `cards` into melds plus loose cards (used for the defender, who may lay off). */
function allGroupings(cards) {
  const melds = candidateMelds(cards);
  const out = [];
  const walk = (mask, picked) => {
    if (out.length > 400) return;
    if (mask === 0) { out.push(picked.slice()); return; }
    let low = 0;
    while (!(mask & (1 << low))) low++;
    for (const m of melds) {
      if ((m.mask & (1 << low)) && (m.mask & mask) === m.mask) { picked.push(m); walk(mask & ~m.mask, picked); picked.pop(); }
    }
    walk(mask & ~(1 << low), picked); // low card left loose
  };
  walk((1 << cards.length) - 1, []);
  return out.map((ms) => {
    const used = ms.reduce((a, m) => a | m.mask, 0);
    return {
      melds: ms.map((m) => m.idx.map((i) => cards[i]).sort(meldOrder)),
      unmatched: cards.filter((_, i) => !(used & (1 << i))),
    };
  });
}

function fits(card, meld) {
  if (isRun(meld)) {
    if (card.s !== meld[0].s) return false;
    return card.r === meld[0].r - 1 || card.r === meld[meld.length - 1].r + 1;
  }
  return meld.length === 3 && card.r === meld[0].r;
}

/** Lay off as many loose cards as possible onto the knocker's melds. Returns the lowest remaining count. */
function layOff(knockerMelds, loose) {
  let bestResult = { count: loose.reduce((a, c) => a + value(c), 0), layoffs: [], left: loose };
  const search = (melds, left, layoffs) => {
    const count = left.reduce((a, c) => a + value(c), 0);
    if (count < bestResult.count) bestResult = { count, layoffs: layoffs.slice(), left: left.slice() };
    for (let i = 0; i < left.length; i++) {
      for (let m = 0; m < melds.length; m++) {
        if (!fits(left[i], melds[m])) continue;
        const next = melds.slice();
        next[m] = [...melds[m], left[i]].sort(meldOrder);
        layoffs.push({ card: left[i], meld: m });
        search(next, left.filter((_, k) => k !== i), layoffs);
        layoffs.pop();
      }
    }
  };
  search(knockerMelds.map((m) => m.slice()), loose, []);
  return bestResult;
}

/** The defender's best reply: own melds plus lay-offs (none against gin). */
export function bestDefence(hand, knockerMelds, allowLayoffs) {
  let best = null;
  for (const g of allGroupings(hand)) {
    const r = allowLayoffs ? layOff(knockerMelds, g.unmatched) : { count: g.unmatched.reduce((a, c) => a + value(c), 0), layoffs: [], left: g.unmatched };
    if (!best || r.count < best.count || (r.count === best.count && g.melds.length > best.melds.length)) {
      best = { melds: g.melds, layoffs: r.layoffs, deadwood: r.left.slice().sort(byRankSuit), count: r.count };
    }
  }
  return best;
}

// ── Match state ──────────────────────────────────────────────────────────────

export function newMatch(mode = "CLASSIC", rng = Math.random) {
  const state = {
    mode, rng, scores: [0, 0], boxes: [0, 0], handNumber: 0, history: [],
    dealer: rng() < 0.5 ? 0 : 1, phase: "HAND_OVER", toAct: 0,
    hands: [[], []], stock: [], discard: [], upcard: null, takenFromDiscard: null,
    last: null, match: null, memory: freshMemory(),
  };
  return deal(state, state.dealer);
}

function freshMemory() {
  // What each seat has seen the other pick up from, or throw onto, the discard pile.
  return { picked: [[], []], thrown: [[], []] };
}

export function deal(state, dealer) {
  const deck = shuffle(makeDeck(), state.rng);
  const nonDealer = 1 - dealer;
  const hands = [[], []];
  for (let i = 0; i < 10; i++) { hands[nonDealer].push(deck.pop()); hands[dealer].push(deck.pop()); }
  const upcard = deck.pop();
  Object.assign(state, {
    dealer, hands, stock: deck, discard: [upcard], upcard, takenFromDiscard: null,
    phase: "UPCARD_NON_DEALER", toAct: nonDealer, handNumber: state.handNumber + 1, last: null,
    memory: freshMemory(), turns: 0,
  });
  return state;
}

export function knockLimit(state) {
  if (state.mode === "STRAIGHT") return 0;
  if (state.mode === "OKLAHOMA" && state.upcard) return state.upcard.r === 1 ? 0 : value(state.upcard);
  return 10;
}
export const doubled = (state) => state.mode === "OKLAHOMA" && state.upcard?.s === "S";
export const target = (state) => MODES[state.mode].target;
export const discardTop = (state) => state.discard[state.discard.length - 1] || null;

/** Discards that leave deadwood at or under the knock limit, best first. */
export function knockOptions(state, seat = state.toAct) {
  if (state.phase !== "DISCARD" || state.toAct !== seat) return [];
  const limit = knockLimit(state);
  const hand = state.hands[seat];
  return hand
    .filter((c) => c.id !== state.takenFromDiscard)
    .map((c) => ({ card: c, deadwood: deadwood(hand.filter((x) => x !== c)) }))
    .filter((o) => o.deadwood <= limit)
    .sort((a, b) => a.deadwood - b.deadwood || value(b.card) - value(a.card));
}
export const canBigGin = (state, seat = state.toAct) =>
  state.phase === "DISCARD" && state.toAct === seat && state.hands[seat].length === 11 && deadwood(state.hands[seat]) === 0;

/**
 * Apply one action for `seat`. Actions: TAKE_UPCARD, PASS, DRAW_STOCK, DRAW_DISCARD,
 * DISCARD {card}, KNOCK {card} (gin when the rest has no deadwood), BIG_GIN.
 * Returns an event object describing what happened, or throws on an illegal move.
 */
export function act(state, seat, action) {
  if (seat !== state.toAct) throw new Error("not your turn");
  const p = state.phase;
  const hand = state.hands[seat];
  const mem = state.memory;
  switch (action.type) {
    case "TAKE_UPCARD": {
      if (p !== "UPCARD_NON_DEALER" && p !== "UPCARD_DEALER") throw new Error("wrong phase");
      const card = state.discard.pop();
      hand.push(card);
      mem.picked[seat].push(card);
      Object.assign(state, { phase: "DISCARD", takenFromDiscard: card.id });
      return { type: "took", seat, card, from: "discard" };
    }
    case "PASS": {
      if (p === "UPCARD_NON_DEALER") Object.assign(state, { phase: "UPCARD_DEALER", toAct: state.dealer });
      else if (p === "UPCARD_DEALER") Object.assign(state, { phase: "FIRST_STOCK_DRAW", toAct: 1 - state.dealer });
      else throw new Error("wrong phase");
      return { type: "passed", seat };
    }
    case "DRAW_STOCK": {
      if (p !== "DRAW" && p !== "FIRST_STOCK_DRAW") throw new Error("wrong phase");
      const card = state.stock.pop();
      hand.push(card);
      Object.assign(state, { phase: "DISCARD", takenFromDiscard: null });
      return { type: "took", seat, card, from: "stock" };
    }
    case "DRAW_DISCARD": {
      if (p !== "DRAW" || !state.discard.length) throw new Error("wrong phase");
      const card = state.discard.pop();
      hand.push(card);
      mem.picked[seat].push(card);
      Object.assign(state, { phase: "DISCARD", takenFromDiscard: card.id });
      return { type: "took", seat, card, from: "discard" };
    }
    case "DISCARD": {
      if (p !== "DISCARD") throw new Error("wrong phase");
      const card = hand.find((c) => c.id === action.card.id);
      if (!card) throw new Error("not in hand");
      if (card.id === state.takenFromDiscard) throw new Error("rediscard");
      hand.splice(hand.indexOf(card), 1);
      state.discard.push(card);
      mem.thrown[seat].push(card);
      mem.picked[seat] = mem.picked[seat].filter((c) => c.id !== card.id);
      state.takenFromDiscard = null;
      state.turns++;
      if (state.stock.length <= RULES.stockEnd) {
        state.last = { end: "VOID", winner: null, points: 0 };
        Object.assign(state, { phase: "HAND_OVER", toAct: state.dealer });
        return { type: "discarded", seat, card, void: true };
      }
      Object.assign(state, { phase: "DRAW", toAct: 1 - seat });
      return { type: "discarded", seat, card };
    }
    case "KNOCK": {
      if (p !== "DISCARD") throw new Error("wrong phase");
      const card = hand.find((c) => c.id === action.card.id);
      if (!card || card.id === state.takenFromDiscard) throw new Error("bad knock card");
      const rest = hand.filter((c) => c !== card);
      if (deadwood(rest) > knockLimit(state)) throw new Error("deadwood too high");
      hand.splice(hand.indexOf(card), 1);
      state.discard.push(card);
      state.takenFromDiscard = null;
      return { type: "knocked", seat, card, result: settle(state, seat, rest, false) };
    }
    case "BIG_GIN": {
      if (!canBigGin(state, seat)) throw new Error("not big gin");
      return { type: "knocked", seat, card: null, result: settle(state, seat, hand.slice(), true) };
    }
    default:
      throw new Error(`unknown action ${action.type}`);
  }
}

function settle(state, knocker, knockerHand, bigGin) {
  const defender = 1 - knocker;
  const a = analyze(knockerHand, 15);
  const gin = a.deadwood === 0;
  const candidates = gin ? [{ melds: a.melds, unmatched: a.unmatched }] : [{ melds: a.melds, unmatched: a.unmatched }, ...a.alternatives];
  let chosen = null;
  for (const g of candidates) {
    const defence = bestDefence(state.hands[defender], g.melds, !gin);
    const k = a.deadwood;
    const gain = gin ? (bigGin ? RULES.bigGinBonus : RULES.ginBonus) + defence.count
      : defence.count > k ? defence.count - k : -(k - defence.count + RULES.undercutBonus);
    if (!chosen || gain > chosen.gain) chosen = { g, defence, gain };
  }
  const factor = doubled(state) ? 2 : 1;
  let end; let winner; let bonus = 0;
  if (bigGin) { end = "BIG_GIN"; winner = knocker; bonus = RULES.bigGinBonus; }
  else if (gin) { end = "GIN"; winner = knocker; bonus = RULES.ginBonus; }
  else if (chosen.gain > 0) { end = "KNOCK"; winner = knocker; }
  else { end = "UNDERCUT"; winner = defender; bonus = RULES.undercutBonus; }
  const points = Math.abs(chosen.gain) * factor;
  const result = {
    end, knocker, defender, winner, points, bonus: bonus * factor, doubled: factor === 2,
    knockerMelds: chosen.g.melds, knockerDeadwood: chosen.g.unmatched, knockerCount: a.deadwood,
    defenderMelds: chosen.defence.melds, layoffs: chosen.defence.layoffs.map((l) => ({ card: l.card, meld: l.meld })),
    defenderDeadwood: chosen.defence.deadwood, defenderCount: chosen.defence.count,
  };
  state.scores[winner] += points;
  state.boxes[winner] += 1;
  state.last = result;
  state.history.push({ hand: state.handNumber, winner, points, end });
  Object.assign(state, { phase: "HAND_OVER", toAct: winner });
  if (state.scores[winner] >= target(state)) {
    const loser = 1 - winner;
    const shutout = state.scores[loser] === 0;
    const gameBonus = RULES.gameBonus * (shutout ? 2 : 1);
    const box = state.boxes.map((b) => b * RULES.boxBonus);
    const final = [0, 1].map((s) => state.scores[s] + box[s] + (s === winner ? gameBonus : 0));
    state.match = { winner, gameBonus, shutout, box, final };
    state.phase = "MATCH_OVER";
  }
  return result;
}

/** Deal the next hand: after a void the same dealer deals again, otherwise the winner deals. */
export function nextHand(state) {
  if (state.phase !== "HAND_OVER") throw new Error("hand not over");
  const dealer = state.last?.end === "VOID" ? state.dealer : state.last.winner;
  return deal(state, dealer);
}

// ── Computer player and hints ────────────────────────────────────────────────

/** Cards `seat` cannot see: not in its hand, not in the discard pile, not known to be held by the other side. */
function unseen(state, seat) {
  const known = new Set([...state.hands[seat], ...state.discard, ...state.memory.picked[1 - seat]].map((c) => c.id));
  return makeDeck().filter((c) => !known.has(c.id));
}

/** How many unseen cards would turn a loose card into (part of) a meld. */
function potential(cards, pool) {
  const a = analyze(cards);
  let score = 0;
  for (const u of a.unmatched) {
    for (const x of pool) {
      if (x.r === u.r) score += cards.some((c) => c !== u && c.r === u.r) ? 1 : 0.35;
      else if (x.s === u.s && Math.abs(x.r - u.r) <= 2) {
        const mid = Math.abs(x.r - u.r) === 1 ? 1 : 0.5;
        score += cards.some((c) => c !== u && c.s === u.s && Math.abs(c.r - u.r) <= 2) ? mid : mid * 0.35;
      }
    }
  }
  return score;
}

/** Risk of feeding the other player: cards near what they picked up, minus what they threw away. */
function danger(state, seat, card) {
  const opp = 1 - seat;
  let d = 0;
  for (const p of state.memory.picked[opp]) {
    if (p.r === card.r) d += 3;
    else if (p.s === card.s && Math.abs(p.r - card.r) <= 2) d += Math.abs(p.r - card.r) === 1 ? 3 : 1.5;
  }
  for (const t of state.memory.thrown[opp]) {
    if (t.r === card.r) d -= 1;
    else if (t.s === card.s && Math.abs(t.r - card.r) === 1) d -= 0.5;
  }
  return d;
}

/** Best card to discard from an 11-card hand, with the deadwood it leaves. */
export function bestDiscard(state, seat) {
  const hand = state.hands[seat];
  const pool = unseen(state, seat);
  const late = state.stock.length < 12;
  let best = null;
  for (const c of hand) {
    if (c.id === state.takenFromDiscard) continue;
    const rest = hand.filter((x) => x !== c);
    const dw = deadwood(rest);
    const score = dw - 0.18 * potential(rest, pool) + (late ? 1.2 : 0.7) * danger(state, seat, c);
    if (!best || score < best.score - 1e-9 || (Math.abs(score - best.score) < 1e-9 && value(c) > value(best.card))) {
      best = { card: c, deadwood: dw, score };
    }
  }
  return best;
}

/** Would the top discard improve this hand? It must end up inside a meld and lower the deadwood. */
function wantsDiscard(state, seat) {
  const top = discardTop(state);
  if (!top) return false;
  const hand = state.hands[seat];
  const now = deadwood(hand);
  const withTop = [...hand, top];
  let bestDw = Infinity; let keepsTopInMeld = false;
  for (const c of hand) {
    const rest = withTop.filter((x) => x !== c);
    const a = analyze(rest);
    if (a.deadwood < bestDw) { bestDw = a.deadwood; keepsTopInMeld = a.melds.some((m) => m.includes(top)); }
  }
  return keepsTopInMeld && bestDw < now;
}

/** The move the computer makes (also used for the player's hint). */
export function botMove(state, seat = state.toAct) {
  switch (state.phase) {
    case "UPCARD_NON_DEALER":
    case "UPCARD_DEALER":
      return { type: wantsDiscard(state, seat) ? "TAKE_UPCARD" : "PASS" };
    case "FIRST_STOCK_DRAW":
      return { type: "DRAW_STOCK" };
    case "DRAW":
      return { type: wantsDiscard(state, seat) || !state.stock.length ? "DRAW_DISCARD" : "DRAW_STOCK" };
    case "DISCARD": {
      if (canBigGin(state, seat)) return { type: "BIG_GIN" };
      const knock = knockOptions(state, seat)[0];
      if (knock && (knock.deadwood === 0 || shouldKnock(state, seat, knock))) return { type: "KNOCK", card: knock.card, deadwood: knock.deadwood };
      const d = bestDiscard(state, seat);
      return { type: "DISCARD", card: d.card, deadwood: d.deadwood };
    }
    default:
      return null;
  }
}

function shouldKnock(state, seat, knock) {
  // Knock as soon as allowed, but with a very low count early in the hand, hold for gin once.
  if (knock.deadwood <= 1 && state.stock.length > 22 && state.turns < 6) return false;
  return true;
}

export function cardsLeftInStock(state) { return state.stock.length; }
export { byRankSuit, bySuitRank };
