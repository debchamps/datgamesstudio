// Baloot and Belote rules engine and computer players, ported from the Android app
// (baloot-rules: BalootCards.kt, Projects.kt, BeloteRules.kt, BalootRules.kt, BalootEngine.kt).
// Classic turn-up Belote and Saudi Baloot (Sun / Hokum / Ashkal). The browser version has no
// doubling ladder (Double to Gahwa) and no Ekka call. Pure functions, no DOM.

export const SEATS = ["SOUTH", "EAST", "NORTH", "WEST"]; // anticlockwise play order
export const SUITS = ["S", "H", "D", "C"];
export const RANKS = ["7", "8", "9", "10", "J", "Q", "K", "A"];
export const BELOTE_TARGET = 501;
export const BALOOT_TARGET = 152;

export const nextSeat = (s) => SEATS[(SEATS.indexOf(s) + 1) % 4];
export const opposite = (s) => SEATS[(SEATS.indexOf(s) + 2) % 4];
export const teamOf = (s) => (s === "SOUTH" || s === "NORTH" ? 1 : 2); // 1 = you + partner
export const sameCard = (a, b) => a.suit === b.suit && a.rank === b.rank;
export const cardId = (c) => c.suit + c.rank;

export const makeDeck = () => SUITS.flatMap((suit) => RANKS.map((rank) => ({ suit, rank })));
export function shuffle(deck, rng = Math.random) {
  const a = deck.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Three card orders (lowest first): trump, plain-suit trick order, and declaration order.
const TRUMP_ORDER = ["7", "8", "Q", "K", "10", "A", "9", "J"];
const PLAIN_ORDER = ["7", "8", "9", "J", "Q", "K", "10", "A"];
const SEQ_ORDER = ["7", "8", "9", "10", "J", "Q", "K", "A"];
export const seqIndex = (rank) => SEQ_ORDER.indexOf(rank);

/** Strength for winning a trick. trump is null in Sun (no trumps). */
export const trickRank = (c, trump) => (c.suit === trump ? 100 + TRUMP_ORDER.indexOf(c.rank) : PLAIN_ORDER.indexOf(c.rank));

export function cardPoints(c, trump) {
  if (c.suit === trump) return { J: 20, 9: 14, A: 11, 10: 10, K: 4, Q: 3 }[c.rank] || 0;
  return { A: 11, 10: 10, K: 4, Q: 3, J: 2 }[c.rank] || 0;
}

export function sortHand(hand, trump = null) {
  const order = SUITS.slice().sort((a, b) => (a === trump ? -1 : b === trump ? 1 : 0));
  return hand.slice().sort((a, b) => order.indexOf(a.suit) - order.indexOf(b.suit) || trickRank(b, trump) - trickRank(a, trump));
}

/** The card currently winning a (possibly incomplete) trick. */
export function currentWinner(trick, trump) {
  if (!trick.length) return null;
  const led = trick[0].card.suit;
  return trick.filter((p) => p.card.suit === led || p.card.suit === trump).reduce((b, p) => (trickRank(p.card, trump) > trickRank(b.card, trump) ? p : b));
}

// ── Projects (declarations) ──────────────────────────────────────────────────

const proj = (kind, cards) => ({ kind, cards, length: cards.length, topRank: cards.reduce((b, c) => (seqIndex(c.rank) > seqIndex(b.rank) ? c : b)).rank, suit: kind === "SEQ" ? cards[0].suit : null });

function candidates(hand) {
  const out = [];
  let runId = 0;
  for (const suit of SUITS) {
    const idx = hand.filter((c) => c.suit === suit).map((c) => seqIndex(c.rank)).sort((a, b) => a - b);
    let start = 0;
    while (start < idx.length) {
      let end = start;
      while (end + 1 < idx.length && idx[end + 1] === idx[end] + 1) end++;
      if (end - start + 1 >= 3) {
        const id = runId++;
        for (let a = start; a <= end; a++) for (let b = a + 2; b <= end; b++) {
          const cards = [];
          for (let k = a; k <= b; k++) cards.push({ suit, rank: SEQ_ORDER[idx[k]] });
          out.push({ project: proj("SEQ", cards), runId: id });
        }
      }
      start = end + 1;
    }
  }
  for (const rank of RANKS) {
    const four = hand.filter((c) => c.rank === rank);
    if (four.length === 4) out.push({ project: proj("FOUR", four), runId: -1 });
  }
  return out;
}

/** The non-overlapping set of melds with the highest total value (at most one piece per run). */
export function bestSet(hand, value) {
  const cands = candidates(hand).filter((c) => value(c.project) > 0);
  let best = [];
  let bestValue = 0;
  const search = (i, chosen, used, total) => {
    if (total > bestValue) { bestValue = total; best = chosen; }
    for (let j = i; j < cands.length; j++) {
      const c = cands[j];
      if (c.project.cards.some((x) => used.has(cardId(x)))) continue;
      if (c.runId >= 0 && chosen.some((o) => o.runId === c.runId)) continue;
      search(j + 1, [...chosen, c], new Set([...used, ...c.project.cards.map(cardId)]), total + value(c.project));
    }
  };
  search(0, [], new Set(), 0);
  return best.map((c) => c.project);
}

const holdsKingQueen = (hand, trump) => !!trump && hand.some((c) => c.suit === trump && c.rank === "K") && hand.some((c) => c.suit === trump && c.rank === "Q");

function winningTeam(held, seatOrder, beats) {
  if (!held.length) return null;
  const best = held.reduce((a, b) => (beats(a.project, b.project) ? a : beats(b.project, a.project) ? b : seatOrder.indexOf(a.player) <= seatOrder.indexOf(b.player) ? a : b));
  return teamOf(best.player);
}

// ── Belote rules ─────────────────────────────────────────────────────────────

export const beloteValue = (p) => {
  if (p.kind === "SEQ") return p.length >= 5 ? 100 : p.length === 4 ? 50 : 20;
  return { J: 200, 9: 150, A: 100, 10: 100, K: 100, Q: 100 }[p.topRank] || 0;
};
const CARRE_ORDER = ["Q", "K", "10", "A", "9", "J"];
function beloteBeats(a, b, trump) {
  const ac = a.kind === "FOUR";
  const bc = b.kind === "FOUR";
  if (ac !== bc) return ac;
  if (ac) return CARRE_ORDER.indexOf(a.topRank) > CARRE_ORDER.indexOf(b.topRank);
  const la = Math.min(a.length, 5);
  const lb = Math.min(b.length, 5);
  if (la !== lb) return la > lb;
  if (seqIndex(a.topRank) !== seqIndex(b.topRank)) return seqIndex(a.topRank) > seqIndex(b.topRank);
  return a.suit === trump && b.suit !== trump;
}

function beloteLegal(hand, trick, trump, seat) {
  if (!trick.length) return hand;
  const led = trick[0].card.suit;
  const trumps = hand.filter((c) => c.suit === trump);
  const highTrump = trick.filter((p) => p.card.suit === trump).reduce((m, p) => Math.max(m, trickRank(p.card, trump)), -1);
  const ofLed = hand.filter((c) => c.suit === led);
  if (ofLed.length) {
    if (led !== trump || highTrump < 0) return ofLed;
    const over = ofLed.filter((c) => trickRank(c, trump) > highTrump);
    return over.length ? over : ofLed;
  }
  if (currentWinner(trick, trump).player === opposite(seat)) return hand;
  if (!trumps.length) return hand;
  if (highTrump < 0) return trumps;
  const over = trumps.filter((c) => trickRank(c, trump) > highTrump);
  return over.length ? over : trumps;
}

function beloteSettle(raw, last, taker, sweep, decl, belote) {
  // All arguments are indexed 1/2 by team.
  if (sweep) {
    const bonus = 252 + (sweep !== taker ? decl[1] + decl[2] : decl[sweep]);
    return { 1: belote[1] + (sweep === 1 ? bonus : 0), 2: belote[2] + (sweep === 2 ? bonus : 0) };
  }
  const t = { 1: raw[1] + decl[1] + belote[1] + (last === 1 ? 10 : 0), 2: raw[2] + decl[2] + belote[2] + (last === 2 ? 10 : 0) };
  const other = taker === 1 ? 2 : 1;
  if (t[taker] >= t[other]) return t;
  const bonus = 162 + decl[1] + decl[2]; // dedans: the takers fell short
  return { [taker]: belote[taker], [other]: belote[other] + bonus };
}

// ── Baloot rules ─────────────────────────────────────────────────────────────

export const balootValue = (p, contract) => {
  const sun = contract === "SUN";
  if (p.kind === "SEQ") return p.length >= 5 ? (sun ? 20 : 10) : p.length === 4 ? (sun ? 10 : 5) : sun ? 4 : 2;
  if (p.topRank === "A") return sun ? 40 : 10;
  return ["K", "Q", "J", "10"].includes(p.topRank) ? (sun ? 20 : 10) : 0;
};
function balootBeats(a, b, contract) {
  const va = balootValue(a, contract);
  const vb = balootValue(b, contract);
  if (va !== vb) return va > vb;
  const af = a.kind === "FOUR";
  const bf = b.kind === "FOUR";
  if (af !== bf) return af;
  return seqIndex(a.topRank) > seqIndex(b.topRank);
}

function balootLegal(hand, trick, contract, trump, seat) {
  if (!trick.length) return hand;
  const led = trick[0].card.suit;
  const ofLed = hand.filter((c) => c.suit === led);
  if (contract === "SUN" || !trump) return ofLed.length ? ofLed : hand;
  const winner = currentWinner(trick, trump);
  const partner = opposite(seat);
  const winRank = trickRank(winner.card, trump);
  if (ofLed.length) {
    if (led !== trump || winner.player === partner) return ofLed;
    const over = ofLed.filter((c) => trickRank(c, trump) > winRank);
    return over.length ? over : ofLed;
  }
  const trumps = hand.filter((c) => c.suit === trump);
  if (!trumps.length) return hand;
  if (winner.player === partner) {
    // Partner is winning: a partner who led anything but an Ace still obliges you to trump.
    return trick[0].player === partner && trick[0].card.rank !== "A" ? trumps : hand;
  }
  const beating = trumps.filter((c) => trickRank(c, trump) > winRank);
  return beating.length ? beating : hand;
}

const cardGP = (contract) => (contract === "HOKUM" ? 16 : 26);
const kabootGP = (contract) => (contract === "HOKUM" ? 25 : 44);
const convert = (pts, contract) => (contract === "HOKUM" ? Math.trunc((pts + 4) / 10) : pts % 10 === 5 ? pts / 5 : Math.trunc((pts + 5) / 10) * 2);
function tieCountingWins(pts, contract) {
  const d = pts % 10;
  if (contract === "HOKUM") return d >= 2 && d <= 5 ? true : d === 1 ? null : false;
  return d >= 1 && d <= 4 ? true : d === 0 || d === 5 ? null : false;
}

function balootPoints(contract, trump, holder, projects, winnerTeam) {
  const z = { 1: 0, 2: 0 };
  if (contract !== "HOKUM" || !trump || !holder) return z;
  const shownHundred = winnerTeam === teamOf(holder) && (projects[holder] || []).some((p) => balootValue(p, contract) === 10 && p.cards.some((c) => c.suit === trump && (c.rank === "K" || c.rank === "Q")));
  if (!shownHundred) z[teamOf(holder)] = 2;
  return z;
}

function scoreBaloot(s) {
  const { contract, trump } = s;
  const declTeam = teamOf(s.taker);
  const raw = { 1: 0, 2: 0 };
  for (const t of s.completedTricks) raw[teamOf(t.winner)] += t.points;
  const lastTeam = teamOf(s.completedTricks[7].winner);
  const projOf = (team) => Object.entries(s.declarations).filter(([p]) => teamOf(p) === team).reduce((n, [, l]) => n + l.reduce((m, x) => m + balootValue(x, contract), 0), 0);
  const baloot = balootPoints(contract, trump, s.kingQueenHolder, s.declarations, s.declarationWinner);
  const sweep = [1, 2].find((team) => s.completedTricks.every((t) => teamOf(t.winner) === team));
  const base = { handNumber: s.handNumber, dealer: s.dealer, taker: s.taker, bidder: s.bidder, trump, contract, cardPoints: raw, lastTrickTeam: lastTeam };
  if (sweep) {
    const total = kabootGP(contract) + projOf(sweep) + baloot[sweep];
    return { ...base, awarded: { 1: sweep === 1 ? total : 0, 2: sweep === 2 ? total : 0 }, made: sweep === declTeam, winner: sweep, kaboot: sweep, declarationPoints: { 1: sweep === 1 ? projOf(1) : 0, 2: sweep === 2 ? projOf(2) : 0 }, belotePoints: { 1: sweep === 1 ? baloot[1] : 0, 2: sweep === 2 ? baloot[2] : 0 } };
  }
  const counting = declTeam === 1 ? 2 : 1;
  const countingCards = raw[counting] + (lastTeam === counting ? 10 : 0);
  const conv = convert(countingCards, contract);
  const cardGp = { [counting]: conv, [counting === 1 ? 2 : 1]: cardGP(contract) - conv };
  const decl = { 1: 0, 2: 0 };
  if (s.declarationWinner) decl[s.declarationWinner] = projOf(s.declarationWinner);
  const gp = { 1: cardGp[1] + decl[1] + baloot[1], 2: cardGp[2] + decl[2] + baloot[2] };
  let winner;
  if (gp[1] !== gp[2]) winner = gp[1] > gp[2] ? 1 : 2;
  else {
    const t = tieCountingWins(countingCards, contract);
    winner = t === true ? counting : t === false ? (counting === 1 ? 2 : 1) : declTeam;
  }
  const made = winner === declTeam;
  const awarded = made
    ? gp
    : { 1: 0, 2: 0, [winner]: cardGP(contract) + decl[1] + decl[2] + baloot[1] + baloot[2] }; // khasara
  return { ...base, awarded, made, winner, countingTeam: counting, gamePoints: gp, khasara: !made, declarationPoints: decl, belotePoints: baloot };
}

function scoreBelote(s) {
  const raw = { 1: 0, 2: 0 };
  for (const t of s.completedTricks) raw[teamOf(t.winner)] += t.points;
  const last = teamOf(s.completedTricks[7].winner);
  const decl = { 1: 0, 2: 0 };
  if (s.declarationWinner) decl[s.declarationWinner] = Object.entries(s.declarations).filter(([p]) => teamOf(p) === s.declarationWinner).reduce((n, [, l]) => n + l.reduce((m, x) => m + beloteValue(x), 0), 0);
  const belote = { 1: 0, 2: 0 };
  if (s.kingQueenHolder) belote[teamOf(s.kingQueenHolder)] = 20;
  const taker = teamOf(s.taker);
  const sweep = [1, 2].find((team) => s.completedTricks.every((t) => teamOf(t.winner) === team)) || 0;
  const awarded = beloteSettle(raw, last, taker, sweep, decl, belote);
  const total = { 1: raw[1] + decl[1] + belote[1] + (last === 1 ? 10 : 0), 2: raw[2] + decl[2] + belote[2] + (last === 2 ? 10 : 0) };
  const made = sweep ? sweep === taker : total[taker] >= total[taker === 1 ? 2 : 1];
  return { handNumber: s.handNumber, dealer: s.dealer, taker: s.taker, bidder: s.bidder, trump: s.trump, contract: "HOKUM", cardPoints: raw, lastTrickTeam: last, declarationPoints: decl, belotePoints: belote, awarded, made, winner: made ? taker : taker === 1 ? 2 : 1, capot: sweep, dedans: !made && !sweep, kaboot: sweep || null };
}

// ── State machine ────────────────────────────────────────────────────────────

/** Seats in speaking order: the dealer's right (next anticlockwise) first, the dealer last. */
export const seatOrderFrom = (dealer) => [nextSeat(dealer), nextSeat(nextSeat(dealer)), nextSeat(nextSeat(nextSeat(dealer))), dealer];

function deal({ variant, handNumber, dealer, scores, target, rng }) {
  const pack = shuffle(makeDeck(), rng);
  const order = seatOrderFrom(dealer);
  const hands = Object.fromEntries(order.map((s) => [s, []]));
  let i = 0;
  for (const packet of [3, 2]) for (const p of order) for (let k = 0; k < packet; k++) hands[p].push(pack[i++]);
  const exposed = pack[i++];
  return {
    variant, phase: "BID_ROUND_1", handNumber, dealer, order, scores, target,
    hands, stock: pack.slice(i), exposed, exposedSuit: exposed.suit,
    callLog: {}, toSpeak: order.slice(), turn: order[0], sunWindow: false, bestBid: null, bestBidder: null,
    trump: null, contract: null, taker: null, bidder: null, declarations: {}, declarationWinner: null, kingQueenHolder: null,
    currentTrick: [], completedTricks: [], lastCompletedTrick: null, lastTrickWinner: null, announcements: [],
    handResult: null, matchWinnerTeam: null, thrownIn: false,
  };
}

export function startMatch(variant, dealer = "WEST", rng = Math.random) {
  return deal({ variant, handNumber: 1, dealer, scores: { 1: 0, 2: 0 }, target: variant === "BALOOT" ? BALOOT_TARGET : BELOTE_TARGET, rng });
}

export const BID_LABEL = { PASS: "Pass", TAKE: "Take", HOKUM: "Hokum", SUN: "Sun", ASHKAL: "Ashkal" };

export function legalCalls(s) {
  const p = s.turn;
  const pass = { type: "PASS", player: p };
  if (s.variant === "BELOTE") {
    if (s.phase === "BID_ROUND_1") return [pass, { type: "TAKE", player: p, suit: s.exposedSuit }];
    if (s.phase === "BID_ROUND_2") return [pass, ...SUITS.filter((x) => x !== s.exposedSuit).map((suit) => ({ type: "TAKE", player: p, suit }))];
    return [];
  }
  if (s.phase === "BID_ROUND_1") {
    if (s.sunWindow) return [pass, { type: "SUN", player: p }];
    if (!s.bestBid) {
      const calls = [pass, { type: "HOKUM", player: p }, { type: "SUN", player: p }];
      if (s.order.indexOf(p) >= 2) calls.push({ type: "ASHKAL", player: p });
      return calls;
    }
    return s.bestBid === "HOKUM" ? [pass, { type: "SUN", player: p }] : [pass];
  }
  if (s.phase === "BID_ROUND_2") return s.bestBid ? [pass, { type: "SUN", player: p }] : [pass, { type: "HOKUM", player: p }, { type: "SUN", player: p }];
  if (s.phase === "CHOOSE_TRUMP") return SUITS.filter((x) => x !== s.exposedSuit).map((suit) => ({ type: "CHOOSE", player: p, suit }));
  return [];
}

function throwIn(s, rng) {
  return { ...deal({ variant: s.variant, handNumber: s.handNumber + 1, dealer: nextSeat(s.dealer), scores: s.scores, target: s.target, rng }), thrownIn: true };
}

/** Second deal: everyone gets 3 more, the declarer 2 plus the turned-up card. Then find projects. */
function completeDeal(s, declarer, bidder, trump, contract) {
  const stock = s.stock.slice();
  const hands = {};
  for (const p of s.order) {
    const n = p === declarer ? 2 : 3;
    hands[p] = [...s.hands[p], ...stock.splice(0, n), ...(p === declarer ? [s.exposed] : [])];
  }
  const value = s.variant === "BELOTE" ? beloteValue : (p) => balootValue(p, contract);
  const declarations = {};
  for (const p of s.order) {
    const set = bestSet(hands[p], value);
    if (set.length) declarations[p] = set;
    hands[p] = sortHand(hands[p], trump);
  }
  const kq = s.order.find((p) => holdsKingQueen(hands[p], trump)) || null;
  return { ...s, hands, stock: [], taker: declarer, bidder, trump, contract, declarations, kingQueenHolder: kq, toSpeak: [], phase: "PLAY", turn: s.order[0] };
}

function finishBidding(s, kind, bidder, trump) {
  const contract = kind === "HOKUM" ? "HOKUM" : "SUN";
  const declarer = kind === "ASHKAL" ? opposite(bidder) : bidder;
  return completeDeal({ ...s, sunWindow: false, bestBid: kind, bestBidder: bidder }, declarer, bidder, contract === "HOKUM" ? trump || s.exposedSuit : null, contract);
}

export function applyCall(s, call, rng = Math.random) {
  if (call.player !== s.turn) throw new Error(`Not ${call.player}'s turn`);
  const label = call.type === "TAKE" ? `Take ${call.suit}` : call.type === "CHOOSE" ? `Trump ${call.suit}` : call.type;
  const st = { ...s, callLog: { ...s.callLog, [call.player]: label } };
  return st.variant === "BELOTE" ? beloteCall(st, call, rng) : balootCall(st, call, rng);
}

function beloteCall(s, call, rng) {
  if (call.type === "TAKE") return completeDeal(s, call.player, call.player, call.suit, "HOKUM");
  const nextTurn = (state) => ({ ...state, turn: nextSeat(s.turn), toSpeak: s.toSpeak.slice(1) });
  const rest = s.toSpeak.slice(1);
  if (rest.length) return { ...s, toSpeak: rest, turn: rest[0] };
  if (s.phase === "BID_ROUND_1") return { ...s, phase: "BID_ROUND_2", toSpeak: s.order.slice(), turn: s.order[0], callLog: {} };
  return throwIn(s, rng);
}

function balootCall(s, call, rng) {
  const p = call.player;
  const rest = s.toSpeak.slice(1);
  if (s.phase === "CHOOSE_TRUMP") return finishBidding(s, "HOKUM", p, call.suit);
  if (s.phase === "BID_ROUND_2") {
    if (call.type === "SUN") return finishBidding(s, "SUN", p, null);
    const n = call.type === "HOKUM" ? { ...s, bestBid: "HOKUM", bestBidder: p, toSpeak: rest } : { ...s, toSpeak: rest };
    if (n.toSpeak.length) return { ...n, turn: n.toSpeak[0] };
    if (n.bestBid === "HOKUM") return { ...n, phase: "CHOOSE_TRUMP", turn: n.bestBidder };
    return throwIn(s, rng);
  }
  // Round 1
  if (s.sunWindow) {
    if (call.type === "SUN") return finishBidding(s, "SUN", p, null);
    return advanceRound1({ ...s, toSpeak: rest });
  }
  let n;
  if (call.type === "HOKUM") n = { ...s, bestBid: "HOKUM", bestBidder: p, toSpeak: rest };
  else if (call.type === "SUN") n = { ...s, bestBid: "SUN", bestBidder: p, toSpeak: [] };
  else if (call.type === "ASHKAL") n = { ...s, bestBid: "ASHKAL", bestBidder: p, toSpeak: [] };
  else n = { ...s, toSpeak: rest };
  return advanceRound1(n);
}

function advanceRound1(s) {
  if (s.toSpeak.length) return { ...s, turn: s.toSpeak[0] };
  const order = s.order;
  if (s.sunWindow) return finishBidding(s, s.bestBid, s.bestBidder, s.bestBid === "HOKUM" ? s.exposedSuit : null);
  if (!s.bestBid) return { ...s, phase: "BID_ROUND_2", toSpeak: order.slice(), turn: order[0], callLog: {} };
  const idx = order.indexOf(s.bestBidder);
  const window = s.bestBid === "HOKUM" ? order.slice(0, idx + 1) : order.slice(0, idx);
  if (!window.length) return finishBidding(s, s.bestBid, s.bestBidder, s.bestBid === "HOKUM" ? s.exposedSuit : null);
  return { ...s, sunWindow: true, toSpeak: window, turn: window[0], callLog: { ...s.callLog } };
}

// ── Play ─────────────────────────────────────────────────────────────────────

export function legalCards(s, seat = s.turn) {
  if (s.phase !== "PLAY" || seat !== s.turn) return [];
  return s.variant === "BALOOT" ? balootLegal(s.hands[seat], s.currentTrick, s.contract, s.trump, seat) : beloteLegal(s.hands[seat], s.currentTrick, s.trump, seat);
}
export const isLegal = (s, seat, card) => legalCards(s, seat).some((c) => sameCard(c, card));

export const projectName = (p, variant, contract) => {
  if (p.kind === "FOUR") return variant === "BALOOT" ? `Four ${p.topRank}s` : `Four ${p.topRank}s`;
  const baloot = variant === "BALOOT";
  const name = p.length >= 5 ? (baloot ? "Hundred" : "Cent") : p.length === 4 ? (baloot ? "Fifty" : "Cinquante") : baloot ? "Siri" : "Tierce";
  return `${name} (${p.cards.map((c) => c.rank).join("")}${p.suit})`;
};
export const projectPoints = (p, s) => (s.variant === "BALOOT" ? balootValue(p, s.contract) : beloteValue(p));

function resolveDeclarations(s) {
  const held = Object.entries(s.declarations).flatMap(([player, list]) => list.map((project) => ({ player, project })));
  return s.variant === "BELOTE"
    ? winningTeam(held, s.order, (a, b) => beloteBeats(a, b, s.trump))
    : winningTeam(held, s.order, (a, b) => balootBeats(a, b, s.contract));
}

export function playCard(s, seat, card) {
  if (s.phase !== "PLAY") throw new Error("Not in PLAY phase");
  if (s.turn !== seat) throw new Error(`Not ${seat}'s turn`);
  if (!isLegal(s, seat, card)) throw new Error(`Illegal card ${cardId(card)} for ${seat}`);
  const had = s.hands[seat];
  const hands = { ...s.hands, [seat]: had.filter((c) => !sameCard(c, card)) };
  const trick = [...s.currentTrick, { player: seat, card }];
  const announcements = [];
  // Belote / Rebelote (Baloot: "Baloot" on the second card) when the K+Q holder plays trump K or Q.
  if (seat === s.kingQueenHolder && card.suit === s.trump && (card.rank === "K" || card.rank === "Q")) {
    const otherHeld = hands[seat].some((c) => c.suit === s.trump && c.rank === (card.rank === "K" ? "Q" : "K"));
    if (s.variant !== "BALOOT") announcements.push({ player: seat, text: otherHeld ? "Belote!" : "Rebelote!" });
    else if (!otherHeld && balootPoints(s.contract, s.trump, seat, s.declarations, s.declarationWinner)[teamOf(seat)] > 0) announcements.push({ player: seat, text: "Baloot! +2" });
  }
  if (trick.length < 4) return { ...s, hands, currentTrick: trick, turn: nextSeat(seat), announcements };

  const winner = currentWinner(trick, s.trump).player;
  const points = trick.reduce((n, p) => n + cardPoints(p.card, s.trump), 0);
  const completed = [...s.completedTricks, { plays: trick, winner, points }];
  let declarationWinner = s.declarationWinner;
  if (completed.length === 1) {
    declarationWinner = resolveDeclarations(s);
    if (declarationWinner) announcements.push({ player: null, text: `Team ${declarationWinner === 1 ? "Us" : "Them"} scores the projects`, projects: true });
  }
  const after = { ...s, hands, currentTrick: [], completedTricks: completed, lastCompletedTrick: trick, lastTrickWinner: winner, turn: winner, declarationWinner, announcements };
  if (completed.length < 8) return after;

  const result = s.variant === "BALOOT" ? scoreBaloot(after) : scoreBelote(after);
  const scores = { 1: s.scores[1] + result.awarded[1], 2: s.scores[2] + result.awarded[2] };
  const hit = [1, 2].filter((t) => scores[t] >= s.target);
  const matchWinnerTeam = hit.length === 0 ? null : hit.length === 1 ? hit[0] : scores[1] === scores[2] ? null : scores[1] > scores[2] ? 1 : 2;
  return { ...after, scores, handResult: result, phase: matchWinnerTeam ? "MATCH_OVER" : "HAND_OVER", matchWinnerTeam };
}

export function nextHand(s, rng = Math.random) {
  if (s.phase !== "HAND_OVER") throw new Error("Not in HAND_OVER phase");
  return deal({ variant: s.variant, handNumber: s.handNumber + 1, dealer: nextSeat(s.dealer), scores: s.scores, target: s.target, rng });
}

// ── Computer players ─────────────────────────────────────────────────────────

const POINTS_AS_TRUMP = { J: 5, 9: 3.5, A: 2, 10: 1.5, K: 1, Q: 1, 8: 0.3, 7: 0.2 };

/** How promising a hand is with `suit` as trump (counts the turned card for the taker). */
function trumpValue(hand, suit) {
  const trumps = hand.filter((c) => c.suit === suit);
  let v = trumps.reduce((n, c) => n + POINTS_AS_TRUMP[c.rank], 0) + trumps.length * 0.9;
  v += hand.filter((c) => c.suit !== suit && c.rank === "A").length * 1.6;
  v += hand.filter((c) => c.suit !== suit && c.rank === "10" && hand.some((x) => x.suit === c.suit && x.rank === "A")).length * 0.8;
  if (holdsKingQueen(hand, suit)) v += 1.2;
  return v;
}

function sunValue(hand) {
  let v = 0;
  for (const suit of SUITS) {
    const cs = hand.filter((c) => c.suit === suit);
    const has = (r) => cs.some((c) => c.rank === r);
    if (has("A")) { v += 3 + (has("10") ? 1.6 : 0) + (has("K") ? 1 : 0) + Math.max(0, cs.length - 2) * 0.8; }
    else if (has("10") && cs.length >= 3) v += 0.7;
  }
  return v;
}

/** Choose a call from the five cards a seat holds before the second deal. */
export function chooseCall(s, seat) {
  const legal = legalCalls(s);
  const find = (type, suit) => legal.find((c) => c.type === type && (suit === undefined || c.suit === suit));
  const pass = find("PASS");
  const hand = s.hands[seat];
  if (s.phase === "CHOOSE_TRUMP") {
    const best = SUITS.filter((x) => x !== s.exposedSuit).reduce((b, x) => (trumpValue(hand, x) > trumpValue(hand, b) ? x : b), SUITS.find((x) => x !== s.exposedSuit));
    return find("CHOOSE", best);
  }
  if (s.variant === "BELOTE") {
    if (s.phase === "BID_ROUND_1") {
      const turned = seat === s.dealer ? [...hand, s.exposed] : hand;
      const turnedBonus = seat === s.dealer ? 0 : s.exposed.rank === "J" || s.exposed.rank === "9" ? (teamOf(s.dealer) === teamOf(seat) ? 1.5 : -1) : 0;
      return trumpValue(turned, s.exposedSuit) + turnedBonus >= 7.5 ? find("TAKE") : pass;
    }
    let bestSuit = null;
    let bestV = 0;
    for (const suit of SUITS.filter((x) => x !== s.exposedSuit)) {
      const v = trumpValue(hand, suit);
      if (v > bestV) { bestV = v; bestSuit = suit; }
    }
    return bestV >= 7.5 || (seat === s.dealer && bestV >= 6.5) ? find("TAKE", bestSuit) : pass;
  }
  // Baloot
  const sun = sunValue(hand);
  if (s.phase === "BID_ROUND_1" && s.sunWindow) return sun >= 8.5 ? find("SUN") : pass;
  const hokumSuit = s.phase === "BID_ROUND_1" ? s.exposedSuit : SUITS.filter((x) => x !== s.exposedSuit).reduce((b, x) => (trumpValue(hand, x) > trumpValue(hand, b) ? x : b), SUITS.find((x) => x !== s.exposedSuit));
  const h = trumpValue(s.phase === "BID_ROUND_1" && seat === s.dealer ? [...hand, s.exposed] : hand, hokumSuit);
  if (sun >= 8.5 && find("SUN")) return find("SUN");
  if (h >= 7.5 && find("HOKUM")) return find("HOKUM");
  return pass;
}

const playedSet = (s) => new Set([...s.completedTricks.flatMap((t) => t.plays.map((p) => cardId(p.card))), ...s.currentTrick.map((p) => cardId(p.card))]);
const byRank = (trump) => (a, b) => trickRank(a, trump) - trickRank(b, trump);
const lowest = (cs, trump) => cs.slice().sort(byRank(trump))[0];
const highest = (cs, trump) => cs.slice().sort(byRank(trump)).pop();
const pts = (c, trump) => cardPoints(c, trump);

/** A card is "master" when every stronger card of its suit is already played or in our hand. */
function isMaster(card, s, seat) {
  const played = playedSet(s);
  const mine = new Set(s.hands[seat].map(cardId));
  return RANKS.every((r) => {
    const o = { suit: card.suit, rank: r };
    return trickRank(o, s.trump) <= trickRank(card, s.trump) || played.has(cardId(o)) || mine.has(cardId(o));
  });
}

export function chooseCard(s, seat) {
  const legal = legalCards(s, seat);
  if (!legal.length) throw new Error(`No legal moves for ${seat}`);
  if (legal.length === 1) return legal[0];
  const trump = s.trump;
  const mate = opposite(seat);
  const trick = s.currentTrick;

  if (!trick.length) {
    const ownTrump = legal.filter((c) => c.suit === trump);
    const defenders = teamOf(seat) !== teamOf(s.taker);
    // Declarers pull trumps with the Jack/Nine; otherwise cash masters, then lead low.
    if (ownTrump.length && !defenders && ownTrump.some((c) => c.rank === "J" || c.rank === "9") && s.completedTricks.length < 3) return highest(ownTrump, trump);
    const masters = legal.filter((c) => c.suit !== trump && isMaster(c, s, seat));
    if (masters.length) return highest(masters, trump);
    if (trump && ownTrump.length && ownTrump.every((c) => isMaster(c, s, seat))) return highest(ownTrump, trump);
    const plain = legal.filter((c) => c.suit !== trump);
    const pool = plain.length ? plain : legal;
    const count = (suit) => s.hands[seat].filter((c) => c.suit === suit).length;
    const safe = pool.filter((c) => pts(c, trump) <= 4);
    const cands = safe.length ? safe : pool;
    return cands.slice().sort((a, b) => count(a.suit) - count(b.suit) || trickRank(a, trump) - trickRank(b, trump))[0];
  }

  const win = currentWinner(trick, trump);
  const winRank = trickRank(win.card, trump);
  const led = trick[0].card.suit;
  const winners = legal.filter((c) => (c.suit === led || c.suit === trump) && trickRank(c, trump) > winRank && (c.suit === win.card.suit || c.suit === trump));
  const last = trick.length === 3;
  if (win.player === mate) {
    // Partner is ahead: feed points when we are last or partner's card is unbeatable.
    const safeToFeed = last || isMaster(win.card, s, seat);
    const nonRuff = legal.filter((c) => c.suit === led || c.suit !== trump);
    const pool = nonRuff.length ? nonRuff : legal;
    return safeToFeed ? pool.slice().sort((a, b) => pts(b, trump) - pts(a, trump))[0] : lowest(pool, trump);
  }
  if (winners.length) {
    const trickPoints = trick.reduce((n, p) => n + pts(p.card, trump), 0);
    const cheap = lowest(winners, trump);
    // Don't waste a trump on an empty trick unless it is the last seat's easy win.
    if (cheap.suit === trump && led !== trump && trickPoints < 4 && !last) return lowest(legal.filter((c) => c.suit !== trump).length ? legal.filter((c) => c.suit !== trump) : legal, trump);
    return cheap;
  }
  const dump = legal.filter((c) => c.suit !== trump);
  return lowest(dump.length ? dump : legal, trump);
}
