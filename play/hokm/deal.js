// Today's deal for Hokm: one hand with you as the Hâkem. The score is the trick difference.
// Pure: see play/deal.js for how these are used.
import * as E from "./engine.js";

export const start = (rng) => E.startGame("SOUTH", rng);
export const over = (s) => s.phase === "ROUND_OVER" || s.phase === "MATCH_OVER";
export const step = (s) => (s.phase === "TRUMP_SELECT" ? E.selectTrump(s, s.turn, E.chooseTrump(s, s.turn)) : E.play(s, s.turn, E.chooseCard(s, s.turn)));
export const score = (s) => s.roundResult.teamTricks[1] - s.roundResult.teamTricks[2];
export const fair = (s) => score(s) > 0 && score(s) < E.TRICKS_TO_WIN_HAND; // won, but a cleaner win is left to find
export const valid = (n) => Number.isInteger(n) && n !== 0 && Math.abs(n) <= E.TRICKS_TO_WIN_HAND;
export const show = (n) => (n > 0 ? `7–${7 - n}` : `${7 + n}–7`);
export const line = (s) => `Trump ${{ S: "♠", H: "♥", C: "♣", D: "♦" }[s.trump]}, ${s.roundResult.teamTricks[1]} tricks`;
export const goal = "You are the Hâkem. Win the hand and give away as few tricks as you can.";
export const brag = (n) => `I ${n > 0 ? "won" : "lost"} today's Hokm hand ${show(n)}.`;
