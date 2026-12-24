// Three real tricks for each rules page (play/try.js draws them). Pure, so tests can play them.
// A hand is dealt and bid by the game's own engine from a fixed seed, and played down to six
// cards each, so a visitor meets the game's main rule within a trick or two.
import { seeded } from "./deal.js";
import { GLYPH } from "./mini.js";

export const CARDS = 6;
export const TRICKS = 3;
const SUIT = { S: "spade", H: "heart", C: "club", D: "diamond" };
const PEOPLE = { EAST: "Emma", NORTH: "Arthur", WEST: "William" };

// Seeds found by tools/find_try_hands.mjs: whichever cards the visitor plays, at least one
// trick makes them follow suit and at least one finds them without the suit led.
export const SEEDS = {
  callbreak: 315, hokm: 1216, "twenty-nine": 4241, tarneeb: 503, spades: 1199, whist: 172, hearts: 138, bray: 227, estimation: 464, baloot: 72, belote: 41,
};

const plain = {
  hand: (s) => s.hands.SOUTH,
  trick: (s) => s.currentTrick.map((p) => ({ seat: p.player ?? p.position ?? p.seat, card: p.card })),
  done: (s) => s.completedTricks.length,
  last: (s) => s.lastCompletedTrick.map((p) => ({ seat: p.player ?? p.position, card: p.card })),
  trump: (s) => s.trump,
  tricks: 13,
  names: PEOPLE,
  partner: true,
  high: null,
};
const team = (s, a, b) => s.tricksWon[a] + s.tricksWon[b];
const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Moves for the engines whose functions share one shape. */
const engine = (E) => ({ legal: (s) => E.legalMoves(s, "SOUTH"), play: (s, card) => E.play(s, s.turn, card), bot: (s) => E.play(s, s.turn, E.chooseCard(s, s.turn)) });
const withDeal = (E, R) => ({ ...engine(E), start: R.start, bid: R.step, bot: R.step });

const GAMES = {
  async callbreak() {
    const [E, R] = await Promise.all([import("./callbreak/engine.js"), import("./callbreak/deal.js")]);
    return { ...plain, ...withDeal(E, R), trump: () => "S", partner: false, must: true, playing: (s) => s.phase === "PLAYING", goal: (s) => `You called ${s.bids.SOUTH} and have ${s.tricksWon.SOUTH}` };
  },
  async hokm() {
    const [E, R] = await Promise.all([import("./hokm/engine.js"), import("./hokm/deal.js")]);
    return { ...plain, ...withDeal(E, R), playing: (s) => s.phase === "PLAYING", goal: (s) => `Tricks: you and Arthur ${team(s, "SOUTH", "NORTH")}, them ${team(s, "EAST", "WEST")} · first to 7` };
  },
  async "twenty-nine"() {
    const [E, R] = await Promise.all([import("./twenty-nine/engine.js"), import("./twenty-nine/deal.js")]);
    const worth = (cards) => cards.reduce((n, p) => n + E.pts(p.card), 0);
    return { ...plain, ...withDeal(E, R), tricks: 8, playing: (s) => s.phase === "PLAYING" && E.isTrumpRevealed(s), high: () => "In 29 the order is J, 9, A, 10, K, Q, 8, 7.",
      goal: (s) => { const b = E.roundBidder(s); return `${b === "SOUTH" ? "You" : PEOPLE[b]} bid ${s.bidding.highest} · your team has ${count(s.pointsWon.SOUTH + s.pointsWon.NORTH, "point")}`; },
      worth: (cards) => `The cards in it are worth ${count(worth(cards), "point")}.` };
  },
  async tarneeb() {
    const E = await import("./tarneeb/engine.js");
    return { ...plain, ...engine(E), start: (rng) => E.startGame(E.SEATS[Math.floor(rng() * 4)], rng), playing: (s) => s.phase === "PLAYING",
      bid: (s, rng) => (s.phase === "BIDDING" ? E.applyBid(s, s.turn, E.chooseBid(s, s.turn), rng) : E.selectTrump(s, s.turn, E.chooseTrump(s, s.turn))),
      goal: (s) => `${s.bidder === "SOUTH" ? "You" : PEOPLE[s.bidder]} bid ${s.contractBid} · tricks: you and Arthur ${team(s, "SOUTH", "NORTH")}, them ${team(s, "EAST", "WEST")}` };
  },
  async spades() {
    const E = await import("./spades/engine.js");
    return { ...plain, ...engine(E), trump: () => "S", start: (rng) => E.startGame(E.POSITIONS[Math.floor(rng() * 4)], rng), playing: (s) => s.phase === "PLAYING",
      bid: (s) => E.applyBid(s, s.turn, E.chooseBid(s, s.turn)), notLed: { suit: "S", text: "Spades can't be led until one has been played." },
      goal: (s) => `You and Arthur bid ${s.bids.SOUTH + s.bids.NORTH} · you have ${team(s, "SOUTH", "NORTH")}` };
  },
  async whist() {
    const E = await import("./whist/engine.js");
    return { ...plain, ...engine(E), start: (rng) => E.startGame(E.POSITIONS[Math.floor(rng() * 4)], rng), playing: () => true,
      goal: (s) => `Tricks: you and Arthur ${team(s, "SOUTH", "NORTH")}, them ${team(s, "EAST", "WEST")} · every trick over 6 scores` };
  },
  hearts: () => hearts("HEARTS"),
  bray: () => hearts("BRAY"),
  async estimation() {
    const [E, R] = await Promise.all([import("./estimation/engine.js"), import("./estimation/deal.js")]);
    return { ...plain, start: R.start, bid: R.step, bot: R.step, partner: false, names: { EAST: "Nadia", NORTH: "Faisal", WEST: "Omar" },
      hand: (s) => E.sortHand(s.hands.SOUTH, s.contract.strain), legal: (s) => E.legalPlays(s.hands.SOUTH, s.currentTrick), play: (s, card) => E.apply(s, { type: "PLAY", card }),
      playing: (s) => s.phase === "PLAY", done: (s) => s.tricks.length, last: (s) => s.lastTrick.cards, trump: (s) => (s.contract.strain === "N" ? null : s.contract.strain),
      goal: (s) => `You said ${s.estimates.SOUTH} and have ${E.taken(s).SOUTH} · take exactly that many` };
  },
  baloot: () => baloot("BALOOT"),
  belote: () => baloot("BELOTE"),
};

