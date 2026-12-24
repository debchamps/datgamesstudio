// "Try three tricks" at the top of each rules page: a real hand against the game's own computer
// players, with a line before each card (what the rules ask) and after each trick (who won, why).
// The rules live in try-hands.js; without this script the page keeps its plain "Play" link.
import { SEEDS, TRICKS, load, open, moment, advice, verdict, refusal } from "./try-hands.js";
import { cardEl, GLYPH } from "./mini.js";

const SUITS = { S: "spades", H: "hearts", C: "clubs", D: "diamonds" };

export function start(box) {
  const game = box.dataset.try;
  const cta = box.querySelector(".play-big");
  const url = cta.getAttribute("href");
  const track = (action, more = {}) => window.datTrack?.("guide_try", { action, game, ...more });
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const pause = calm ? 0 : 480;
  const make = (tag, cls, ...children) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    el.append(...children.filter((c) => c !== null));
    return el;
  };

  const coach = make("p", "try-coach");
  coach.setAttribute("aria-live", "polite");
  const felt = make("div", "try-felt");
  const goal = make("p", "try-goal");
  const hand = make("div", "try-hand");
  hand.setAttribute("role", "group");
  hand.setAttribute("aria-label", "Your cards");
  let g, s, luck, played, won, busy, run = 0, touched = false;

  function drawTable(cards, winner) {
    const seat = (id) => {
      const name = id === "SOUTH" ? "You" : g.names[id];
      const el = make("div", `try-seat is-${id.toLowerCase()}${winner === id ? " is-winner" : ""}`);
      const card = cards.find((p) => p.seat === id)?.card;
      el.append(card ? cardEl(card) : make("span", "try-slot"), make("span", "try-name", name + (g.partner && id === "NORTH" ? " (partner)" : "")));
      return el;
    };
    const trump = g.trump(s);
    const chip = make("span", "try-trump");
    if (trump) {
      const glyph = make("b", trump === "H" || trump === "D" ? "is-red" : "", GLYPH[trump]);
      glyph.setAttribute("role", "img");
      glyph.setAttribute("aria-label", SUITS[trump]);
      chip.append("Trump ", glyph);
    } else chip.textContent = "No trump";
    felt.replaceChildren(chip, make("span", "try-count", `Trick ${Math.min(played + 1, TRICKS)} of ${TRICKS}`), ...["NORTH", "WEST", "EAST", "SOUTH"].map(seat));
    goal.textContent = g.goal(s);
  }

  function drawHand(yours) {
    const { legal, hand: cards } = yours ? moment(g, s) : { legal: [], hand: g.hand(s) };
    hand.replaceChildren(...cards.map((card) => {
      const ok = legal.some((c) => c.suit === card.suit && c.rank === card.rank);
      const b = make("button", `try-card${yours ? (ok ? " is-legal" : " is-out") : ""}`, cardEl(card));
      b.type = "button";
      if (!ok) b.setAttribute("aria-disabled", "true");
      b.addEventListener("click", () => {
        if (busy || !yours) return;
        if (ok) throwCard(card);
        else { coach.textContent = refusal(g, s, card); b.classList.remove("is-no"); void b.offsetWidth; b.classList.add("is-no"); }
      });
      return b;
    }));
  }

  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  /** Shows the other players' cards one by one. Ends early if the hand is started again. */
  async function bots(stop) {
    const mine = run;
    while (!stop(s)) {
      if (pause) await wait(pause);
      if (mine !== run) return false;
      const before = g.done(s);
      s = g.bot(s, luck(s));
      if (g.done(s) === before) drawTable(g.trick(s));
    }
    return true;
  }

  function yourTurn() {
    busy = false;
    drawTable(g.trick(s));
    drawHand(true);
    coach.textContent = advice(g, s);
  }

  async function throwCard(card) {
    if (!touched) { touched = true; track("start"); }
    busy = true;
    const done = g.done(s);
    const mine = run;
    s = g.play(s, card);
    drawHand(false);
    if (g.done(s) === done) {
      drawTable(g.trick(s));
      if (!(await bots((now) => g.done(now) > done))) return;
    }
    if (mine !== run) return;
    const { winner, card: best, text } = verdict(g, s);
    drawTable(g.last(s), winner);
    played++;
    if (winner === "SOUTH") won++;
    const name = winner === "SOUTH" ? "You win" : `${g.names[winner]} wins`;
    coach.replaceChildren(make("strong", "", `${name} with the ${best.rank}${GLYPH[best.suit]}.`), ` ${text}`);
    const next = played < TRICKS;
    const go = make("button", "try-next", next ? "Next trick" : "What now?");
    go.type = "button";
    go.addEventListener("click", next ? nextTrick : finish);
    hand.replaceChildren(go);
    go.focus({ preventScroll: true });
    if (!next) track("complete", { tricks_won: won });
  }

  async function nextTrick() {
    drawTable([]);
    drawHand(false);
    coach.textContent = s.turn === "SOUTH" ? "" : `${g.names[s.turn]} won the last trick, so ${g.names[s.turn]} leads.`;
    if (!(await bots((now) => now.turn === "SOUTH"))) return;
    yourTurn();
    hand.querySelector(".is-legal")?.focus({ preventScroll: true });
  }

  function finish() {
    const again = make("button", "try-again", "Same hand again");
    again.type = "button";
    again.addEventListener("click", begin);
    coach.replaceChildren(make("strong", "", `You won ${won} of ${TRICKS} tricks.`), ` That is how every trick works. The full game adds ${box.dataset.tryMore}.`);
    hand.replaceChildren(cta, again);
    cta.focus({ preventScroll: true });
  }

  function begin() {
    run++;
    played = 0;
    won = 0;
    const at = open(g, SEEDS[game]);
    s = at.start;
    luck = at.luck;
    yourTurn();
  }

  return load(game).then((loaded) => {
    g = loaded;
    begin();
    box.querySelector(".try-body").replaceChildren(goal, felt, coach, hand);
    box.classList.add("is-on");
  });
}

for (const box of document.querySelectorAll("[data-try]")) start(box).catch(() => {}); // the link stays
