// The moments of a game, for every card table under /play/: hearts or spades are broken, the trump
// is shown, a King and Queen are declared, points are won, a bid is made, the match is won.
// What each one looks like and when it fires come from the Android apps.
//
//   const moments = createMoments();
//   moments.sign({ look: "heart", words: t("Hearts broken") });   // a small sign; play goes on
//   await moments.play("sweep", { cards, words: t("Every trick") }); // a big one; the game waits
//
// Small signs are page elements (styles: "Moments" in play.css). Big ones are drawn by scenes.js,
// which is only fetched once someone starts playing. All of it is skipped in ?fast, with reduced
// motion and in browsers without the parts it needs, and a tap or key ends a big one early.

import { leader } from "./trick.js";

const POP = "cubic-bezier(.2, .8, .3, 1)";
const AWAY = "cubic-bezier(.4, 0, 1, 1)";
const SHAPE = {
  heart: "M50 98C32 80 6 62 5 38C4 7 42 4 50 30C58 4 96 7 95 38C94 62 68 80 50 98Z",
  spade: "M50 1C44 17 3 32 3 59C3 76 15 85 28 85C36 85 42 82 45.5 77C45 88 41 94 32 99L68 99C59 94 55 88 54.5 77C58 82 64 85 72 85C85 85 97 76 97 59C97 32 56 17 50 1Z",
};
const SEAM = "50,0 57,22 45,40 56,58 46,76 50,100";

