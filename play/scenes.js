// The big celebrations of the card tables under /play/, drawn on one canvas over the table.
// They come from the Android apps (AndroidGames/docs/celebration-mocks and HeartsMoments.kt), laid
// out again for a table of any shape. play/moments.js decides when they run and loads this file
// after the first card, so a page is never slower for having them.
//
// A scene is a function of time only: draw(c, t, g, o).
//   c  the canvas, already scaled: (0, 0) is the middle of the table and the table is about
//      360 units wide on a phone, more on a laptop
//   t  milliseconds since it began
//   g  where things are (see measure): seats, the free space between them
//   o  what to show: cards, words, seats
// Nothing is kept between frames, so a scene can be cut short at any moment.

const TAU = Math.PI * 2;
const RTL = /[\u0590-\u08ff]/;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const seg = (t, from, long) => clamp((t - from) / long); // 0..1 through a part of the scene
const out = (x) => 1 - (1 - clamp(x)) ** 3;
const inn = (x) => clamp(x) ** 3;
const both = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2; };
const back = (x, k = 1.7) => { x = clamp(x); return 1 + (k + 1) * (x - 1) ** 3 + k * (x - 1) ** 2; };
const hump = (x) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x));
const slam = (t, hit, d = 160) => inn(seg(t, hit - d, d)); // speeds up into the table
const kick = (t, hit, size = 4, d = 260) => { const x = (t - hit) / d; return x < 0 || x > 1 ? 0 : Math.sin(x * 22) * size * (1 - x) ** 2; };
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const rng = (i, a, b) => a + (b - a) * rnd(i);

const GOLD = "255,209,102", EMBER = "255,122,46", PEARL = "214,224,255", STEEL = "160,205,255", MINT = "127,240,214", WARM = "255,226,160";
const INK = {
  gold: ["#fff6d2", "#ffd563", "#c98a17", GOLD],
  ember: ["#ffe9bd", "#ff9a45", "#d9481a", EMBER],
  pearl: ["#ffffff", "#e3e8fa", "#a5b0d8", PEARL],
  steel: ["#f2f8ff", "#a9cbee", "#5f8dc2", STEEL],
  mint: ["#eafff6", "#7ff0d6", "#24a68c", MINT],
};

// ---------- Drawing kit ----------
const SUIT = Object.fromEntries(Object.entries({
  S: "M0 -50C8 -33 47 -14 47 13C47 29 35 38 23 38C15 38 8 34 5 27C7 40 12 46 19 50L-19 50C-12 46 -7 40 -5 27C-8 34 -15 38 -23 38C-35 38 -47 29 -47 13C-47 -14 -8 -33 0 -50Z",
  H: "M0 47C-9 29 -48 8 -48 -18C-48 -36 -36 -46 -23 -46C-12 -46 -4 -39 0 -29C4 -39 12 -46 23 -46C36 -46 48 -36 48 -18C48 8 9 29 0 47Z",
  C: "M0 -50A22.5 22.5 0 1 1 0 -5A22.5 22.5 0 1 1 0 -50ZM-26 -7A22.5 22.5 0 1 1 -26 38A22.5 22.5 0 1 1 -26 -7ZM26 -7A22.5 22.5 0 1 1 26 38A22.5 22.5 0 1 1 26 -7ZM-9 -12L9 -12L16 14L5 27C7 40 12 46 19 50L-19 50C-12 46 -7 40 -5 27L-16 14Z",
  D: "M0 -50C8 -33 24 -13 41 0C24 13 8 33 0 50C-8 33 -24 13 -41 0C-24 -13 -8 -33 0 -50Z",
}).map(([k, d]) => [k, new Path2D(d)]));
const RED = { H: true, D: true };
const CW = 54, CH = 77; // a card, in units
let DISPLAY = '"Plus Jakarta Sans", system-ui, sans-serif';

const sprites = new Map(); // cards, glows and lettering are drawn once, then only copied
function sprite(c, key, w, h, draw) {
  const id = `${key}@${c.zoom.toFixed(2)}`;
  let s = sprites.get(id);
  if (!s) {
    s = document.createElement("canvas");
    s.width = Math.ceil(w * c.zoom);
    s.height = Math.ceil(h * c.zoom);
    const g = s.getContext("2d");
    g.zoom = c.zoom;
    g.scale(c.zoom, c.zoom);
    draw(g);
    if (sprites.size > 160) sprites.clear();
    sprites.set(id, s);
  }
  return s;
}
function box(c, x, y, w, h, r) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h); // Safari 15 and older
}
function fade(c, colour, x0, y0, x1, y1) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  colour.forEach((k, i) => g.addColorStop(i / (colour.length - 1), k));
  return g;
}
function glow(c, x, y, r, rgb, a = 1) {
  if (a <= 0.01 || r <= 0) return;
  const s = sprite(c, `glow${rgb}`, 48, 48, (g) => {
    const q = g.createRadialGradient(24, 24, 0, 24, 24, 24);
    [[0, 1], [0.3, 0.55], [0.62, 0.16], [1, 0]].forEach(([at, k]) => q.addColorStop(at, `rgba(${rgb},${k})`));
    g.fillStyle = q;
    g.fillRect(0, 0, 48, 48);
  });
  const was = c.globalAlpha;
  c.globalAlpha = was * clamp(a);
  c.drawImage(s, x - r, y - r, r * 2, r * 2);
  c.globalAlpha = was;
}
function ring(c, x, y, r, w, rgb, a) {
  if (a <= 0 || r <= 0) return;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.lineWidth = w;
  c.strokeStyle = `rgba(${rgb},${a})`;
  c.stroke();
}
function shock(c, x, y, t, hit, rgb, reach = 150, d = 520) {
  const q = (t - hit) / d;
  if (q <= 0 || q >= 1) return;
  ring(c, x, y, reach * out(q), 1 + 7 * (1 - q), rgb, 0.75 * (1 - q));
  glow(c, x, y, reach * 0.8 * (0.4 + q), rgb, 0.5 * (1 - q) ** 2);
}
/** The table goes dark, except under a lamp. */
function lamp(c, g, x, y, r, a, rgb = "1,12,8") {
  if (a <= 0.01) return;
  const q = c.createRadialGradient(x, y, r * 0.45, x, y, r * 1.6);
  q.addColorStop(0, `rgba(${rgb},0)`);
  q.addColorStop(1, `rgba(${rgb},${a})`);
  c.fillStyle = q;
  box(c, -g.halfW, -g.halfH, g.halfW * 2, g.halfH * 2, g.corner);
  c.fill();
}

function paintCard(c, card) {
  c.save();
  box(c, 0, 0, CW, CH, 7);
  c.clip();
  if (!card) { // the back
    c.fillStyle = fade(c, ["#2c2c32", "#0c0c0e"], 0, 0, CW, CH);
    c.fillRect(0, 0, CW, CH);
    box(c, 3.6, 3.6, CW - 7.2, CH - 7.2, 4.6);
    c.lineWidth = 1.2;
    c.strokeStyle = "rgba(230,193,90,.85)";
    c.stroke();
    c.translate(CW / 2, CH / 2);
    ring(c, 0, 0, 10, 1.6, "230,193,90", 0.85);
    c.scale(0.12, 0.12);
    c.fillStyle = "#e6c15a";
    c.fill(SUIT.D);
    c.restore();
    return;
  }
  const { rank, suit } = card;
  const ink = RED[suit] ? "#b71c24" : "#10182c";
  c.fillStyle = fade(c, ["#fffdf6", "#f9f2e2", "#efe4cb"], 0, 0, CW * 0.6, CH);
  c.fillRect(0, 0, CW, CH);
  box(c, 1.9, 1.9, CW - 3.8, CH - 3.8, 5.4);
  c.lineWidth = 0.8;
  c.strokeStyle = "rgba(184,145,62,.5)";
  c.stroke();
  c.fillStyle = ink;
  c.font = "700 17.5px Roboto, Inter, system-ui, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  const w = Math.min(16, c.measureText(rank).width);
  c.fillText(rank, 4 + w / 2, 17.2, 16);
  const pip = (x, y, size) => { c.save(); c.translate(x, y); c.scale(size / 100, size / 100); c.fillStyle = ink; c.fill(SUIT[suit]); c.restore(); };
  pip(4 + w / 2, 26, 10.5);
  if ("AJQK".includes(rank)) { // on a gold medallion, as on the table
    const q = c.createRadialGradient(31, 52, 0, 35, 57, 17);
    [[0, "#fffaf0"], [0.38, "#f6e3a1"], [0.74, "#d7b25a"], [1, "#a8812a"]].forEach(([at, k]) => q.addColorStop(at, k));
    c.beginPath();
    c.arc(34.5, 57.5, 15.8, 0, TAU);
    c.fillStyle = q;
    c.fill();
    pip(34.5, 57.5, 17);
  } else pip(37, 59, 25);
  c.restore();
  box(c, 0.4, 0.4, CW - 0.8, CH - 0.8, 6.6);
  c.lineWidth = 0.8;
  c.strokeStyle = "#111";
  c.stroke();
}
/** s size, r angle, flip 0 back..1 face, a alpha, up lifts it off the table, lit a glow behind it. */
function card(c, x, y, what, { s = 1, r = 0, flip = 1, a = 1, up = 0, lit, la = 0.8 } = {}) {
  if (a <= 0 || s <= 0) return;
  const face = flip >= 0.5 ? what : null;
  const pic = sprite(c, `card${face ? face.suit + face.rank : ""}`, CW + 12, CH + 14, (g) => {
    g.save();
    g.shadowColor = "rgba(0,0,0,.45)";
    g.shadowBlur = 5 * g.zoom;
    g.shadowOffsetY = 2 * g.zoom;
    box(g, 6, 5, CW, CH, 7);
    g.fillStyle = "#111";
    g.fill();
    g.restore();
    g.translate(6, 5);
    paintCard(g, face);
  });
  c.save();
  c.globalAlpha *= clamp(a);
  c.translate(x, y);
  if (up > 0) {
    c.save();
    c.globalAlpha *= 0.3;
    c.translate(3 * up, 9 * up);
    c.rotate(r);
    c.scale(s, s);
    box(c, -CW / 2, -CH / 2, CW, CH, 8);
    c.fillStyle = "#000";
    c.fill();
    c.restore();
    c.translate(0, -5 * up);
    c.scale(1 + 0.06 * up, 1 + 0.06 * up);
  }
  c.rotate(r);
  if (lit) glow(c, 0, 0, CH * 0.95 * s, lit, la);
  c.scale(s * Math.max(0.03, Math.abs(Math.cos((1 - flip) * Math.PI))), s);
  c.drawImage(pic, -CW / 2 - 6, -CH / 2 - 5, CW + 12, CH + 14);
  c.restore();
}
function suitMark(c, suit, x, y, size, colour, a = 1, r = 0) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  c.translate(x, y);
  c.rotate(r);
  c.scale(size / 100, size / 100);
  c.fillStyle = colour;
  c.fill(SUIT[suit]);
  c.restore();
}

