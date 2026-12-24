// Finds the hands for the playable rules pages, for SEEDS in play/try-hands.js:
//   node tools/find_try_hands.mjs
import { TABLES, TRICKS, load, open, moment, untilYou } from "../play/try-hands.js";

/** Every way the three tricks can go: the decisions met on each. */
export function paths(g, start, luck) {
  const out = [];
  const go = (s, seen, left) => {
    const now = moment(g, s);
    for (const card of now.legal) {
      let next = g.play(s, card);
      const done = g.done(s);
      while (g.done(next) === done) next = g.bot(next, luck(next));
      const path = [...seen, now];
      if (left === 1) out.push(path);
      else if (!g.playing(next)) return void out.push([]);
      else go(untilYou(g, next, luck), path, left - 1);
    }
  };
  go(start, [], TRICKS);
  return out;
}

export function rate(all, mustBeat) {
  let worst = 9;
  for (const path of all) {
    if (path.length < TRICKS) return 0;
    const follow = path.some((m) => m.kind === "follow" && m.limited);
    const empty = path.some((m) => m.kind === "void");
    worst = Math.min(worst, (follow ? 2 : 0) + (empty ? 2 : 0) + (path.some((m) => m.kind === "lead") ? 1 : 0));
  }
  const first = all[0][0];
  if (mustBeat && !(first.kind === "follow" && first.legal.length < first.hand.filter((c) => c.suit === first.led).length)) worst = Math.min(worst, 4); // Callbreak: show the "beat it if you can" rule
  return worst + (first.kind === "follow" && first.legal.length > 1 && first.limited ? 1 : 0); // a real choice to begin with
}

if (process.argv[1]?.endsWith("find_try_hands.mjs")) {
  for (const game of TABLES) {
    const g = await load(game);
    let best = [0, 0];
    for (let seed = 1; seed < 12000 && best[0] < 6; seed++) {
      const at = open(g, seed);
      if (!at || (["baloot", "belote", "estimation"].includes(game) && !g.trump(at.start))) continue;
      const score = rate(paths(g, at.start, at.luck), game === "callbreak");
      if (score > best[0]) best = [score, seed];
    }
    console.log(game, "seed", best[1], "score", best[0]);
  }
}
