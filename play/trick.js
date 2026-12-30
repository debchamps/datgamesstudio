// The cards in the middle of the table, for every trick game under /play/ (styles: "Trick area"
// in play.css). It does two jobs:
//   1. finds the room between the seats, the status line and the table edge, and sizes and places
//      the four cards inside it, so no card is ever under an avatar
//   2. moves the cards as the Android and iOS apps do: a card leaves its player's seat (yours
//      leaves your hand), turns over on the way and lands with a small tilt; the card that is
//      winning sits raised in a pool of light; then the others slide under it and the trick
//      travels to the seat that won it
// Times and curves are the apps' (WinningCardLook.kt, TableFeel.kt).
//
//   const trick = createTrick(el.trick, cardEl);
//   trick.show([{ seat: "WEST", card }], "WEST");   // on every render; the second is who leads
//   await trick.collect("WEST");                    // after the trick has been shown for a moment

const LAND = "cubic-bezier(.25, .9, .35, 1.1)"; // runs a little past the slot and settles back
const TURN = "cubic-bezier(.25, .46, .45, .94)";
const GATHER = "cubic-bezier(.45, .03, .52, .96)";
const FLY = "cubic-bezier(.4, 0, .2, 1)";
const CLOSE = "cubic-bezier(.2, 0, 0, 1)";
const LEAN = { NORTH: -3, EAST: 4, SOUTH: 2.5, WEST: -4 };
const RATIO = 77 / 54; // card height for a width of 1
const GAP = 8; // clear space around the cards
const ORDER = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];

const idOf = (card) => card.suit + card.rank;

/** Who leads a trick, for games ranked 2 to ace with an optional trump suit. */
export function leader(plays, trump = null) {
  if (!plays.length) return null;
  const suit = trump && plays.some((p) => p.card.suit === trump) ? trump : plays[0].card.suit;
  const power = (p) => (p.card.suit === suit ? ORDER.indexOf(p.card.rank) : -1);
  return plays.reduce((best, p) => (power(p) > power(best) ? p : best)).seat;
}

/**
 * The largest cards that fit in a space `width` by `height`, and how far each sits from the
 * middle: { w: card width, x: west/east, y: north/south }. A low space gets a wide, flat
 * diamond and a narrow one a tall diamond; both keep every rank in view.
 */
export function arrange(width, height, cap) {
  let best = null;
  for (let y = 0.22; y < 0.565; y += 0.02) {
    const roomy = (y - 0.22) / 0.34; // 0 = flat, 1 = tall
    const least = y >= 0.44 ? 0.62 : 0.94;
    const w = Math.min(cap, height / (RATIO * (1 + 2 * y) + 0.18), width / (1.2 + 2 * least));
    const x = Math.max(least, Math.min(1.06 - 0.12 * roomy, (width / w - 1.2) / 2));
    const score = w * (0.82 + 0.18 * roomy);
    if (!best || score > best.score) best = { w, x: x * w, y: y * w * RATIO, score, close: x < 0.94 || y < 0.5 };
  }
  return best;
}

