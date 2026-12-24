// Draws one card for the small tables: the homepage hand and the rules pages (styles in mini.css).
export const GLYPH = { S: "♠", H: "♥", C: "♣", D: "♦" };
const SUIT = { S: "spades", H: "hearts", C: "clubs", D: "diamonds" };

export function cardEl({ rank, suit }) {
  const d = document.createElement("span");
  d.className = `pcard ${suit === "H" || suit === "D" ? "red" : "black"}`;
  d.setAttribute("role", "img");
  d.setAttribute("aria-label", `${rank} of ${SUIT[suit]}`);
  d.innerHTML = `<span class="pc-corner">${rank}<i>${GLYPH[suit]}</i></span><span class="pc-pip">${GLYPH[suit]}</span>`;
  return d;
}