async function hearts(kind) {
  const E = await import("./hearts/engine.js");
  const rules = E[kind];
  const move = (s) => E.createBot(() => 0).chooseCard(s, s.turn, { deterministic: true });
  const worth = (cards) => cards.reduce((n, p) => n + E.penalty(p.card, rules), 0);
  return { ...plain, ...engine(E), partner: false, trump: () => null, avoid: true, playing: (s) => s.phase === "PLAYING",
    start: (rng) => E.newDeal(1, undefined, rng, rules),
    bid: (s) => (s.phase === "PASSING" ? E.selectPass(s, E.POSITIONS.find((p) => !s.passSelections[p]), E.createBot(() => 0).choosePass(s, E.POSITIONS.find((p) => !s.passSelections[p]))) : E.finishPassExchange(s)),
    bot: (s) => E.play(s, s.turn, move(s)),
    notLed: rules.freeLead ? null : { suit: "H", text: "Hearts can't be led until one has been played." },
    goal: (s) => `Your penalty so far: ${E.scoreDeal(s.completedTricks, { ...rules, moonEnabled: false, zeroTrickBonus: 0 }).rawPoints.SOUTH} · lowest score wins`,
    worth: (cards) => { const n = worth(cards); return n ? `It costs ${count(n, "penalty point")}.` : "No hearts and no Q♠ in it, so it costs nothing."; } };
}

async function baloot(variant) {
  const E = await import("./baloot-core/engine.js");
  return { ...plain, tricks: 8, partner: true, must: true, start: (rng) => E.startMatch(variant, E.SEATS[Math.floor(rng() * 4)], rng),
    bid: (s, rng) => E.applyCall(s, E.chooseCall(s, s.turn), rng), playing: (s) => s.phase === "PLAY",
    hand: (s) => E.sortHand(s.hands.SOUTH, s.trump), legal: (s) => E.legalCards(s, "SOUTH"), play: (s, card) => E.playCard(s, s.turn, card), bot: (s) => E.playCard(s, s.turn, E.chooseCard(s, s.turn)),
    high: (trump) => (trump ? "In trumps the order is J, 9, A, 10, K, Q, 8, 7." : "Outside trumps the order is A, 10, K, Q, J, 9, 8, 7."),
    goal: (s) => { const mine = s.completedTricks.filter((x) => E.teamOf(x.winner) === 1).reduce((n, x) => n + x.points, 0); return `${s.taker === "SOUTH" ? "You" : PEOPLE[s.taker]} chose trump · your team has ${count(mine, "card point")}`; },
    worth: (cards, s) => `The cards in it are worth ${count(cards.reduce((n, p) => n + E.cardPoints(p.card, s.trump), 0), "point")}.` };
}

export const TABLES = Object.keys(GAMES);
export const load = (game) => GAMES[game]();

/** Bots play until it is your turn, or until the trick is complete. */
export function untilYou(g, s, luck) {
  const done = g.done(s);
  while (s.turn !== "SOUTH" && g.done(s) === done) s = g.bot(s, luck(s));
  return s;
}

