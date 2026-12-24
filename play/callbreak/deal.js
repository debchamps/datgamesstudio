// Today's deal for Callbreak: one deal, and your score is what you add to your total.
// Pure: see play/deal.js for how these are used.
import * as E from "./engine.js";

export const start = (rng) => E.startGame(E.SEATS[Math.floor(rng() * 4)], rng);
export const over = (s) => s.phase === "ROUND_OVER";
export const step = (s, rng) => (s.phase === "BIDDING" ? E.applyBid(s, s.turn, E.chooseBid(s, s.turn)) : E.play(s, s.turn, E.chooseCard(s, s.turn, rng)));
export const score = (s) => s.roundResult.roundScores.SOUTH;
export const fair = (s) => s.bids.SOUTH >= 2 && score(s) > 0;
export const valid = (n) => n >= -E.MAX_BID && n <= 13 && Math.round(n * 10) === +(n * 10).toFixed(6);
export const show = (n) => n.toFixed(1).replace("-", "−");
export const line = (s) => `Called ${s.bids.SOUTH}, won ${s.tricksWon.SOUTH}`;
export const goal = "Call your tricks, then make them.";
export const brag = (n) => `I scored ${show(n)} with today's Callbreak hand.`;
