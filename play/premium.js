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

// Shared phone fixes for every card game page under /play/ (loaded by each page):
// 1. A "Get the app" button in the game bar beside the Daily puzzle. The link is copied from the
//    page's own store buttons, so it always points at the right app; iPhones get the App Store one.
// 2. On phones the table is sized from the real space left under the game bar, so the whole hand
//    stays on screen. The CSS budget alone guessed the bar's height, and bars that wrap to two or
//    three rows (29, Tarneeb, Estimation) pushed the hand below the fold.
(() => {
  function storeButtons(actions) {
    const make = (selector, cls, label, tweak) => {
      const src = document.querySelector(selector);
      if (!src) return null;
      const url = new URL(src.href);
      tweak(url);
      const a = document.createElement("a");
      a.className = `bar-btn bar-store ${cls}`;
      a.href = url.href;
      a.rel = "noopener";
      a.dataset.anyPlatform = "";  // platform hiding is done by the bar-store-* classes
      a.dataset.placement = "game_bar";
      a.setAttribute("aria-label", src.getAttribute("aria-label") || label);
      const icon = src.querySelector("svg");
      if (icon) a.appendChild(icon.cloneNode(true));
      const t = document.createElement("span");
      t.textContent = "Get app";
      a.appendChild(t);
      return a;
    };
    const play = make('a.store-btn[href^="https://play.google.com/store/apps/details"]', "bar-store-play", "Get it on Google Play",
      (u) => u.searchParams.set("utm_content", "game_bar"));
    const ios = make('a.store-btn[href^="https://apps.apple.com/app/"]', "bar-store-ios", "Download on the App Store",
      (u) => u.searchParams.set("ct", "web_game_bar"));
    const daily = actions.querySelector(".bar-daily");
    const after = daily ? daily.nextSibling : actions.firstChild;
    [play, ios].filter(Boolean).forEach((a) => actions.insertBefore(a, after));
  }

  function fitTable() {
    const table = document.querySelector(".play-page .table");
    const hand = document.querySelector(".play-page .hand");
    if (!table || !hand) return;
    const phone = window.matchMedia("(max-width: 760px)");
    let raf = 0;
    const fit = () => {
      raf = 0;
      if (!phone.matches) { table.style.removeProperty("height"); return; }
      // clientHeight is the viewport with the browser's address bar shown, so it does not jump while scrolling.
      const vh = document.documentElement.clientHeight;
      const top = table.getBoundingClientRect().top + window.scrollY;
      const handH = hand.getBoundingClientRect().height + parseFloat(getComputedStyle(hand).marginTop || "0");
      const free = Math.floor(vh - top - handH - 6);
      table.style.height = `${Math.max(280, Math.min(480, free))}px`;
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(fit); };
    fit();
    window.addEventListener("resize", schedule);
    phone.addEventListener?.("change", schedule);
    const bar = document.querySelector(".play-page .game-bar");
    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(schedule);
      [bar, hand, document.querySelector(".promo-strip")].filter(Boolean).forEach((el) => ro.observe(el));
    }
  }

  function init() {
    const actions = document.querySelector(".play-page .game-bar-actions");
    if (actions && document.querySelector(".play-page .table")) storeButtons(actions);
    fitTable();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