function text(c, words, x, y, { z = 13, w = 800, col = "#fff", a = 1, shade } = {}) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  c.font = `${w} ${z}px ${DISPLAY}`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.direction = RTL.test(words) ? "rtl" : "ltr"; // or the ! of an Arabic title lands on the wrong side
  if (shade) { c.fillStyle = shade; c.fillText(words, x, y + 1.2); }
  c.fillStyle = col;
  c.fillText(words, x, y);
  c.restore();
}
/** Gilded letters laid on the cloth. A line of light uncovers them, so joined scripts work too. */
function title(c, g, words, t, { z = 36, ink = "gold", sub, y = g.titleY, hold = 1500 } = {}) {
  if (t <= 0 || !words) return;
  const WIPE = 480;
  const [light, body, deep, rgb] = INK[ink];
  c.save();
  c.font = `800 ${z}px ${DISPLAY}`;
  const wide = c.measureText(words).width;
  const w = wide + 28, h = z * 2;
  const pic = sprite(c, `title${words}${z}${ink}`, w, h, (k) => {
    k.font = `800 ${z}px ${DISPLAY}`;
    k.textAlign = "center";
    k.textBaseline = "middle";
    k.lineJoin = "round";
    k.direction = RTL.test(words) ? "rtl" : "ltr";
    k.translate(w / 2, h / 2);
    k.save();
    k.shadowColor = "rgba(0,0,0,.8)";
    k.shadowBlur = 8 * k.zoom;
    k.shadowOffsetY = 2.5 * k.zoom;
    k.lineWidth = 3;
    k.strokeStyle = "rgba(24,12,0,.9)";
    k.strokeText(words, 0, 0.6);
    k.restore();
    k.fillStyle = fade(k, [light, body, deep], 0, -z * 0.45, 0, z * 0.45);
    k.fillText(words, 0, 0);
  });
  const fit = Math.min(1, (g.halfW * 2 - 34) / wide);
  const p = both(t / WIPE);
  const gone = 1 - seg(t, hold, 360);
  const pop = 1 + 0.05 * hump(t / (WIPE * 1.3));
  c.globalAlpha *= gone;
  const pool = sprite(c, "pool", 48, 48, (k) => { // a soft shade, so the words read on any cloth
    const q = k.createRadialGradient(24, 24, 0, 24, 24, 24);
    q.addColorStop(0, "rgba(0,14,9,.82)");
    q.addColorStop(0.55, "rgba(0,14,9,.46)");
    q.addColorStop(1, "rgba(0,14,9,0)");
    k.fillStyle = q;
    k.fillRect(0, 0, 48, 48);
  });
  const pw = w * fit * 0.72 + 24, ph = z * 1.7;
  c.save();
  c.globalAlpha *= p;
  c.drawImage(pool, -pw, y + (sub ? 8 : 0) - ph, pw * 2, ph * 2);
  c.restore();
  c.save();
  c.translate(0, y);
  c.scale(fit * pop, fit * pop);
  const from = g.rtl ? w / 2 - w * p : -w / 2;
  c.save();
  c.beginPath();
  c.rect(from, -h / 2, w * p, h);
  c.clip();
  c.drawImage(pic, -w / 2, -h / 2, w, h);
  c.restore();
  if (p < 1) {
    const edge = g.rtl ? from : from + w * p;
    glow(c, edge, 0, z * 0.95, rgb, 0.95 * hump(clamp(p, 0.02, 0.98)) + 0.2);
    c.fillStyle = "rgba(255,255,255,.9)";
    c.fillRect(edge - 0.9, -z * 0.55, 1.8, z * 1.1);
  }
  c.restore();
  if (sub) {
    c.font = `600 14px ${DISPLAY}`;
    const k = Math.min(1, (g.halfW * 2 - 30) / c.measureText(sub).width);
    text(c, sub, 0, y + z * 0.5 + 15, { z: 14 * k, w: 600, col: "#f4efdd", a: seg(t, WIPE * 0.8, 260), shade: "rgba(0,0,0,.7)" });
  }
  c.restore();
}

