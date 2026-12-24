// Today's deal for Hokm: one hand with you as the Hâkem. The score is the trick difference.
// Pure: see play/deal.js for how these are used.
import * as E from "./engine.js";
import { t } from "../text.js";

export const start = (rng) => E.startGame("SOUTH", rng);
export const over = (s) => s.phase === "ROUND_OVER" || s.phase === "MATCH_OVER";
export const step = (s) => (s.phase === "TRUMP_SELECT" ? E.selectTrump(s, s.turn, E.chooseTrump(s, s.turn)) : E.play(s, s.turn, E.chooseCard(s, s.turn)));
export const score = (s) => s.roundResult.teamTricks[1] - s.roundResult.teamTricks[2];
export const fair = (s) => score(s) > 0 && score(s) < E.TRICKS_TO_WIN_HAND; // won, but a cleaner win is left to find
export const valid = (n) => Number.isInteger(n) && n !== 0 && Math.abs(n) <= E.TRICKS_TO_WIN_HAND;
export const show = (n) => t("{us}–{them}", n > 0 ? { us: 7, them: 7 - n } : { us: 7 + n, them: 7 });
export const line = (s) => t("Trump {suit}, {n} tricks", { suit: { S: "♠", H: "♥", C: "♣", D: "♦" }[s.trump], n: s.roundResult.teamTricks[1] });
export const goal = t("You are the Hâkem. Win the hand and give away as few tricks as you can.");
export const brag = (n) => t(n > 0 ? "I won today's Hokm hand {score}." : "I lost today's Hokm hand {score}.", { score: show(n) });
/** Your first five cards, and the trumps you may name, as the homepage shows them (assets/home-hand.js). */
export const look = (s) => s.hakemInitialFive.slice().sort((a, b) => E.SUITS.indexOf(a.suit) - E.SUITS.indexOf(b.suit) || E.RANKS.indexOf(b.rank) - E.RANKS.indexOf(a.rank));
export const choices = () => E.SUITS;
