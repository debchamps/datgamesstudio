// Today's deal for 29: one round without doubles or Single Hands. The score is the card
// points your team takes, or 0 when your team misses its own bid.
// Pure: see play/deal.js for how these are used.
import * as E from "./engine.js";

export const start = (rng) => E.startRound(E.SEATS[Math.floor(rng() * 4)], rng);
export const over = (s) => s.phase === "ROUND_OVER";
export function step(s) {
  if (s.phase === "BIDDING") {
    const bid = E.chooseBid(s, s.turn);
    return bid === null ? E.applyPass(s, s.turn) : E.applyBid(s, s.turn, bid);
  }
  if (s.phase === "TRUMP_SELECTION") return E.selectTrump(s, E.chooseTrump(s, s.turn));
  if (s.phase === "CHALLENGE") return E.challengeAnswer(s, false);
  if (E.canRevealTrump(s, s.turn) && E.shouldRevealTrump(s, s.turn)) return E.revealTrump(s, s.turn);
  return E.play(s, s.turn, E.chooseCard(s, s.turn));
}
export const score = ({ roundResult: r }) => (r.bidderUs && !r.succeeded ? 0 : r.ourPoints);
export const fair = (s) => s.roundResult.bidderUs && s.roundResult.succeeded && score(s) < 28;
export const valid = (n) => Number.isInteger(n) && n >= 0 && n <= 28;
export const show = (n) => String(n);
export function line({ roundResult: r }) {
  if (!r.bidderUs) return `Defended a bid of ${r.bidTarget}`;
  return r.succeeded ? `Bid ${r.bidTarget} made` : `Bid ${r.bidTarget} missed, so 0`;
}
export const goal = "Take card points. Miss your own bid and the score is 0. No doubles today.";
export const brag = (n) => `My team scored ${n} points with today's 29 hand.`;
