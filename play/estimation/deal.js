// Today's deal for Estimation: one auction round, scored as usual.
// Pure: see play/deal.js for how these are used.
import * as E from "./engine.js";

export const start = (rng) => E.newGame("QUICK", rng);
export const over = (s) => s.phase === "ROUND_OVER";
export const step = (s) => E.apply(s, E.chooseAction(s));
export const score = (s) => s.results.at(-1).players.SOUTH.total;
export const fair = (s) => !s.skipped && score(s) > 0;
export const valid = (n) => Number.isInteger(n) && Math.abs(n) <= 400;
export const show = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
export function line(s) {
  const me = s.results.at(-1).players.SOUTH;
  return s.skipped ? "Nobody bid" : `Said ${me.estimate}, took ${me.taken}`;
}
export const goal = "Say how many tricks you will take, then take exactly that many.";
export const brag = (n) => `I scored ${show(n)} with today's Estimation hand.`;