/** The position a visitor starts from, or null when this seed does not reach one. */
export function open(g, seed) {
  const luck = (s) => seeded(`${seed}:${Object.values(s.hands).flat().length}`);
  const rng = seeded(String(seed));
  let s = g.start(rng);
  const inPlay = () => ["PLAYING", "PLAY"].includes(s.phase); // a hidden trump (29) comes out during play
  for (let i = 0; !inPlay() && !s.skipped && i < 80; i++) s = g.bid(s, rng);
  while (inPlay() && g.done(s) < g.tricks - CARDS) s = g.bot(s, luck(s));
  if (s.skipped || !g.playing(s) || g.done(s) !== g.tricks - CARDS) return null;
  return { start: untilYou(g, s, luck), luck };
}

/** What the rules allow right now: "lead", "follow", "void", and whether some cards are out. */
export function moment(g, s) {
  const trick = g.trick(s);
  const hand = g.hand(s);
  const legal = g.legal(s);
  const led = trick[0]?.card.suit ?? null;
  return { kind: !led ? "lead" : hand.some((c) => c.suit === led) ? "follow" : "void", led, limited: legal.length < hand.length, legal, hand, trick };
}

const an = (word) => `a ${word}`;
const many = (suit) => `${SUIT[suit]}s`;
const cap = (text) => text[0].toUpperCase() + text.slice(1);

/** One or two sentences before your card: what the rules ask of you here. */
export function advice(g, s) {
  const { kind, led, legal, hand } = moment(g, s);
  const trump = g.trump(s);
  if (kind === "lead") {
    if (g.notLed && legal.every((c) => c.suit !== g.notLed.suit) && hand.some((c) => c.suit === g.notLed.suit)) return `You lead. ${g.notLed.text} Any other card is fine.`;
    return "You won the last trick, so you lead. Play any card, and the others must follow its suit if they can.";
  }
  const same = hand.filter((c) => c.suit === led);
  if (kind === "follow") {
    const suit = `${cap(many(led))} were led${led === trump ? ", and they are trump" : ""}.`;
    if (legal.length < same.length) return `${suit} You must follow suit, and you must play higher than the winning card if you can.`;
    if (same.length === 1) return `${suit} You have one, so you must play it.`;
    return `${suit} You have some, so you must play ${an(SUIT[led])}.`;
  }
  const none = `${cap(many(led))} were led and you have none.`;
  if (!trump) return `${none} You may play anything${g.avoid ? ": a good moment to give away a heart or the Q♠" : `, but only ${an(SUIT[led])} can win this trick`}.`;
  const trumps = hand.filter((c) => c.suit === trump);
  if (!trumps.length) return `${none} You have no trump either, so throw away a card you don't need.`;
  if (legal.every((c) => c.suit === trump)) return `${none} So you must play a trump: ${an(SUIT[trump])}${legal.length < trumps.length ? ", higher than the trump already there" : ""}.`;
  return `${none} You may play anything. ${cap(an(SUIT[trump]))} is a trump and beats every other suit.`;
}

/** Who won the finished trick, and why. */
export function verdict(g, s) {
  const cards = g.last(s);
  const winner = s.turn; // the winner leads the next trick
  const card = cards.find((p) => p.seat === winner).card;
  const led = cards[0].card.suit;
  const trump = g.trump(s);
  const why = card.suit === trump && led !== trump
    ? (cards.filter((p) => p.card.suit === trump).length > 1 ? "The highest trump wins." : `A trump beats every ${SUIT[led]}.`)
    : `It is the highest ${SUIT[led]}${trump && led !== trump ? ", and nobody played a trump" : ""}.`;
  // Only where the order of the cards is the surprise: a J or 9 over an ace, or a 10 over a king.
  const odd = g.high && cards.some((p) => p.card.suit === card.suit && "AKQ".includes(p.card.rank)) && !["A", "K", "Q"].includes(card.rank);
  return { winner, card, text: [why, odd ? g.high(card.suit === trump) : "", g.worth?.(cards, s) ?? ""].filter(Boolean).join(" ") };
}

/** Why a card can't be played, for a visitor who taps it anyway. */
export function refusal(g, s, card) {
  const { kind, led, hand, legal } = moment(g, s);
  if (kind === "lead") return g.notLed.text;
  if (kind === "follow") return card.suit === led ? "You have a higher one, and here you must beat the winning card if you can." : `Not that one: you still have ${an(SUIT[led])}, and you must follow suit.`;
  return legal.length < hand.filter((c) => c.suit === g.trump(s)).length && card.suit === g.trump(s) ? "You have a higher trump, so you must play that." : `Not that one: with no ${many(led)}, you must play a trump.`;
}

export const label = (card) => `${card.rank}${GLYPH[card.suit]}`;
