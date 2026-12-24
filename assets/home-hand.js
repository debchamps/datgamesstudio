// The homepage deals today's real hand (play/deal.js) for a table this visitor is likely to
// know, asks the first question of the game, and carries the answer to the table:
// /play/callbreak/?deal=today&call=4. Without this script the page keeps a plain link.
import { dealFor } from "/play/deal.js";
import { cardEl, GLYPH } from "/play/mini.js";

const NAMES = { EAST: "Emma", NORTH: "Arthur", WEST: "William" };
const SUITS = { S: "Spades", H: "Hearts", C: "Clubs", D: "Diamonds" };
const together = (list) => list.join(", ").replace(/, ([^,]*)$/, " and $1");

const TABLES = {
  callbreak: {
    title: "Today's hand. What would you call?",
    lead: "Free card games in your browser. Everyone gets these same 13 cards today, and spades are trump. Call your tricks, then win them.",
    question(s) {
      const said = Object.keys(NAMES).filter((p) => s.bids[p]).map((p) => `${NAMES[p]} called ${s.bids[p]}`);
      return `${said.length ? `${together(said)}. ` : ""}I'll win this many tricks:`;
    },
    label: (c) => c, aria: (c) => `Call ${c}`,
  },
  hokm: {
    title: "Five cards. Which suit is trump?",
    lead: "Free card games in your browser. Everyone gets this same Hokm hand today, and you are the Hâkem: name the trump, then race to seven tricks.",
    question: () => "The trump is:",
    label: (c) => GLYPH[c], aria: (c) => `Trump ${SUITS[c]}`,
  },
  "twenty-nine": {
    title: "Today's 29 hand. What would you bid?",
    lead: "Free card games in your browser. Everyone gets these same cards today. Jacks and nines are the big ones. Bid for your team, then hide a trump.",
    question: ({ bidding: b }) => (b.highestBidder ? `${NAMES[b.highestBidder]} bid ${b.highest}. I say:` : "I open the bidding with:"),
    label: (c) => (c === "pass" ? "Pass" : c), aria: (c) => (c === "pass" ? "Pass" : `Bid ${c}`),
    most: 7, // a sensible few; the table offers the rest
  },
  estimation: {
    title: "Today's hand. How many tricks would you take?",
    lead: "Free card games in your browser. Everyone gets these same 13 cards today. Say how many tricks you will take, then take exactly that many.",
  },
};
const LOOKS = { S: "", C: "", H: " is-red", D: " is-red" };

async function draw() {
  const P = window.DATPlayer;
  const box = document.querySelector("[data-home-hand]");
  if (!P || !box) return;
  const { make } = P;
  const part = (name) => box.querySelector(`[data-hand-${name}]`);
  const game = window.DATToday?.nextDeal();
  if (!game) {
    part("title").textContent = "All four hands played";
    part("lead").textContent = "New cards arrive tomorrow. Until then there is a puzzle waiting, and a seat at every table.";
    part("ask").replaceChildren(make("a", { class: "play-big", href: "/daily/" }, make("span", { class: "pb-icon", "aria-hidden": "true" }, "▶"), make("span", {}, make("strong", {}, "Open today's puzzles"))));
    part("note").textContent = "";
    return;
  }
  const rules = await import(`/play/${game}/deal.js`);
  const day = P.today();
  const table = TABLES[game];
  const { start, luck, house } = dealFor(rules, game, day);
  let s = start;
  while (s.turn !== "SOUTH") s = rules.step(s, luck(s));

  const url = `${P.playUrl(game)}?deal=today`;
  const started = P.savedMatch(`${game}:deal`);
  const choices = started ? [] : rules.choices(s).slice(0, table.most);
  const cards = rules.look(s);
  part("title").textContent = table.title;
  part("lead").textContent = table.lead;
  part("note").textContent = `The house scored ${rules.show(house)} with this ${P.DEALS[game]} hand. No download, no signup.`;
  part("ask").replaceChildren(...(choices.length
    ? [make("p", { class: "hh-q" }, table.question(s)),
      make("div", { class: `hh-choices is-${game}` }, ...choices.map((c) => make("a", { class: `hh-choice${LOOKS[c] ?? ""}${c === "pass" ? " is-pass" : ""}`, href: `${url}&call=${c}`, rel: "nofollow", "aria-label": table.aria(c) }, table.label(c))))]
    : [make("a", { class: "play-big", href: url }, make("span", { class: "pb-icon", "aria-hidden": "true" }, "▶"), make("span", {}, make("strong", {}, started ? "Finish today's hand" : "Play this hand"), make("small", {}, `${P.DEALS[game]}, in your browser`)))]));
  const fan = part("cards");
  fan.className = `hh-fan is-${cards.length}`;
  fan.removeAttribute("role");
  fan.setAttribute("aria-label", "Your cards");
  fan.replaceChildren(...cards.map((card, i) => {
    const el = cardEl(card);
    el.style.setProperty("--i", String(i - (cards.length - 1) / 2));
    return el;
  }));
  box.dataset.game = game;
}

// The visitor's region chooses the table, and that is settled within a moment of loading.
const surface = document.querySelector("[data-recommendations]");
if (surface?.dataset.recommendationStatus === "ready") draw();
else document.addEventListener("dat:recommendations-ready", draw, { once: true });
window.addEventListener("pageshow", (event) => { if (event.persisted) draw(); });