function star(c, x, y, r, turn, colour) {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = i % 2 ? r * 0.3 : r; c.lineTo(q * Math.sin(a), -q * Math.cos(a)); }
  c.closePath();
  c.fillStyle = colour;
  c.fill();
  c.restore();
}
/** Bits thrown from a point, slowed by the air. */
function burst(c, t, { x = 0, y = 0, n = 24, v = [60, 240], g = 260, air = 2.6, life = [0.7, 1.4], col = ["#ffe08a", "#fff7d6"], ang = [0, TAU], seed = 1, size = [2, 4], kind = "dot", spread = 0, lag = 0 }) {
  if (t <= 0) return;
  const s = t / 1000;
  c.save();
  const base = c.globalAlpha;
  for (let i = 0; i < n; i++) {
    const S = seed * 97 + i * 7;
    const T = s - rnd(S + 6) * lag;
    const long = rng(S + 1, ...life);
    if (T <= 0 || T >= long) continue;
    const A = rng(S + 2, ...ang), V = rng(S + 3, ...v), e = (1 - Math.exp(-air * T)) / air;
    const px = x + rng(S + 5, -spread, spread) + Math.cos(A) * V * e;
    const py = y + Math.sin(A) * V * e + g / air * (T - e);
    const q = T / long, z = rng(S + 4, ...size);
    const colour = col[Math.floor(rnd(S + 8) * col.length) % col.length];
    c.globalAlpha = base * (q < 0.7 ? 1 : 1 - (q - 0.7) / 0.3);
    if (kind === "dot") { c.fillStyle = colour; c.beginPath(); c.arc(px, py, z * (1 - 0.6 * q), 0, TAU); c.fill(); }
    else if (kind === "star") star(c, px, py, z * (1 - 0.5 * q), T * 2 + i, colour);
    else if (kind === "suit") { const u = "SHCD"[i % 4]; suitMark(c, u, px, py, z * 3.4, RED[u] ? "#d8434b" : colour, 1, T * rng(S + 7, -3, 3)); }
    else {
      c.save();
      c.translate(px, py);
      c.fillStyle = colour;
      if (kind === "shard") { c.rotate(T * rng(S + 7, -9, 9) + i); c.beginPath(); c.moveTo(-z, -z * 0.6); c.lineTo(z * 1.1, -z * 0.2); c.lineTo(-z * 0.2, z); c.closePath(); c.fill(); }
      else { // paper
        c.rotate(rng(S, 0, TAU) + T * rng(S + 7, -5, 5));
        c.scale(1, Math.max(0.1, Math.abs(Math.cos(T * rng(S + 9, 7, 13) + i))));
        c.fillRect(-z * 0.6, -z, z * 1.2, z * 2);
      }
      c.restore();
    }
  }
  c.restore();
}
/** A point of light that flies from A to B along a bow, with a tail. */
function comet(c, t, from, d, A, B, rgb = GOLD, bow = 40, r = 9) {
  const q = (t - from) / d;
  if (q <= 0 || q >= 1) return;
  const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1;
  const at = (p) => { const e = both(p), m = Math.sin(Math.PI * e) * bow; return [mix(A[0], B[0], e) - dy / L * m, mix(A[1], B[1], e) + dx / L * m]; };
  for (let i = 8; i >= 0; i--) { const p = q - i * 0.024; if (p > 0) { const [x, y] = at(p); glow(c, x, y, r * (1.6 - 0.12 * i), rgb, 0.75 - 0.08 * i); } }
  const [x, y] = at(q);
  c.fillStyle = "#fffbea";
  c.beginPath();
  c.arc(x, y, r * 0.34, 0, TAU);
  c.fill();
}
function coin(c, x, y, r, words, { a = 1, spin = 1, lost = false } = {}) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  c.translate(x, y);
  c.fillStyle = "rgba(0,0,0,.3)";
  c.beginPath();
  c.arc(0, r * 0.16, r * 1.12, 0, TAU);
  c.fill();
  c.scale(Math.max(0.08, Math.abs(spin)), 1);
  c.fillStyle = "#fff";
  c.beginPath();
  c.arc(0, 0, r * 1.12, 0, TAU);
  c.fill();
  c.fillStyle = fade(c, lost ? ["#7a0c16", "#4a060d", "#1c0204"] : ["#fff0ae", "#ffc93c", "#e08e0b"], 0, -r, 0, r);
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fill();
  c.lineWidth = r * 0.09;
  c.strokeStyle = lost ? "rgba(255,90,90,.75)" : "rgba(138,82,0,.55)";
  c.beginPath();
  c.arc(0, 0, r * 0.8, 0, TAU);
  c.stroke();
  if (words) text(c, words, 0, r * 0.07, { z: r * 1.12, col: lost ? "#fff" : "#4a2900" });
  c.restore();
}
function crown(c, x, y, z, { a = 1, r = 0, lit, iron = false } = {}) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  c.translate(x, y);
  c.rotate(r);
  if (lit) glow(c, 0, 0, z * 1.5, lit, 0.7);
  c.scale(z / 50, z / 50);
  c.beginPath();
  c.moveTo(-24, 16);
  c.lineTo(-29, -13);
  c.quadraticCurveTo(-19, -1, -12, -3);
  c.quadraticCurveTo(-4, -8, 0, -24);
  c.quadraticCurveTo(4, -8, 12, -3);
  c.quadraticCurveTo(19, -1, 29, -13);
  c.lineTo(24, 16);
  c.quadraticCurveTo(0, 22, -24, 16);
  c.closePath();
  c.lineJoin = "round";
  c.lineWidth = 4;
  c.strokeStyle = iron ? "#08060a" : "#4a2c05";
  c.stroke();
  c.fillStyle = fade(c, iron ? ["#c9cbd6", "#6b6874", "#3c3a45"] : ["#fff3bb", "#f4bd37", "#a2660a"], 0, -24, 0, 20);
  c.fill();
  const dot = (colour, list) => { c.fillStyle = colour; for (const [px, py, pr] of list) { c.beginPath(); c.arc(px, py, pr, 0, TAU); c.fill(); } };
  dot(iron ? "#ff2a2a" : "#b3262f", [[0, 9.5, 4.6], [-14, 9.5, 3.2], [14, 9.5, 3.2]]);
  dot(iron ? "#ff2a2a" : "#fff6cf", [[-29, -14, 3.6], [0, -25, 3.6], [29, -14, 3.6]]);
  c.restore();
}
/** The Queen of Spades on the move: her spade, under a crown, with what she costs on it. */
function dreadSpade(c, x, y, size, words, gold) {
  c.save();
  c.translate(x, y);
  c.scale(size / 38, size / 38);
  c.save();
  c.scale(0.38, 0.38);
  c.lineJoin = "round";
  c.lineWidth = 11;
  c.strokeStyle = "#fff";
  c.stroke(SUIT.S);
  c.fillStyle = fade(c, gold ? ["#3b4c86", "#0b1230"] : ["#050306", "#1c0408", "#a80d18"], 0, -50, 0, 50);
  c.fill(SUIT.S);
  c.restore();
  text(c, words, 0, 5, { z: 16 });
  crown(c, 0, -20, 19, { iron: !gold });
  c.restore();
}
function moon(c, x, y, r, a = 1, blood = false) {
  if (r <= 0 || a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  glow(c, x, y, r * 2.4, blood ? "214,72,48" : "215,226,255", 0.75);
  const q = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  (blood ? ["#ffc7a6", "#dd6b47", "#7a2415"] : ["#ffffff", "#eef1fb", "#b9c3e2"]).forEach((k, i) => q.addColorStop(i / 2, k));
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = q;
  c.fill();
  c.fillStyle = blood ? "rgba(90,20,10,.22)" : "rgba(120,135,180,.24)";
  for (const [dx, dy, k] of [[-0.35, 0.1, 0.2], [0.2, -0.35, 0.14], [0.34, 0.28, 0.24], [-0.1, 0.52, 0.13], [-0.3, -0.42, 0.1]]) { c.beginPath(); c.arc(x + dx * r, y + dy * r, k * r, 0, TAU); c.fill(); }
  c.restore();
}
function night(c, g, a, top = "#0a1130", low = "#1a2350") {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  c.fillStyle = fade(c, [top, low], 0, -g.halfH, 0, g.halfH);
  box(c, -g.halfW, -g.halfH, g.halfW * 2, g.halfH * 2, g.corner);
  c.fill();
  c.restore();
}
function stars(c, g, t, n, a) {
  if (a <= 0) return;
  c.save();
  c.fillStyle = "#fff";
  const base = c.globalAlpha;
  for (let i = 0; i < n; i++) {
    c.globalAlpha = base * a * (0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t / 420 + i * 2.1)));
    c.beginPath();
    c.arc(rng(i, -g.halfW + 8, g.halfW - 8), rng(i + 90, -g.halfH + 8, g.halfH - 8), rng(i + 40, 0.5, 1.5), 0, TAU);
    c.fill();
  }
  c.restore();
}
/** A seat goes into the dark. */
function shadeSeat(c, g, seat, a) {
  const s = g.seat[seat];
  if (!s || a <= 0) return;
  c.fillStyle = `rgba(2,14,10,${a})`;
  c.beginPath();
  c.arc(s.x, s.y, s.r + 2, 0, TAU);
  c.fill();
}
/** A player's picture, larger or somewhere else. */
function portrait(c, pic, x, y, r, edge = "#ffe08a") {
  c.save();
  c.translate(x, y);
  c.fillStyle = "rgba(0,0,0,.4)";
  c.beginPath();
  c.arc(0, r * 0.08, r * 1.16, 0, TAU);
  c.fill();
  c.fillStyle = edge;
  c.beginPath();
  c.arc(0, 0, r * 1.1, 0, TAU);
  c.fill();
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fillStyle = "#123a2c";
  c.fill();
  if (pic) { c.clip(); c.drawImage(pic, -r, -r, r * 2, r * 2); }
  c.restore();
}
const DECK = [..."SHDC"].flatMap((suit) => ["A", "K", "Q", "J", "10", "9"].map((rank) => ({ rank, suit })));

