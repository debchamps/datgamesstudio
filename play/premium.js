// Table picker for the browser card games: the game's own felt plus five velvet
// felts. The choice is kept in localStorage and applied as body[data-felt]
// (styles in /play/premium.css).
(() => {
  const KEY = "dat_felt";
  const FELTS = [
    { id: "classic", name: "Classic" },
    { id: "emerald", name: "Emerald Velvet", a: "#1f8f62", b: "#0e5a3d", c: "#05301f" },
    { id: "sapphire", name: "Sapphire Velvet", a: "#2a5fae", b: "#14346c", c: "#081a3e" },
    { id: "oxblood", name: "Oxblood Velvet", a: "#922a3a", b: "#611520", c: "#2a060c" },
    { id: "onyx", name: "Onyx & Gold", a: "#46464e", b: "#232327", c: "#0b0b0d" },
    { id: "teal", name: "Casino Teal", a: "#17948a", b: "#0e645e", c: "#03302d" },
  ];
  const read = () => { try { return localStorage.getItem(KEY); } catch (_) { return null; } };
  const write = (v) => { try { localStorage.setItem(KEY, v); } catch (_) { /* private mode */ } };
  const apply = (id) => {
    if (!id || id === "classic") delete document.body.dataset.felt;
    else document.body.dataset.felt = id;
  };

  function init() {
    const page = document.querySelector(".play-page");
    const actions = document.querySelector(".game-bar-actions");
    if (!page || !actions || !document.querySelector(".table")) return;

    // The game's own felt, read with no saved choice applied.
    apply("classic");
    const css = getComputedStyle(page);
    const own = ["--felt-hi", "--felt-mid", "--felt-lo"].map((v) => css.getPropertyValue(v).trim());
    Object.assign(FELTS[0], { a: own[0] || "#239b4f", b: own[1] || "#1a7e3f", c: own[2] || "#0f4a24" });

    let current = FELTS.some((f) => f.id === read()) ? read() : "classic";
    apply(current);

    const wrap = document.createElement("div");
    wrap.className = "felt-picker";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bar-btn";
    btn.setAttribute("aria-haspopup", "true");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", "Change table");
    btn.innerHTML = '🎨<span class="wide-only"> Table</span>';
    const menu = document.createElement("div");
    menu.className = "felt-menu";
    menu.hidden = true;
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-label", "Table felt");
    menu.innerHTML = "<p>Choose your table</p>";
    const swatches = FELTS.map((f) => {
      const s = document.createElement("button");
      s.type = "button";
      s.className = "felt-swatch";
      s.dataset.felt = f.id;
      s.setAttribute("aria-pressed", String(f.id === current));
      s.innerHTML = `<i style="--a:${f.a};--b:${f.b};--c:${f.c}"></i>${f.name}`;
      s.addEventListener("click", () => {
        current = f.id;
        apply(current);
        write(current);
        swatches.forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.felt === current)));
        if (window.datTrack) window.datTrack("game_control", { action: `felt_${current}`, placement: "game_bar" });
        close();
      });
      menu.appendChild(s);
      return s;
    });
    const open = () => { menu.hidden = false; btn.setAttribute("aria-expanded", "true"); swatches.find((s) => s.dataset.felt === current)?.focus(); };
    const close = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
    btn.addEventListener("click", () => (menu.hidden ? open() : close()));
    document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { close(); btn.focus(); } });

    wrap.append(btn, menu);
    const anchor = actions.querySelector("[data-new]");
    actions.insertBefore(wrap, anchor || null);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