export function createMoments({ seats } = {}) {
  const table = document.querySelector(".play-page .table");
  const fastTest = new URLSearchParams(location.search).has("fast");
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const still = () => fastTest || calm?.matches || !table?.animate;
  const pace = (ms) => window.DATTable?.wait(ms) ?? ms; // "Fast play"
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const make = (cls, ...inside) => { const n = Object.assign(document.createElement("div"), { className: cls }); n.append(...inside.filter(Boolean)); return n; };
  /** Ends when the animation does, or soon after if the page is hidden and nothing is drawn. */
  const run = (el, frames, options) => { const a = el.animate(frames, { fill: "both", ...options }); return Promise.race([a.finished.catch(() => {}), wait(options.duration + (options.delay || 0) + 150)]); };

  seats ??= Object.fromEntries(["NORTH", "EAST", "SOUTH", "WEST"].map((name) => {
    const root = table?.querySelector(`.seat-${name.toLowerCase()}`);
    return [name, root && { root, face: root.querySelector("img, .av"), line: root.querySelector(":scope > div") }];
  }));

  // ---------- Big ones ----------
  let stage = null, loading = null, playing = false, mine;
  const load = () => (loading ??= import("./scenes.js").then((m) => { stage = m.createStage(table, seats); return stage; }).catch(() => null));
  if (table && !still()) {
    // Nothing is celebrated before you have touched the table: a match picked up again just goes on.
    const begin = () => { if (playing) return; playing = true; load(); pictureOf(seats.SOUTH?.face).then((p) => { mine = p; }); };
    const press = () => { if (stage?.holding()) stage.cut(); begin(); };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", press, true);
  }
  const speed = () => Math.min(1.8, 1000 / pace(1000));

  /** A picture the canvas can draw. Estimation's faces are shapes in the page, so they become one. */
  async function pictureOf(face) {
    if (!face || face.tagName === "IMG") return face?.naturalWidth ? face : undefined;
    const shape = document.querySelector(face.querySelector("use")?.getAttribute("href") || "none");
    if (!shape) return undefined;
    const pic = new Image();
    pic.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="${shape.getAttribute("viewBox")}">${shape.innerHTML}</svg>`)}`;
    return pic.decode().then(() => pic, () => undefined);
  }

  /** Plays one scene of scenes.js. Wait for it, unless the scene is one that runs over the game. */
  async function play(name, options = {}) {
    if (still() || !playing || document.hidden || !(await load())) return;
    const { act, done } = stage.play(name, name === "win" ? { face: mine, ...options } : options, speed());
    if (!act.over) table.classList.add("is-celebrating"); // the status line and the like step back
    await done;
    if (!stage.holding()) table.classList.remove("is-celebrating");
  }

  // ---------- Signs ----------
  let signs = 0;
  /** A suit that cracks along a jagged line and falls open. */
  function broken(shape) {
    const art = make(`ms-broken ms-${shape}`);
    art.innerHTML = `<svg viewBox="-14 -6 128 116" aria-hidden="true">
      <defs><linearGradient id="ms-heart" x2="0" y2="1"><stop stop-color="#ff6b7e"/><stop offset="1" stop-color="#e01e37"/></linearGradient><linearGradient id="ms-spade" x2="0" y2="1"><stop stop-color="#fff0b8"/><stop offset="1" stop-color="#d99a22"/></linearGradient>
      <clipPath id="ms-left"><polygon points="-20,-10 50,-10 ${SEAM} 50,110 -20,110"/></clipPath><clipPath id="ms-right"><polygon points="120,-10 50,-10 ${SEAM} 50,110 120,110"/></clipPath></defs>
      <g class="ms-half ms-half-left"><path clip-path="url(#ms-left)" fill="url(#ms-${shape})" d="${SHAPE[shape]}"/></g><g class="ms-half ms-half-right"><path clip-path="url(#ms-right)" fill="url(#ms-${shape})" d="${SHAPE[shape]}"/></g>
      <polyline class="ms-crack" points="${SEAM}"/></svg>`;
    return art;
  }
  /** One card that turns over to show the trump. */
  const turned = (cardEl, suit, card) => {
    const front = cardEl(card || { rank: "A", suit });
    if (!card) front.classList.add("ms-suit-card"); // only the suit matters
    return make("ms-flip", front, make("pcard pcard-back"));
  };

  /** Under the cards on the table, but never over your name. */
  function under(node) {
    const box = table.getBoundingClientRect();
    const slots = [...table.querySelectorAll(".trick-slot")].map((s) => s.getBoundingClientRect().bottom - box.top);
    const floor = (seats.SOUTH?.root.getBoundingClientRect().top ?? box.bottom) - box.top;
    const h = node.offsetHeight;
    node.style.top = `${Math.round(Math.min(slots.length ? Math.max(...slots) + 6 : box.height * 0.6, floor - h - 4) + h / 2)}px`;
  }

  /**
   * A sign on the table. look: heart, spade, trump, pair, yours or stake (or one of the three below); art: what is drawn on it;
   * to: an element it shrinks into when it goes. Play goes on underneath, or wait for the promise.
   */
  async function sign({ look, words, sub, art, place = "middle", hold = 900, delay = 0, to, confetti }) {
    if (still() || document.hidden) return;
    const mine = ++signs;
    if (delay) await wait(pace(delay));
    if (mine !== signs) return; // another sign, or a new match
    table.querySelectorAll(".moment-sign").forEach((old) => old.remove());
    const say = make("ms-words", Object.assign(document.createElement("b"), { dir: "auto", textContent: words }));
    if (sub) say.append(Object.assign(document.createElement("small"), { dir: "auto", textContent: sub }));
    if (look === "heart" || look === "spade") art = broken(look);
    const card = make("ms-card", art, say, make("ms-shine"));
    const node = make(`moment-sign look-${look}`, card);
    node.setAttribute("aria-hidden", "true"); // the status line says the same
    table.append(node);
    if (place === "under") under(node);
    if (confetti) play("confetti");
    if (look === "heart") await run(card, [{ opacity: 0, transform: "translateY(-18px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: POP });
    else await run(card, [{ opacity: 0, transform: "scale(.5)" }, { opacity: 1, transform: "scale(1.12)", offset: 0.6 }, { opacity: 1, transform: "none" }], { duration: 340, easing: "ease-out" });
    await wait(pace(hold));
    if (!node.isConnected) return;
    const end = to?.isConnected && to.offsetWidth ? to.getBoundingClientRect() : null;
    if (end) {
      const at = card.getBoundingClientRect();
      await run(card, [{ opacity: 1, transform: "none" }, { opacity: 0.9, offset: 0.8 }, { opacity: 0, transform: `translate(${end.left + end.width / 2 - at.left - at.width / 2}px, ${end.top + end.height / 2 - at.top - at.height / 2}px) scale(.16)` }], { duration: pace(380), easing: "cubic-bezier(.5, 0, .3, 1)" });
      to.animate([{ transform: "scale(1)" }, { transform: "scale(1.16)" }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
    } else await run(card, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: look === "heart" ? "translateY(-14px)" : "scale(.9)" }], { duration: 250, easing: AWAY });
    node.remove();
  }

  /** The trump, shown to everyone; it then goes to its place at the edge of the table. card: the one turned up. */
  const trump = ({ suit, card, mark, cardEl, words, sub, place, hold = 1000 }) => sign({
    look: "trump",
    art: card || suit ? turned(cardEl, suit, card) : mark && Object.assign(make("ms-sun"), { textContent: mark }),
    words, sub, place, hold,
    to: table?.querySelector(".chip-trump:not([hidden])"),
  });
  /** A King and Queen side by side. mine: gold and paper for you, green for anyone else. */
  const pair = ({ suit, cardEl, mine, ...rest }) => sign({ look: mine ? "yours" : "pair", place: "under", art: make("ms-fan", cardEl({ rank: "K", suit }), cardEl({ rank: "Q", suit })), confetti: mine, hold: mine ? 1150 : 850, delay: 380, ...rest });
  /** The round is worth more: a red seal with ×2 or ×4 on it. */
  const stake = ({ times, ...rest }) => sign({ look: "stake", art: make("ms-stake", times), ...rest });

  /** A few words at one seat. tone: good or bad. */
  async function badge(seat, words, tone = "good") {
    const root = seats[seat]?.root;
    if (still() || !root || document.hidden) return;
    const node = make(`moment-badge is-${tone}`, words);
    node.setAttribute("aria-hidden", "true");
    node.dir = "auto";
    table.append(node);
    const T = table.getBoundingClientRect(), r = root.getBoundingClientRect(), w = node.offsetWidth, h = node.offsetHeight;
    node.style.left = `${Math.round(Math.max(6, Math.min(T.width - w - 6, r.left + r.width / 2 - T.left - w / 2)))}px`;
    const line = table.querySelector(".status")?.getBoundingClientRect(); // yours goes above the status line
    node.style.top = `${Math.round(seat === "SOUTH" ? Math.min(r.top, line?.height ? line.top : r.top) - T.top - h - 6 : r.bottom - T.top + 6)}px`;
    await run(node, [{ opacity: 0, transform: "scale(.7)" }, { opacity: 1, transform: "scale(1.12)", offset: 0.65 }, { opacity: 1, transform: "none" }], { duration: 270, easing: "ease-out" });
    await wait(pace(1500));
    await run(node, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 });
    node.remove();
  }

  /** Something bad reaches a player: one short shake and a red flash. gold: only a gold flash. */
  function hit(seat, gold = false) {
    const face = seats[seat]?.face;
    if (still() || !face) return;
    const rgb = gold ? "255,205,80" : "200,0,12", size = seat === "SOUTH" ? 4.5 : 3;
    face.animate([{ boxShadow: `0 0 0 5px rgba(${rgb},.8), 0 0 26px 10px rgba(${rgb},.7)` }, { boxShadow: `0 0 0 5px rgba(${rgb},0), 0 0 26px 10px rgba(${rgb},0)` }], { duration: 600, easing: "ease-out" });
    if (!gold) face.animate([0, 1, -0.85, 0.6, -0.4, 0.2, 0].map((k) => ({ transform: `translateX(${k * size}px)` })), { duration: 300 });
  }

  /** The Queen of Spades is in the trick: a slow red heartbeat, or steady gold when you want her. */
  let dreadful = "";
  function dread(card, gold = false) {
    const id = card ? card.suit + card.rank : "";
    if (!table) return;
    table.classList.toggle("is-gold", !!id && gold);
    if (id === dreadful) return;
    dreadful = id;
    if (!id) return table.classList.remove("has-queen");
    setTimeout(() => {
      if (dreadful !== id) return;
      table.classList.add("has-queen");
      table.querySelector(`.trick-slot[data-card="${id}"]`)?.classList.add("is-queen");
    }, still() ? 0 : pace(300)); // when she has landed
  }

  // ---------- What a trick is worth ----------
  /**
   * Puts a coin (or a heart, or the Queen) on every card that scores. Call it when the trick is
   * complete, then .fly() once the cards have gone; that ends when the last one has landed.
   * worth(play) says { points, kind } for a play, or nothing. Returns null when there is nothing to show.
   */
  function points({ plays, winner, worth, gold }) {
    if (still() || !stage || !playing || document.hidden) return null;
    const coins = [];
    for (const p of plays) {
      const it = worth(p), slot = it && table.querySelector(`.trick-slot[data-card="${p.card.suit}${p.card.rank}"]`);
      if (!slot) continue;
      slot.classList.add(`pays-${it.kind}`);
      const at = stage.place(slot);
      coins.push({ ...it, x: at.x, y: at.y });
    }
    if (!coins.length) return null;
    coins.sort((a, b) => a.points - b.points); // the dearest on top
    const size = Math.max(0.8, Math.min(1.25, stage.place(table.querySelector(".trick-slot")).w / 52));
    const { done, act } = stage.play("coins", { coins, to: winner, gold, size, wait: 380 }, speed());
    return { fly: () => { act.o.gone = act.t || 0; return Promise.race([done, wait(pace(560 + coins.length * 70) + 200)]).then(() => { act.end(); arrive(winner); }); } };
  }

  /** The score at a seat jumps as the points reach it. */
  function arrive(seat) {
    seats[seat]?.line?.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)", boxShadow: "0 0 0 2px rgba(255,213,99,.9), 0 0 22px rgba(255,213,99,.7)" }, { transform: "scale(1)" }], { duration: 420, easing: "ease-out" });
  }

  /** Takes everything off the table: a new match has begun. */
  function clear() {
    signs++;
    stage?.clear();
    table?.querySelectorAll(".moment-sign, .moment-badge").forEach((n) => n.remove());
    dread(null);
  }

  return { play, sign, trump, pair, stake, badge, hit, dread, points, clear };
}

/** Who won each trick, and with which card: [{ seat, card }]. Takes the tricks as any engine keeps them. */
export function trickWinners(tricks, trump = null) {
  return tricks.map((x) => {
    const plays = (x.plays || x.cards || x).map((p) => ({ seat: p.seat || p.player || p.position, card: p.card }));
    const seat = x.winner || leader(plays, trump);
    return plays.find((p) => p.seat === seat);
  });
}
