// Today's deal for Callbreak: one deal, and your score is what you add to your total.
// Pure: see play/deal.js for how these are used.
import * as E from "./engine.js";
import { t } from "../text.js";

export const start = (rng) => E.startGame(E.SEATS[Math.floor(rng() * 4)], rng);
export const over = (s) => s.phase === "ROUND_OVER";
export const step = (s, rng) => (s.phase === "BIDDING" ? E.applyBid(s, s.turn, E.chooseBid(s, s.turn)) : E.play(s, s.turn, E.chooseCard(s, s.turn, rng)));
export const score = (s) => s.roundResult.roundScores.SOUTH;
export const fair = (s) => s.bids.SOUTH >= 2 && score(s) > 0;
export const valid = (n) => n >= -E.MAX_BID && n <= 13 && Math.round(n * 10) === +(n * 10).toFixed(6);
export const show = (n) => n.toFixed(1).replace("-", "−");
export const line = (s) => t("Called {bid}, won {won}", { bid: s.bids.SOUTH, won: s.tricksWon.SOUTH });
export const goal = t("Call your tricks, then make them.");
export const brag = (n) => t("I scored {n} with today's Callbreak hand.", { n: show(n) });
/** Your cards, and the calls you may make, as the homepage shows them (assets/home-hand.js). */
export const look = (s) => s.hands.SOUTH;
export const choices = () => Array.from({ length: E.MAX_BID - E.MIN_BID + 1 }, (_, i) => String(E.MIN_BID + i));