// ---------- Scenes ----------
// ms: how long it runs. over: it does not hold up the game.
export const SCENES = {
  /** The bid is made, on your name: rings and a few sparks. strong: on the last trick. */
  flourish: {
    ms: 950, over: true,
    draw(c, t, g, { seat = "SOUTH", strong }) {
      const p = g.pill[seat];
      if (!p) return;
      const { x, y } = p, w = p.w / 2, h = p.h / 2;
      glow(c, x, y, w * 1.3, GOLD, (strong ? 0.6 : 0.4) * hump(t / 700));
      for (const [from, grow] of strong ? [[40, 12], [220, 20]] : [[40, 12]]) {
        const u = seg(t, from, 560);
        if (u <= 0 || u >= 1) continue;
        const k = grow * (1 - (1 - u) ** 2);
        box(c, x - w - k, y - h - k, (w + k) * 2, (h + k) * 2, 12 + k);
        c.lineWidth = 0.6 + 2 * (1 - u);
        c.strokeStyle = `rgba(255,224,130,${0.9 * (1 - u)})`;
        c.stroke();
      }
      const n = strong ? 18 : 11;
      for (let i = 0; i < n; i++) {
        const u = seg(t, 80 + (i % 5) * 22, 780);
        if (u <= 0 || u >= 1) continue;
        const a = Math.PI + (i + 0.5) / n * Math.PI, far = (strong ? 34 : 24) * out(u);
        c.save();
        c.globalAlpha *= u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8;
        star(c, x + Math.cos(a) * (w + far), y + Math.sin(a) * (h + far) - 6 * u, rng(i, 3, 5) * (1 - 0.4 * u), u * 2, "#ffe082");
        c.restore();
      }
    },
  },

  /** You made it on the very last trick. */
  clutch: {
    ms: 2100,
    draw(c, t, g, { words, sub }) {
      const s = g.seat.SOUTH;
      lamp(c, g, 0, g.bottom, 190, 0.45 * seg(t, 0, 240) * (1 - seg(t, 1700, 400)));
      SCENES.flourish.draw(c, t, g, { strong: true });
      shock(c, s.x, s.y, t, 60, GOLD, 170, 640);
      burst(c, t - 60, { x: s.x, y: s.y - 14, n: 26, v: [90, 300], ang: [Math.PI * 1.08, Math.PI * 1.92], g: 380, life: [0.5, 1], size: [1.6, 3.6], kind: "star" });
      title(c, g, words, t - 140, { sub, y: g.middle - 14, hold: 1500 });
    },
  },

  /** The last four tricks were all needed, and all yours. cards: the four that won them. */
  row: {
    ms: 2900,
    draw(c, t, g, { cards, words, sub }) {
      const hits = [220, 520, 820, 1240], gap = Math.min(66, (g.halfW * 2 - 70) / 4), y = g.stageY + 6;
      const end = 1 - seg(t, 2550, 320);
      const shake = hits.reduce((n, h, i) => n + kick(t, h, 1.4 + i * 1.3), 0);
      c.save();
      c.translate(shake * 0.6, shake);
      lamp(c, g, 0, y, 190, 0.55 * seg(t, 0, 240) * end);
      for (let i = 0; i < 3; i++) {
        const p = both(seg(t, hits[i] + 60, hits[i + 1] - hits[i] - 60));
        if (p <= 0) continue;
        const x = (i - 1.5) * gap + 20, l = (gap - 40) * p;
        c.save();
        c.globalAlpha *= end;
        c.strokeStyle = "#ff9a3e";
        c.lineWidth = 4;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + Math.max(1, l), y);
        c.stroke();
        c.restore();
      }
      hits.forEach((h, i) => {
        if (t < h - 170 || !cards[i]) return;
        const d = slam(t, h, 170), x = (i - 1.5) * gap, k = 0.8 + i * 0.07;
        glow(c, x, y, 60 + i * 12, EMBER, 0.75 * d * end * (1 - 0.45 * seg(t, h, 700)));
        card(c, x, mix(y - 70, y, d), cards[i], { s: mix(1.7, k, d), r: rng(i, -0.05, 0.05), up: (1 - d) * 2, a: Math.min(1, d * 4) * end });
        shock(c, x, y, t, h, EMBER, 70 + i * 30, 480);
        burst(c, t - h, { x, y: y + 20, n: 8 + i * 7, v: [50, 170 + i * 50], ang: [Math.PI, TAU], g: -60, air: 2.2, life: [0.6, 1.3], col: ["#ff8a3a", "#ffd08a", "#ffe9c4"], size: [1.2, 2.8], seed: i + 3 });
      });
      title(c, g, words, t - 1360, { ink: "ember", sub, hold: 1200 });
      c.restore();
    },
  },

  /** A big bid: every trick you won opens like a peacock's tail. cards: the ones that won them. */
  big: {
    ms: 3200,
    draw(c, t, g, { cards, words, sub }) {
      const n = cards.length, s = g.seat.SOUTH, step = Math.min(120, 1000 / n);
      const reach = Math.min(140, s.y - g.titleY - 74, g.halfW - 38), close = both(seg(t, 2700, 380));
      const wide = Math.min(1.36, 0.17 * n);
      lamp(c, g, 0, s.y - 60, 210, 0.5 * seg(t, 0, 300) * (1 - close));
      glow(c, s.x, s.y - 60, 170, GOLD, 0.35 * seg(t, 60, 1000) * (1 - close));
      cards.forEach((what, i) => {
        const from = 80 + i * step;
        if (t < from) return;
        const e = back(seg(t, from, 330), 1.6), w = hump(seg(t, 1350 + i * 60, 360));
        const a = mix(-wide, wide, n > 1 ? i / (n - 1) : 0.5) * (1 - close), r = mix(20, reach + w * 12, e) * (1 - close * 0.8);
        card(c, s.x * close + Math.sin(a) * r, s.y - Math.cos(a) * r, what, { r: a, s: 0.78 * (0.5 + 0.5 * e) * (1 - 0.4 * close), lit: w && GOLD, la: w, a: 1 - seg(t, 2950, 200) });
      });
      burst(c, t - 1300, { x: s.x, y: s.y - 40, n: 26, v: [90, 280], ang: [Math.PI * 1.1, Math.PI * 1.9], g: 300, life: [0.7, 1.4], kind: "star", size: [2, 4.4] });
      title(c, g, words, t - 1200, { sub, hold: 1450 });
    },
  },

  /** A doubled bid, made: your points stack up, the seal breaks and the stack doubles. */
  double: {
    ms: 3100,
    draw(c, t, g, { times, words, sub }) {
      const X2 = 960, y = Math.min(g.bottom - 34, g.stageY + 46), s = g.seat.SOUTH, open = back(seg(t, X2, 380), 1.4), pour = seg(t, 1800, 800);
      c.save();
      c.translate(kick(t, X2, 4), 0);
      lamp(c, g, 0, y - 30, 170, 0.5 * seg(t, 0, 240) * (1 - seg(t, 2700, 350)));
      glow(c, 0, y - 20, 120, GOLD, 0.45 * seg(t, 100, 300) * (1 - pour));
      for (let j = 0; j < 2; j++) for (let i = 0; i < 7; i++) {
        const from = 100 + i * 70;
        if (j ? t < X2 : t < from) continue;
        const f = both(seg(t, 1800 + ((6 - i) * 2 + j) * 45, 340));
        if (f >= 1) continue;
        const x = (j ? 1 : -1) * 38 * open, top = y - i * 8.5;
        coin(c, mix(x, s.x, f) + Math.sin(Math.PI * f) * (j ? 46 : -46), mix(j ? top : mix(top - 90, top, slam(t, from + 170, 170)), s.y, f), 19 * mix(1, 0.4, f), "");
      }
      const seal = back(seg(t, 520, 300), 2), broke = seg(t, X2 - 40, 420), sy = y - 96;
      if (seal > 0 && broke < 1) for (const side of [-1, 1]) {
        c.save();
        c.globalAlpha *= 1 - inn(broke);
        c.translate(side * 46 * out(broke), sy + 80 * broke * broke);
        c.rotate(side * broke * 0.9);
        c.beginPath();
        c.rect(side < 0 ? -50 : 0, -50, 50, 100);
        c.clip();
        c.scale(seal, seal);
        c.beginPath();
        for (let i = 0; i < 24; i++) { const a = i * TAU / 24, r = i % 2 ? 26 : 30; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        c.closePath();
        c.fillStyle = "#a3202a";
        c.fill();
        ring(c, 0, 0, 21, 1.6, "255,210,190", 0.75);
        text(c, `×${times}`, 0, 1, { z: 22, col: "#ffe9e2" });
        c.restore();
      }
      shock(c, 0, sy, t, X2, GOLD, 150, 500);
      burst(c, t - X2, { y: sy, n: 22, v: [80, 240], g: 420, life: [0.5, 1], col: ["#c43540", "#ffb9ad", "#7c131c"], kind: "shard", size: [2.5, 5] });
      glow(c, s.x, s.y, 70, GOLD, 0.6 * hump(seg(t, 1950, 1000)));
      title(c, g, words, t - 1250, { sub, hold: 1400, z: 33 });
      c.restore();
    },
  },

  /** Their bid is broken: your card goes through it. bid: their number, seat: who bid it. */
  set: {
    ms: 2300,
    draw(c, t, g, { bid, seat, card: mine, words, sub }) {
      const HIT = 640, from = g.seat[seat] || g.seat.NORTH, s = g.seat.SOUTH, y = g.stageY + 10;
      const come = both(seg(t, 0, 380)), fall = seg(t, HIT + 160, 620), end = 1 - seg(t, 1950, 300);
      c.save();
      c.translate(kick(t, HIT, 4.5), kick(t, HIT, 2));
      lamp(c, g, 0, y, 150, 0.5 * seg(t, 0, 260) * end);
      const plate = () => {
        box(c, -36, -29, 72, 58, 14);
        c.fillStyle = fade(c, ["#a94a60", "#5b2032"], 0, -29, 0, 29);
        c.fill();
        c.lineWidth = 2;
        c.strokeStyle = "rgba(255,220,226,.75)";
        c.stroke();
        text(c, `${bid}`, 0, 2, { z: 34, shade: "rgba(40,0,10,.8)" });
      };
      const px = mix(from.x, 0, come), py = mix(from.y, y, come);
      if (fall <= 0) {
        c.save();
        c.translate(px + kick(t, HIT, 3), py);
        c.scale(mix(0.3, 1, come), mix(0.3, 1, come));
        plate();
        if (t > HIT) {
          c.strokeStyle = "rgba(20,4,8,.92)";
          c.lineWidth = 2.6;
          c.beginPath();
          for (const l of [[5, -29, -6, -9, 7, 8, -4, 29], [-6, -9, -20, -16, -36, -6], [7, 8, 22, 4, 36, 14]]) { c.moveTo(l[0], l[1]); for (let i = 2; i < l.length; i += 2) c.lineTo(l[i], l[i + 1]); }
          c.stroke();
        }
        c.restore();
      } else if (fall < 1) for (const side of [-1, 1]) {
        c.save();
        c.globalAlpha *= 1 - inn(fall);
        c.translate(side * 34 * out(fall), y + 110 * fall * fall);
        c.rotate(side * fall * 1.1);
        c.beginPath();
        [[side * 60, -40], [5, -40], [5, -29], [-6, -9], [7, 8], [-4, 29], [-4, 40], [side * 60, 40]].forEach(([x, q]) => c.lineTo(x, q));
        c.closePath();
        c.clip();
        plate();
        c.restore();
      }
      const f = slam(t, HIT, 240);
      if (t > HIT - 240 && t < HIT + 520) card(c, mix(s.x, 0, f), mix(s.y - 30, y, f), mine, { s: mix(1, 0.62, f), r: -2.4 * f, a: 1 - seg(t, HIT + 60, 380), lit: STEEL });
      shock(c, 0, y, t, HIT, STEEL, 150, 480);
      burst(c, t - HIT, { y, n: 28, v: [70, 300], g: 520, life: [0.5, 1.1], col: ["#a94a60", "#dceaff", "#7c3044"], kind: "shard", size: [2.4, 5.2] });
      title(c, g, words, t - HIT - 60, { ink: "steel", sub, z: 42, hold: 1250 });
      c.restore();
    },
  },

  /** You took no tricks, as promised. cards: the hand you were dealt. */
  nil: {
    ms: 3300,
    draw(c, t, g, { cards, words, sub }) {
      const n = cards.length, s = g.seat.SOUTH, gap = Math.min(25, (g.halfW * 2 - 76) / 12), gather = both(seg(t, 2550, 420)), y = Math.min(g.bottom - 28, g.stageY + 18);
      lamp(c, g, 0, y, 190, 0.6 * seg(t, 0, 300) * (1 - gather));
      cards.forEach((what, i) => {
        const from = 40 + i * 30, o = out(seg(t, from, 300)), f = seg(t, 620 + i * 52, 320), h = hump(f), k = i - (n - 1) / 2;
        if (t < from) return;
        card(c, mix(k * gap * o, s.x, gather), mix(mix(g.halfH + 20, y, o) + k * k * 0.45 - h * 20, s.y, gather), what,
          { flip: both(f), s: 0.84 * (1 - 0.6 * gather), r: k * 0.022 * (1 - gather), lit: h > 0 && PEARL, la: 0.7 * h, a: 1 - seg(t, 2850, 180) });
      });
      const z = both(seg(t, 1350, 640)), r = s.r + 6;
      if (z > 0) {
        c.beginPath();
        c.arc(s.x, s.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * z);
        c.lineWidth = 4;
        c.lineCap = "round";
        c.strokeStyle = `rgba(238,242,255,${1 - seg(t, 2950, 300)})`;
        c.stroke();
        const a = -Math.PI / 2 + TAU * z;
        if (z < 1) glow(c, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 22, PEARL, 1);
        burst(c, t - 1990, { x: s.x, y: s.y, n: 18, v: [50, 130], g: 40, life: [0.7, 1.2], kind: "star", col: ["#fff", "#c9d4ff"], size: [2, 4] });
      }
      title(c, g, words, t - 1250, { ink: "pearl", sub, hold: 1500 });
    },
  },

  /** Every trick. cards: the ones that won them; dark: the seats that got nothing. */
  sweep: {
    ms: 3500,
    draw(c, t, g, { cards, words, sub, dark = ["NORTH", "EAST", "WEST"] }) {
      const n = cards.length, s = g.seat.SOUTH, y = g.roomY;
      // A ring; on a low table, a wide oval with the words inside it.
      const R = clamp((g.bottom - g.top) / 2 - 16, 40, 92), wide = R < 74 ? clamp(g.halfW - 120, R, 150) : R, size = Math.max(0.44, R / 140);
      const gather = both(seg(t, 2800, 420)), off = 1 - seg(t, 2850, 340);
      lamp(c, g, 0, y, 200, 0.6 * seg(t, 0, 600) * off);
      dark.forEach((seat, i) => {
        const d = seg(t, 200 + i * 300, 260) * off;
        shadeSeat(c, g, seat, 0.7 * d);
        if (d > 0 && d < 1 && t < 2000) ring(c, g.seat[seat].x, g.seat[seat].y, g.seat[seat].r + 18 * d, 2, PEARL, 0.6 * (1 - d));
      });
      const spin = t / 5200 + out(seg(t, 60, 1500)) * 1.6;
      cards.forEach((what, i) => {
        const from = 40 + i * (900 / n), o = out(seg(t, from, 560));
        if (t < from) return;
        const a = i / n * TAU + spin - (1 - o) * 2.2, h = hump(seg(t, 1350 + i * 36, 300)), r = mix(230, R, o) * (1 - gather) * (1 + 0.05 * h);
        card(c, mix(Math.cos(a) * r * wide / R, s.x, gather), mix(y + Math.sin(a) * r, s.y, gather), what, { r: a + Math.PI / 2, s: size * (1 + 0.1 * h) * (1 - 0.3 * gather), lit: h > 0 && PEARL, la: 0.8 * h, a: Math.min(1, o * 2) * (1 - seg(t, 3100, 140)) });
      });
      glow(c, 0, y, 120, PEARL, 0.5 * hump(seg(t, 1250, 900)) + 0.18 * seg(t, 1500, 300) * (1 - gather));
      shock(c, 0, y, t, 1350, PEARL, 190, 700);
      title(c, { ...g, halfW: wide * 1.05 }, words, t - 1400, { ink: "pearl", z: R < 74 ? 24 : 32, y: y - (sub ? 8 : 0), sub, hold: 1350 });
      glow(c, s.x, s.y, 80, PEARL, t > 3080 ? 0.7 * (1 - seg(t, 3080, 400)) : 0);
      burst(c, t - 3080, { x: s.x, y: s.y, n: 22, v: [60, 200], life: [0.3, 0.42], kind: "star", col: ["#fff", "#c9d4ff"] });
    },
  },

  /** Hokm, 7–0. from: the Hâkem who loses the crown to you, if it was theirs. */
  kot: {
    ms: 3500,
    draw(c, t, g, { cards, words, sub, from }) {
      const LAND = 1900, s = g.seat.SOUTH, gap = Math.min(38, (g.halfW * 2 - 90) / 6), y = Math.min(g.bottom - 34, g.stageY + 20), end = 1 - seg(t, 3050, 350);
      const hits = cards.map((_, i) => 180 + i * 120);
      c.save();
      c.translate(0, hits.reduce((n, h) => n + kick(t, h, 1.5, 150), 0) + kick(t, LAND, 5));
      lamp(c, g, 0, y, 200, 0.55 * seg(t, 0, 300) * end);
      cards.forEach((what, i) => {
        const d = slam(t, hits[i], 150), x = (i - (cards.length - 1) / 2) * gap;
        if (t < hits[i] - 150) return;
        card(c, x, mix(y - 60, y, d), what, { s: mix(1.2, 0.72, d), r: rng(i, -0.09, 0.09), a: end * Math.min(1, d * 4), up: 1 - d });
        burst(c, t - hits[i], { x, y: y + 18, n: 5, v: [30, 90], ang: [Math.PI, TAU], life: [0.3, 0.6], size: [1, 2], seed: i + 1 });
      });
      const old = g.seat[from], f = seg(t, 1150, LAND - 1150), top = s.y - s.r - 8;
      if (old) { shadeSeat(c, g, from, 0.6 * seg(t, 1150, 300) * end); }
      if (t > 1150) {
        const x = old ? mix(old.x, s.x, f) : s.x;
        const cy = old ? mix(old.y - old.r - 8, top, f) - 90 * Math.sin(Math.PI * f) : mix(top - 170, top, inn(f));
        crown(c, x, f < 1 ? cy : top - hump(seg(t, LAND, 240)) * 9, mix(26, 36, f), { a: end * seg(t, 1150, 120), r: old && f < 1 ? f * TAU * 2 : 0, lit: GOLD });
      }
      shock(c, s.x, s.y, t, LAND, GOLD, 170, 640);
      burst(c, t - LAND, { x: s.x, y: s.y - 18, n: 34, v: [80, 280], ang: [Math.PI * 1.05, Math.PI * 1.95], g: 320, life: [0.6, 1.3], kind: "star", size: [2, 5] });
      title(c, g, words, t - 1500, { z: 42, sub, hold: 1550 });
      c.restore();
    },
  },

  /** One player against the table. cards: what they won with, dropped on one pile in the dark. */
  alone: {
    ms: 3300,
    draw(c, t, g, { cards, words, sub, dark = ["NORTH"] }) {
      const n = cards.length, hits = cards.map((_, i) => 260 + i * 165 - i * i * 4), HIT = (hits[n - 1] ?? 200) + 160;
      const y = g.stageY + 14, on = seg(t, HIT + 60, 420), end = 1 - seg(t, 2950, 320);
      c.save();
      c.translate(0, hits.reduce((s, h, i) => s + kick(t, h, 1 + i * 0.4, 170), 0));
      dark.forEach((seat) => shadeSeat(c, g, seat, 0.72 * seg(t, 0, 200) * end));
      lamp(c, g, 0, y, mix(105, 300, on), 0.92 * seg(t, 0, 240) * (1 - on * 0.75) * end);
      glow(c, 0, y, 150, WARM, (0.25 + 0.45 * hump(seg(t, HIT, 700))) * seg(t, 60, 300) * end);
      cards.forEach((what, i) => {
        const d = slam(t, hits[i], 150);
        if (t < hits[i] - 150) return;
        card(c, rng(i, -3, 3), mix(y - 150, y + 12 - i * 3, d), what, { s: mix(1.5, 1, d), r: rng(i + 4, -0.22, 0.22), up: (1 - d) * 2, a: Math.min(1, d * 5) * end });
        burst(c, t - hits[i], { y: y + 18, n: 5 + i, v: [40, 130 + i * 12], ang: [Math.PI, TAU], life: [0.3, 0.7], size: [1, 2.4], seed: i + 2 });
      });
      shock(c, 0, y, t, HIT, PEARL, 220, 800);
      title(c, g, words, t - HIT - 60, { ink: "pearl", z: 38, sub, hold: 1350 });
      c.restore();
    },
  },

  /** Hearts: every heart and the Queen become the moon, then 26 goes to each of the others. */
  moon: {
    ms: 4600,
    draw(c, t, g, { cards, words, sub, others = ["NORTH", "EAST", "WEST"], cost }) {
      const n = cards.length, s = g.seat.SOUTH, RISE = 1650, y = g.roomY - 14, end = 1 - seg(t, 4250, 350), R = Math.min(58, g.stageR * 0.62);
      c.save();
      c.globalAlpha *= end;
      night(c, g, 0.86 * seg(t, 0, 600));
      stars(c, g, t, 70, seg(t, 200, 700));
      cards.forEach((what, i) => {
        const from = 160 + i * 48, o = both(seg(t, from, 700));
        if (t < from) return;
        const pull = inn(seg(t, 1120, 480)), a = i / n * TAU - Math.PI / 2 + t / 2600 + (1 - o) * 2.4, r = mix(8, R * 1.35, o) * (1 - pull * 0.86);
        card(c, mix(s.x, Math.cos(a) * r, o), mix(s.y - 20, y + Math.sin(a) * r, o), what, { r: (a + Math.PI / 2) * o, s: 0.58 * (1 - 0.55 * pull), lit: what.suit === "S" ? PEARL : "255,90,110", la: 0.5 * o, a: Math.min(1, o * 4) * (1 - seg(t, RISE - 70, 120)) });
      });
      if (t > RISE - 170) moon(c, 0, y, R * back(seg(t, RISE - 170, 520), 1.6));
      glow(c, 0, y, 200, "235,240,255", 0.9 * hump(seg(t, RISE - 200, 700)));
      shock(c, 0, y, t, RISE, "225,232,255", 240, 1000);
      burst(c, t - RISE, { y, n: 44, v: [80, 280], g: 30, air: 2, life: [1, 2], kind: "star", col: ["#fff", "#cfd8ff", "#ff9aa8"], size: [1.6, 4] });
      others.forEach((seat, i) => {
        const to = g.pill[seat];
        for (let j = 0; j < 4; j++) comet(c, t, 2300 + j * 70 + i * 30, 500, [0, y], [to.x, to.y], "215,225,255", (j - 1.5) * 26, 9);
        const v = seg(t, 2850, 1300);
        if (v > 0) { glow(c, to.x, to.y, 46, "255,110,120", 0.6 * hump(v)); text(c, `+${cost}`, to.x, to.y + to.h / 2 + 15 - 6 * v, { z: 19, col: "#ff9a9a", a: hump(v * 0.98 + 0.01) * 1.4, shade: "rgba(0,0,0,.7)" }); }
      });
      title(c, g, words, t - 2000, { ink: "pearl", z: 32, sub, y: Math.min(g.bottom - 40, y + R + 34), hold: 9e9 });
      c.restore();
    },
  },

  /** Someone was one card from the moon, and you had it. count: "25 of 26", card: yours. */
  eclipse: {
    ms: 3700,
    draw(c, t, g, { seat, count, card: mine, words, sub }) {
      const HIT = 1500, s = g.seat.SOUTH, from = g.seat[seat] || g.seat.NORTH, y = g.roomY - 16, R0 = Math.min(56, g.stageR * 0.6), rise = out(seg(t, 80, 760)), end = 1 - seg(t, 3350, 330);
      const cover = both(seg(t, 760, HIT - 760)), R = R0 * rise, x = mix(from.x, 0, rise), my = mix(from.y, y, rise);
      c.save();
      c.globalAlpha *= end;
      box(c, -g.halfW, -g.halfH, g.halfW * 2, g.halfH * 2, g.corner);
      c.clip();
      night(c, g, 0.88 * seg(t, 0, 500), "#1d0a12", "#2a1018");
      stars(c, g, t, 46, seg(t, 100, 700) * 0.7);
      moon(c, x, my, R, 1 - 0.55 * seg(t, HIT, 500), true);
      if (cover < 1) text(c, count, x, my, { z: 16, col: "#5a130c", a: rise * (1 - cover * 2) });
      if (cover > 0) {
        const dx = mix(R * 2.6, 0, cover);
        c.beginPath();
        c.arc(dx, y, R * 1.02, 0, TAU);
        c.fillStyle = "#160a10";
        c.fill();
        if (t > HIT) {
          const f = seg(t, HIT, 1400);
          ring(c, 0, y, R * 1.04, 3.4, "225,238,255", 0.95);
          glow(c, 0, y, R * 2.6, STEEL, 0.7 * (1 - 0.4 * f));
          glow(c, R * 0.75, y - R * 0.72, 46 * (1 - 0.4 * f), "255,255,255", 1);
        }
        const m = both(seg(t, 600, 420));
        card(c, mix(s.x, dx, m), mix(s.y - 20, y, m), mine, { s: 0.72 + 0.14 * hump(seg(t, HIT, 300)), up: 0.7, r: 0.05, lit: STEEL, la: 0.5 * seg(t, HIT, 200) });
      }
      shock(c, 0, y, t, HIT, STEEL, 210, 800);
      title(c, g, words, t - HIT - 160, { ink: "steel", sub, y: Math.min(g.bottom - 40, y + R0 + 36), hold: 9e9 });
      c.restore();
    },
  },

  /** No points this deal. Small and short, because it can happen every few deals. */
  clean: {
    ms: 1500,
    draw(c, t, g, { words }) {
      const s = g.seat.SOUTH, r = s.r + 6, p = both(seg(t, 60, 420)), f = 1 - seg(t, 1150, 330);
      c.lineCap = "round";
      c.lineWidth = 3;
      c.strokeStyle = `rgba(150,245,220,${0.95 * f})`;
      c.beginPath();
      c.arc(s.x, s.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * p);
      c.stroke();
      const a = -Math.PI / 2 + TAU * p;
      if (p < 1) glow(c, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 15, "190,255,235", 0.95);
      glow(c, s.x, s.y, 64, MINT, 0.4 * hump(seg(t, 300, 900)));
      burst(c, t - 440, { x: s.x, y: s.y - 6, n: 9, v: [60, 130], ang: [Math.PI * 1.08, Math.PI * 1.92], g: 40, life: [0.5, 0.9], size: [1.8, 3], kind: "star", col: ["#eafff6", "#9df3dc"], seed: 4 });
      const w = seg(t, 320, 240) * f;
      text(c, words, s.x, s.y - s.r - 24 + 4 * (1 - out(w)), { z: 20, col: "#c9fff0", a: w, shade: "rgba(0,0,0,.75)" });
    },
  },

  /** Bray: a deal with no tricks takes 12 points off. They float away. */
  zero: {
    ms: 2900,
    draw(c, t, g, { words, sub }) {
      const p = g.pill.SOUTH;
      lamp(c, g, 0, 40, 210, 0.4 * seg(t, 0, 400) * (1 - seg(t, 2500, 380)));
      for (let i = 0; i < 12; i++) {
        const T = (t - 80 - i * 95) / 1400;
        if (T <= 0 || T >= 1) continue;
        const x = p.x + rng(i, -26, 26) + Math.sin(T * 5 + i) * 13 + rng(i + 3, -60, 60) * T, y = p.y - 24 - out(T) * rng(i + 7, 110, 210);
        glow(c, x, y, 17, "255,120,130", 0.4 * (1 - T));
        suitMark(c, "H", x, y, 16 * (1 - 0.25 * T), "#f2606c", 1 - inn(T), Math.sin(T * 6 + i) * 0.25);
        if (T > 0.86) ring(c, x, y, 10 * (T - 0.86) / 0.14 + 3, 1.4, "255,200,200", (1 - T) / 0.14);
      }
      glow(c, p.x, p.y, 70, MINT, 0.5 * hump(seg(t, 900, 1100)));
      title(c, g, words, t - 700, { ink: "mint", z: 34, sub, hold: 1750 });
    },
  },

  /** Gin: your cards jump into their melds, one after the other. big: all eleven, in one line. */
  gin: {
    ms: 3500,
    draw(c, t, g, { melds, rest, words, sub, big }) {
      const all = [...melds.flat(), ...rest], n = all.length, y = g.stageY + 16, end = 1 - seg(t, 3150, 320);
      const wide = g.halfW * 2 - 50, loose = Math.min(30, (wide - CW) / Math.max(1, n - 1));
      const k = Math.min(0.95, (wide - (melds.length - 1) * 14) / (melds.reduce((s, m) => s + CW + (m.length - 1) * 22, 0) || 1)), step = 22 * k;
      const widths = melds.map((m) => CW * k + (m.length - 1) * step), span = widths.reduce((a, b) => a + b, 0) + (melds.length - 1) * 14;
      const tones = big ? PEARL : GOLD;
      const line = big ? both(seg(t, 1750, 320)) : 0;
      lamp(c, g, 0, y, 190, 0.5 * seg(t, 0, 300) * end);
      const shuffled = all.map((_, i) => (i * 7 + 3) % n); // where each card starts, out of order
      const later = [];
      let left = -span / 2, at = 0;
      melds.forEach((meld, m) => {
        const HIT = 620 + m * 400, mid = left + widths[m] / 2;
        meld.forEach((what, j) => {
          const i = at++, p = both(seg(t, HIT - 360, 340)), h = hump(seg(t, HIT - 360, 340));
          const x0 = (shuffled[i] - (n - 1) / 2) * loose, x1 = left + CW * k / 2 + j * step, x2 = (i - (n - 1) / 2) * Math.min(28, loose);
          later.push([h > 0.02 ? 100 + j : p < 1 ? shuffled[i] - 50 : i, () => card(c, mix(mix(x0, x1, p), x2, line), y - h * (26 + j * 6), what, { s: k, up: h, lit: tones, la: 0.7 * hump(seg(t, HIT, 420)) + (line >= 1 ? 0.4 * hump(seg(t, 2070, 800)) : 0), a: end * seg(t, 0, 180) })]);
        });
        const under = out(seg(t, HIT, 200)) * (1 - line);
        if (under > 0) { c.save(); c.globalAlpha *= under * end; c.fillStyle = big ? "#dfe7ff" : "#ffd566"; box(c, mid - widths[m] / 2 * under, y + CH * k / 2 + 6, widths[m] * under, 3.4, 2); c.fill(); c.restore(); }
        burst(c, t - HIT, { x: mid, y: y + 36, n: 11, v: [40, 140], ang: [Math.PI, TAU], life: [0.3, 0.7], size: [1.2, 2.8], seed: m + 4, col: big ? ["#fff", "#cfd8ff"] : undefined });
        left += widths[m] + 14;
      });
      rest.forEach((what) => { const i = at++; later.push([-1, () => card(c, (shuffled[i] - (n - 1) / 2) * loose, y, what, { s: k, a: end * seg(t, 0, 180) * (1 - seg(t, 300, 300)) })]); });
      later.sort((a, b) => a[0] - b[0]).forEach(([, draw]) => draw());
      const DONE = big ? 2070 : 620 + (melds.length - 1) * 400;
      shock(c, 0, y, t, DONE, tones, 220, 800);
      burst(c, t - DONE, { y, n: 40, v: [110, 330], g: 260, life: [0.8, 1.6], kind: "star", size: [2, 5], col: big ? ["#fff", "#cfd8ff"] : undefined });
      title(c, g, words, t - DONE - 60, { z: 50, ink: big ? "pearl" : "gold", sub, hold: 3100 - DONE });
    },
  },

  /** Gin: they knocked, and your count was lower. The scale swings to you. */
  undercut: {
    ms: 3300,
    draw(c, t, g, { mine, theirs, me, them, words, sub }) {
      const HIT = 1050, y = g.roomY + 6, end = 1 - seg(t, 2950, 320), arm = Math.min(104, g.halfW - 62), tall = Math.min(66, g.bottom - y - 14);
      const u = (t - HIT) / 1000, a = t < HIT ? -0.2 * out(seg(t, 280, 250)) : 0.24 - 0.44 * Math.exp(-4.2 * u) * Math.cos(9 * u);
      c.save();
      c.globalAlpha *= end;
      lamp(c, g, 0, y - 10, 190, 0.5 * seg(t, 0, 300));
      glow(c, 70, y, 130, EMBER, 0.45 * seg(t, HIT, 200) * (1 - 0.5 * seg(t, HIT + 500, 700)));
      c.fillStyle = "#c9922e";
      c.beginPath();
      c.moveTo(0, y - 6);
      c.lineTo(18, y + tall);
      c.lineTo(-18, y + tall);
      c.closePath();
      c.fill();
      c.save();
      c.translate(0, y);
      c.rotate(a);
      box(c, -arm - 8, -4, arm * 2 + 16, 8, 4);
      c.fillStyle = fade(c, ["#ffe6a0", "#a56e14"], 0, -4, 0, 4);
      c.fill();
      c.restore();
      c.fillStyle = "#ffe6a0";
      c.beginPath();
      c.arc(0, y, 8, 0, TAU);
      c.fill();
      const pan = (side, count, name, hit, colour) => {
        const d = slam(t, hit, 200);
        if (t < hit - 200) return;
        const x = side * arm * Math.cos(a), py = mix(y - 150, y - 42 + side * arm * Math.sin(a), d);
        c.save();
        c.globalAlpha *= Math.min(1, d * 4);
        box(c, x - 34, py - 34, 68, 68, 12);
        c.fillStyle = "#fffaee";
        c.fill();
        c.lineWidth = 2;
        c.strokeStyle = colour;
        c.stroke();
        text(c, `${count}`, x, py - 5, { z: 32, col: colour });
        text(c, name, x, py + 21, { z: 12.5, w: 700, col: "#4b4538" });
        c.restore();
      };
      pan(-1, theirs, them, 280, "#a3222a");
      pan(1, mine, me, HIT, "#1d7a52");
      shock(c, arm, y, t, HIT, EMBER, 160, 560);
      burst(c, t - HIT, { x: arm, y, n: 26, v: [70, 220], ang: [Math.PI, TAU], g: 300, life: [0.5, 1.1], col: ["#ffb347", "#ffe9bd"], size: [1.6, 3.4] });
      for (let i = 0; i < 7; i++) {
        const q = seg(t, 1400 + i * 80, 500);
        if (q > 0 && q < 1) { const x = mix(-arm, arm, both(q)); coin(c, x, y + a * x - 14 - 70 * Math.sin(Math.PI * q), 11, "", { spin: Math.cos(q * 9) }); }
      }
      title(c, g, words, t - HIT - 200, { ink: "ember", z: 42, sub, y: g.titleY - 4, hold: 9e9 });
      c.restore();
    },
  },

  /** Every bid of the match made: each deal is a corner, one line of light joins them. */
  perfect: {
    ms: 4300,
    draw(c, t, g, { bids, words, sub }) {
      const R = Math.min(96, g.stageR - 6), y = g.top + R + 26, end = 1 - seg(t, 3950, 330), HIT = 2250, order = [0, 2, 4, 1, 3, 0];
      const at = (i) => [Math.sin(i * TAU / 5) * R, y - Math.cos(i * TAU / 5) * R];
      const p = clamp((t - 1300) / 900) * 5;
      c.save();
      c.globalAlpha *= end;
      lamp(c, g, 0, y, 185, 0.8 * seg(t, 0, 320));
      if (p > 0) {
        c.beginPath();
        for (let i = 0; i <= Math.floor(p); i++) c.lineTo(...at(order[i]));
        let head = null;
        if (p < 5) { const i = Math.floor(p), [ax, ay] = at(order[i]), [bx, by] = at(order[i + 1]); head = [mix(ax, bx, p - i), mix(ay, by, p - i)]; c.lineTo(...head); }
        else { c.closePath(); c.fillStyle = `rgba(230,236,255,${0.24 + 0.5 * hump(seg(t, 2200, 600))})`; c.fill("nonzero"); }
        c.lineJoin = "round";
        c.lineWidth = 11;
        c.strokeStyle = "rgba(214,224,255,.25)";
        c.stroke();
        c.lineWidth = 3.4;
        c.strokeStyle = "#f3f6ff";
        c.stroke();
        if (head) glow(c, ...head, 34, PEARL, 1);
      }
      glow(c, 0, y, 190, PEARL, 0.7 * hump(seg(t, 2170, 800)) + 0.2 * seg(t, HIT, 200));
      bids.forEach((bid, i) => {
        const hit = 260 + i * 210, d = slam(t, hit, 160), [x, py] = at(i);
        if (t < hit - 160) return;
        c.save();
        c.globalAlpha *= Math.min(1, d * 4);
        c.translate(x, py);
        c.scale(mix(2.2, 1, d), mix(2.2, 1, d));
        c.beginPath();
        c.arc(0, 0, 21, 0, TAU);
        c.fillStyle = fade(c, ["#ffffff", "#a4aed2"], 0, -21, 0, 21);
        c.fill();
        ring(c, 0, 0, 17.5, 1.2, "40,50,95", 0.5);
        text(c, bid, 0, 0.5, { z: 15, col: "#1b2148" });
        c.restore();
        shock(c, x, py, t, hit, PEARL, 56, 380);
      });
      shock(c, 0, y, t, HIT, PEARL, 260, 1000);
      burst(c, t - HIT, { y, n: 60, v: [100, 320], g: 120, air: 1.8, life: [1, 1.8], kind: "star", col: ["#fff", "#cfd8ff", "#ffe9a8"], size: [2, 5] });
      title(c, g, words, t - HIT - 100, { ink: "pearl", z: 36, sub, y: Math.min(g.bottom - 32, y + R + 30), hold: 9e9 });
      c.restore();
    },
  },

  /** You win the match: the deck leaps out of your hand and the crown drops on you. */
  win: {
    ms: 3900,
    draw(c, t, g, { words, sub, face }) {
      const s = g.seat.SOUTH, up = both(seg(t, 60, 440)), end = 1 - seg(t, 3550, 330), r = face === undefined ? 12 : mix(s.r, Math.min(44, g.stageR * 0.5), up);
      const y = mix(s.y, Math.max(g.top + 84, g.roomY - 26), up), x = mix(s.x, 0, up), HIT = 1050;
      c.save();
      c.globalAlpha *= end;
      lamp(c, g, 0, y, 220, 0.6 * seg(t, 0, 300));
      glow(c, x, y, 170, GOLD, 0.55 * seg(t, 300, 300));
      for (let i = 0; i < 44; i++) {
        const T = (t - 420 - i * 20) / 1000;
        if (T <= 0 || T > 2.9) continue;
        const a = -Math.PI / 2 + rng(i, -0.62, 0.62), v = rng(i + 60, 520, 820), e = (1 - Math.exp(-1.25 * T)) / 1.25;
        const cx = Math.cos(a) * v * e * g.halfW / 200, cy = y + 60 + Math.sin(a) * v * e + 416 * (T - e);
        if (cy > g.halfH + 60 || Math.abs(cx) > g.halfW + 40) continue;
        card(c, cx, cy, DECK[(i * 7) % 24], { r: rng(i + 4, -6, 6) * T, flip: 0.5 + 0.5 * Math.cos(T * rng(i + 9, 3, 7)), s: 0.44 });
      }
      burst(c, t - 480, { y: y + 40, n: 60, v: [240, 600], ang: [-2.4, -0.74], g: 330, air: 1.7, life: [1.4, 2.8], kind: "suit", col: ["#ffd563", "#fff2c4"], size: [2.4, 4], lag: 0.5, seed: 5 });
      if (face !== undefined) portrait(c, face, x, y, r);
      const drop = slam(t, HIT, 220);
      if (t > HIT - 220) crown(c, 0, mix(y - r - 130, y - r - 12, drop), 48, { r: (1 - drop) * 0.5, lit: GOLD });
      shock(c, 0, y, t, HIT, GOLD, 200, 700);
      burst(c, t - HIT, { y: y - r, n: 22, v: [80, 240], g: 260, life: [0.6, 1.2], kind: "star", size: [2, 4.6], seed: 9 });
      title(c, g, words, t - HIT - 130, { z: 44, sub, y: Math.min(g.bottom - 36, y + r + 38), hold: 9e9 });
      c.restore();
    },
  },

  /** A pop of paper behind a sign, over the whole table. */
  confetti: {
    ms: 2600, over: true,
    draw(c, t, g) {
      burst(c, t, { y: g.roomY, n: 70, v: [160, 520], ang: [Math.PI * 1.05, Math.PI * 1.95], g: 420, air: 2.2, life: [1.3, 2.5], kind: "paper", size: [2.6, 4.6], col: ["#ffd54f", "#3ca0b0", "#8e7cc3", "#d45d79", "#4ade80", "#fff"], spread: 60 });
    },
  },

  /**
   * What a trick is worth: a coin on each scoring card, which flies to the winner once the cards
   * have gone. wait: until the last card has landed. gone: set to the time the cards left.
   * coins: { x, y, points, kind }.
   */
  coins: {
    ms: 60000, over: true,
    draw(c, t, g, o) {
      const to = g.pill[o.to];
      let left = 0;
      o.coins.forEach((it, i) => {
        const age = (t - o.wait - i * 50) / 260;
        if (age <= 0) { left++; return; }
        const pop = age < 0.5 ? out(age * 2) * 1.25 : mix(1.25, 1, both(age * 2 - 1));
        const q = o.gone === undefined ? 0 : seg(t, o.gone + i * 70, 560);
        if (q >= 1) return;
        left++;
        const p = q < 0.5 ? 2 * q * q : 1 - (-2 * q + 2) ** 2 / 2, dx = to.x - it.x, dy = to.y - it.y;
        const arc = Math.sin(Math.PI * p), bow = clamp(Math.hypot(dx, dy) * 0.16, 16, 48) * (o.to === "WEST" || o.to === "SOUTH" ? -1 : 1);
        const x = it.x + dx * p + bow * arc, y = it.y + 8 * o.size + dy * p;
        const k = pop * (1 + 0.12 * arc) * mix(1, 0.4, seg(p, 0.72, 0.28)) * o.size;
        c.save();
        c.translate(x, y);
        c.scale(k, k);
        if (it.kind === "heart") {
          suitMark(c, "H", 0, 0, 30, "#fff");
          suitMark(c, "H", 0, 0, 25, "#e01e37");
          if (it.points > 1) text(c, `${it.points}`, 0, -1, { z: 13 });
        } else if (it.kind === "queen") dreadSpade(c, 0, 0, 38, `${it.points}`, o.gold);
        else {
          coin(c, 0, 0, 13, `${it.points}`, { lost: it.kind === "lost" });
          if (it.kind !== "coin") crown(c, 0, -16, 15, { iron: it.kind === "lost" });
        }
        c.restore();
      });
      if (!left && !o.done) o.done = t;
      return !o.done;
    },
  },
};