export function createTrick(box, cardEl) {
  const table = box.closest(".table");
  const hand = document.querySelector(".play-page .hand");
  const status = table.querySelector(".status");
  const fastTest = new URLSearchParams(location.search).has("fast");
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const still = () => fastTest || calm?.matches || !box.animate;
  const pace = (ms) => window.DATTable?.wait(ms) ?? ms; // "Fast play"
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const make = (cls) => Object.assign(document.createElement("div"), { className: cls });
  const seatOf = (seat) => table.querySelector(`.seat-${seat.toLowerCase()}`);
  const centre = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; };
  /** Ends when the animation does, or soon after if the page is hidden and nothing is drawn. */
  const run = (el, frames, options) => { const a = el.animate(frames, options); return Promise.race([a.finished.catch(() => {}), wait(options.duration + (options.delay || 0) + 150)]); };

  const slots = new Map(); // card id -> { slot, move, turn, seat, tilt, landed }
  const light = make("trick-light");
  let cap = 0;
  let statusRoom = 0;
  let size = "";
  let marks = 0;

  // ---------- 1. Room for the cards ----------
  function place() {
    const area = box.getBoundingClientRect();
    if (!area.width) return;
    cap = hand?.querySelector(".pcard")?.offsetWidth || cap || 70;
    const middle = area.left + area.width / 2;
    let top = area.top + GAP;
    let bottom = area.bottom - GAP;
    let half = area.width / 2 - GAP;
    const north = seatOf("NORTH")?.getBoundingClientRect();
    if (north?.height) top = Math.max(top, north.bottom + GAP);
    for (const el of [seatOf("SOUTH"), seatOf("SOUTH")?.querySelector(".badges")]) {
      const r = el?.getBoundingClientRect();
      if (r?.height) bottom = Math.min(bottom, r.top - GAP);
    }
    if (status?.offsetHeight) {
      const line = status.getBoundingClientRect();
      statusRoom = Math.max(statusRoom, Math.min(line.height, 60)); // a long message must not cover a card
      if (line.right > middle - cap / 2) bottom = Math.min(bottom, line.bottom - statusRoom - GAP);
    }
    const west = seatOf("WEST")?.getBoundingClientRect();
    const east = seatOf("EAST")?.getBoundingClientRect();
    if (west?.width) half = Math.min(half, middle - west.right - GAP);
    if (east?.width) half = Math.min(half, east.left - middle - GAP);
    const { w, x, y, close } = arrange(Math.max(90, half * 2), Math.max(70, bottom - top), cap);
    table.classList.toggle("is-close-trick", close);
    for (const [name, value] of [["--tw", w], ["--tx", x], ["--ty", y], ["--tcy", (top + bottom) / 2 - area.top]]) table.style.setProperty(name, `${value.toFixed(1)}px`);
    size = `${table.offsetWidth}x${table.offsetHeight}`;
    if (light.dataset.seat) shine(light.dataset.seat);
  }
  const resized = () => size !== `${table.offsetWidth}x${table.offsetHeight}`;
  if ("ResizeObserver" in window) {
    new ResizeObserver(() => { if (resized()) { statusRoom = 0; place(); } }).observe(table);
    if (status) new ResizeObserver(() => { if (status.offsetHeight > statusRoom + 1 && statusRoom < 60) place(); }).observe(status);
  }

  // ---------- 2. The hand: your card leaves from where it was, the rest close the gap ----------
  let from = null; // where the card you pressed was
  const spots = new Map(); // card name -> its place in the hand
  const nameOf = (button) => button.querySelector(".pcard")?.getAttribute("aria-label");
  function closeHand() {
    const base = hand.getBoundingClientRect();
    const old = new Map(spots);
    const cards = [...hand.querySelectorAll(".hand-card")];
    spots.clear();
    for (const b of cards) {
      const r = b.getBoundingClientRect();
      spots.set(nameOf(b), { x: r.left - base.left, y: r.bottom - base.bottom, w: r.width });
    }
    // The same cards, or one fewer. A new deal or a passed hand is drawn afresh.
    if (still() || !cards.length || old.size - cards.length > 1 || cards.some((b) => !old.has(nameOf(b)))) return;
    for (const b of cards) {
      const was = old.get(nameOf(b));
      const now = spots.get(nameOf(b));
      const dx = was.x - now.x, dy = was.y - now.y;
      if (was.w !== now.w || Math.hypot(dx, dy) < 1) continue;
      b.querySelector(".pcard").animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: pace(Math.min(380, 200 + Math.hypot(dx, dy) * 0.9)), easing: CLOSE });
    }
  }
  if (hand && box.animate && "MutationObserver" in window) {
    hand.addEventListener("click", (e) => {
      const b = e.target.closest(".hand-card");
      if (b && !b.disabled) from = { id: nameOf(b), at: Date.now(), ...centre(b) };
    }, true);
    let frame = 0;
    new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; closeHand(); }); }).observe(hand, { childList: true });
  }

  // ---------- 3. Cards in, marked, and out ----------
  function deal({ seat, card }) {
    const slot = make(`trick-slot slot-${seat.toLowerCase()}`);
    slot.dataset.card = idOf(card); // for play/moments.js
    const move = make("tc-move");
    const turn = make("tc-turn");
    const tilt = LEAN[seat] + ((ORDER.indexOf(card.rank) * 3 + card.suit.charCodeAt(0)) % 5 - 2) * 0.8;
    turn.style.setProperty("--tilt", `${tilt.toFixed(1)}deg`);
    turn.append(cardEl(card));
    move.append(turn);
    slot.append(move);
    const play = { slot, move, turn, seat, tilt, landed: Promise.resolve() };
    slots.set(idOf(card), play);
    box.append(slot);
    return play;
  }

  function bring(play) {
    const to = centre(play.slot);
    const mine = play.seat === "SOUTH";
    const pressed = mine && from && Date.now() - from.at < 1500 && from.id === play.turn.querySelector(".pcard").getAttribute("aria-label");
    const start = pressed ? from : centre(seatOf(play.seat).querySelector("img, .av") || seatOf(play.seat));
    if (mine) from = null;
    const dx = start.x - to.x, dy = start.y - to.y;
    const duration = pace(Math.min(420, 300 + Math.max(0, Math.hypot(dx, dy) - 150) * 0.35));
    const scale = pressed ? start.w / to.w : 0.6;
    if (pressed) table.classList.add("is-throwing"); // over the hand and your name while it leaves
    play.landed = run(play.move, [{ transform: `translate(${dx}px, ${dy}px) scale(${scale.toFixed(3)})` }, { transform: "none" }], { duration, easing: LAND });
    if (pressed) play.landed.then(() => table.classList.remove("is-throwing"));
    if (mine) {
      run(play.turn, [{ transform: "rotate(0deg)" }, { transform: `rotate(${play.tilt}deg)` }], { duration, easing: TURN });
      return;
    }
    // Face down until half way round.
    const back = make("pcard pcard-back");
    play.turn.append(back);
    run(play.turn, [{ transform: "perspective(900px) rotate(0deg) rotateY(180deg)" }, { transform: `perspective(900px) rotate(${play.tilt}deg) rotateY(0deg)` }], { duration, easing: TURN });
    run(back, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], { duration, easing: TURN, fill: "forwards" }).then(() => back.remove());
  }

  function shine(seat) {
    const play = [...slots.values()].find((p) => p.seat === seat);
    const on = !!play && slots.size > 1;
    if (on) {
      light.style.transform = `translate(-50%, -50%) translate(${{ WEST: "calc(var(--tx) * -1)", EAST: "var(--tx)" }[seat] || "0px"}, ${{ NORTH: "calc(var(--ty) * -1)", SOUTH: "var(--ty)" }[seat] || "0px"})`;
      light.dataset.seat = seat;
    } else delete light.dataset.seat;
    light.classList.toggle("is-on", on);
  }

  function mark(seat) {
    for (const p of slots.values()) {
      p.slot.classList.toggle("is-winner", slots.size > 1 && p.seat === seat);
      p.slot.classList.toggle("is-beaten", slots.size > 1 && !!seat && p.seat !== seat);
    }
    shine(seat);
  }

  /** Draws the trick. Cards already on the table stay as they are; a new one is brought in. */
  function show(plays, best = null) {
    const ids = new Set(plays.map((p) => idOf(p.card)));
    for (const [id, p] of slots) if (!ids.has(id)) { p.slot.remove(); slots.delete(id); }
    if (!light.isConnected) box.prepend(light);
    if (!slots.size) { mark(null); if (plays.length) place(); }
    const fresh = plays.filter((p) => !slots.has(idOf(p.card))).map(deal);
    if (fresh.length === 1 && !still()) bring(fresh[0]); // several at once: a match picked up again
    const turn = ++marks;
    const landed = [...slots.values()].map((p) => p.landed);
    if (still() || !fresh.length) mark(best);
    else Promise.all(landed).then(() => { if (turn === marks) mark(best); });
  }

  /** The trick leaves the table for the seat that won it. */
  async function collect(winner) {
    const mine = [...slots.values()];
    if (fastTest) return;
    if (still()) return wait(pace(350));
    await Promise.all(mine.map((p) => p.landed));
    const win = mine.find((p) => p.seat === winner);
    if (!win || !win.slot.isConnected) return;
    const seat = seatOf(winner);
    const face = seat.querySelector("img, .av") || seat;
    const at = centre(win.slot);
    const goal = centre(face);
    const dx = goal.x - at.x, dy = goal.y - at.y;
    const unit = at.w / 58;
    const under = pace(210), after = pace(150);
    const flight = pace(Math.min(520, 400 + Math.max(0, Math.hypot(dx, dy) - 200) * 0.3));
    marks++;
    table.classList.add("is-collecting");
    win.slot.classList.add("is-on-top");
    mine.forEach((p, i) => {
      if (p === win) return;
      const c = centre(p.slot);
      const fan = i - 1.5;
      run(p.move, [{ transform: "none" }, { transform: `translate(${at.x - c.x + fan * 2.4 * unit}px, ${at.y - c.y - fan * 1.2 * unit}px)` }], { duration: under, easing: GATHER, fill: "forwards" });
    });
    const gone = mine.map((p) => {
      const rest = getComputedStyle(p.slot).transform;
      run(p.turn, [{ transform: `rotate(${p.tilt}deg)` }, { transform: `rotate(${p.tilt / 2}deg) scale(.6)` }], { delay: after, duration: flight, easing: FLY, fill: "forwards" });
      run(p.slot, [{ opacity: 1 }, { opacity: 0 }], { delay: after + flight * 0.65, duration: flight * 0.35, fill: "forwards" });
      return run(p.slot, [{ transform: rest }, { transform: `translate(${dx}px, ${dy}px) ${rest}` }], { delay: after, duration: flight, easing: FLY, fill: "forwards" });
    });
    setTimeout(() => light.classList.remove("is-on"), after);
    setTimeout(() => { if (win.slot.isConnected) face.animate([{ transform: "scale(1.08)" }, { transform: "scale(1.2)", offset: 0.4 }, { transform: "scale(1)" }], { duration: pace(360), easing: "ease-out" }); }, after + flight * 0.8);
    await Promise.all(gone);
    table.classList.remove("is-collecting");
    for (const [id, p] of slots) if (mine.includes(p)) { p.slot.remove(); slots.delete(id); }
    delete light.dataset.seat;
  }

  return { show, collect, place };
}
