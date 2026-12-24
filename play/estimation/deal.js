// Today's deal for Estimation: one auction round, scored as usual.
// Pure: see play/deal.js for how these are used.
import * as E from "./engine.js";
import { t } from "../text.js";

export const start = (rng) => E.newGame("QUICK", rng);
export const over = (s) => s.phase === "ROUND_OVER";
export const step = (s) => E.apply(s, E.chooseAction(s));
export const score = (s) => s.results.at(-1).players.SOUTH.total;
export const fair = (s) => !s.skipped && score(s) > 0;
export const valid = (n) => Number.isInteger(n) && Math.abs(n) <= 400;
export const show = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
export function line(s) {
  const me = s.results.at(-1).players.SOUTH;
  return s.skipped ? t("Nobody bid") : t("Said {n}, took {took}", { n: me.estimate, took: me.taken });
}
export const goal = t("Say how many tricks you will take, then take exactly that many.");
export const brag = (n) => t("I scored {n} with today's Estimation hand.", { n: show(n) });
/** Your cards, as the homepage shows them (assets/home-hand.js). The first question here is a Dash Call, better asked at the table. */
export const look = (s) => E.sortHand(s.hands.SOUTH, null);
export const choices = () => [];