// ---------- The canvas ----------
export function createStage(table, seats) {
  const wrap = table.parentElement;
  const hand = wrap.querySelector(".hand");
  const canvas = document.createElement("canvas");
  canvas.className = "moment-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const c = canvas.getContext("2d");
  if (!c) return null;
  DISPLAY = getComputedStyle(document.documentElement).getPropertyValue("--display").trim() || DISPLAY;
  const acts = new Set();
  let unit = 1, middle = { x: 0, y: 0 }, geometry = null, sizeKey = "";
  let sharp = Math.min(2, window.devicePixelRatio || 1);
  let frame = 0, last = 0, slow = 0, seen = 0;

  /** Where everything is, in units from the middle of the table. */
  function measure() {
    const T = table.getBoundingClientRect(), W = wrap.getBoundingClientRect();
    unit = clamp(Math.min(T.width / 360, T.height / 400), 0.55, 1.6);
    const cx = T.left + T.width / 2, cy = T.top + T.height / 2;
    const spot = (el) => { const r = el.getBoundingClientRect(); return { x: (r.left + r.width / 2 - cx) / unit, y: (r.top + r.height / 2 - cy) / unit, w: r.width / unit, h: r.height / unit, r: Math.min(r.width, r.height) / 2 / unit }; };
    const g = { halfW: T.width / 2 / unit, halfH: T.height / 2 / unit, corner: 26 / unit, rtl: document.documentElement.dir === "rtl", seat: {}, pill: {} };
    for (const [name, s] of Object.entries(seats)) {
      if (!s?.face || !s.face.getBoundingClientRect().width) continue;
      g.seat[name] = spot(s.face);
      g.pill[name] = spot(s.line && s.line.getBoundingClientRect().width ? s.line : s.face);
    }
    g.seat.SOUTH ??= { x: 0, y: g.halfH - 8, w: 52, h: 52, r: 26 }; // Gin Rummy: you have no picture
    g.pill.SOUTH ??= g.seat.SOUTH;
    const edge = (el, side) => (el ? (el.getBoundingClientRect()[side] - cy) / unit : 0);
    g.top = seats.NORTH ? edge(seats.NORTH.root, "bottom") : -g.halfH + 10; // the free space between the top and bottom seats
    g.bottom = seats.SOUTH ? Math.min(edge(seats.SOUTH.root, "top"), g.halfH) : g.halfH - 10;
    g.titleY = g.top + 30;
    g.roomY = (g.top + g.bottom) / 2;
    g.middle = g.roomY;
    const under = g.titleY + 40; // below a title and its second line
    g.stageR = clamp((g.bottom - under) / 2, 46, 110);
    g.stageY = Math.max(under + g.stageR * 0.8, (under + g.bottom) / 2);
    geometry = g;

    // Over the table and your hand, with a little room for things that fly past the rail.
    const pad = 56, right = document.documentElement.clientWidth;
    const x0 = Math.max(0, T.left - pad), x1 = Math.min(right, T.right + pad), y0 = T.top - 40, y1 = Math.max(T.bottom + 30, hand?.getBoundingClientRect().bottom || 0);
    const w = Math.round(x1 - x0), h = Math.round(y1 - y0);
    middle = { x: cx - x0, y: cy - y0 };
    canvas.style.left = `${x0 - W.left - wrap.clientLeft}px`;
    canvas.style.top = `${y0 - W.top - wrap.clientTop}px`;
    const key = `${w}x${h}@${sharp}`;
    if (key !== sizeKey) {
      sizeKey = key;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * sharp);
      canvas.height = Math.round(h * sharp);
    }
    c.zoom = unit * sharp;
    return g;
  }

  function paint(now) {
    frame = 0;
    // A phone that cannot keep up gets a softer picture instead of a jerky one.
    if (last && now > last) { seen++; if (now - last > 34) slow++; }
    last = now;
    if (seen === 24) { if (slow > 9 && sharp > 1) { sharp = Math.max(1, sharp - 0.75); measure(); } seen = slow = 0; }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    for (const a of [...acts]) {
      a.from ??= now;
      const t = now - a.from;
      c.setTransform(c.zoom, 0, 0, c.zoom, middle.x * sharp, middle.y * sharp);
      c.globalAlpha = a.cut === undefined ? 1 : clamp(1 - (now - a.cut) / 160);
      a.t = t * a.speed;
      const more = a.scene.draw(c, a.t, geometry, a.o);
      if (more === false || a.t >= a.scene.ms || (a.cut !== undefined && now - a.cut >= 160)) a.end();
    }
    if (acts.size) frame = requestAnimationFrame(paint);
    else { canvas.remove(); last = seen = slow = 0; }
  }

  /** Plays a scene. The promise ends with it, also when it is cut short or the page is hidden. */
  function play(name, o, speed = 1) {
    const scene = SCENES[name];
    let end;
    const done = new Promise((r) => { end = r; });
    const act = { scene, o, speed, over: scene.over, end: () => { if (acts.delete(act)) { clearTimeout(act.timer); end(); } } };
    act.timer = setTimeout(act.end, scene.ms / speed + 600);
    if (!acts.size) { wrap.append(canvas); measure(); }
    acts.add(act);
    if (!frame) frame = requestAnimationFrame(paint);
    return { done, act };
  }
  /** Fades out what is holding up the game. */
  const cut = () => { for (const a of acts) if (!a.over && a.cut === undefined) { a.cut = performance.now(); setTimeout(a.end, 220); } };
  const clear = () => { for (const a of [...acts]) a.end(); };
  const holding = () => [...acts].some((a) => !a.over);
  if ("ResizeObserver" in window) new ResizeObserver(() => { if (acts.size) measure(); }).observe(table);

  /** The middle of something on the page, in units. */
  const place = (el) => { if (!acts.size) measure(); const T = table.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: (r.left + r.width / 2 - T.left - T.width / 2) / unit, y: (r.top + r.height / 2 - T.top - T.height / 2) / unit, w: r.width / unit }; };

  return { play, cut, clear, holding, place };
}
