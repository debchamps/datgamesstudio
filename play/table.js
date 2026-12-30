// The table around every browser card game under /play/ (loaded by each page after stores.js
// and player.js; styles in /play/table.css). The games keep their own rules and drawing. This adds:
//   1. the bar: a way home on phones, "Get app", and one menu for everything else
//   2. a hand that fits: two rows on phones, so every card can be read and tapped
//   3. a table that fills the space left, so the hand is never below the fold
//   4. the result card: faces, your record, and the app offer (assets/stores.js)
// Its own words go through DATText (assets/stores.js), like the games'.
// Games ask DATTable.wait(ms) how long to pause, so "Fast play" works everywhere.
(() => {
  const page = document.querySelector(".play-page");
  const table = document.querySelector(".play-page .table");
  const bar = document.querySelector(".play-page .game-bar");
  const actions = document.querySelector(".play-page .game-bar-actions");
  const FAST_KEY = "dat:fast";
  const FELT_KEY = "dat_felt";
  const read = (key) => { try { return localStorage.getItem(key); } catch (_) { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch (_) { /* private mode */ } };

  let fast = read(FAST_KEY) === "1";
  window.DATTable = { wait: (ms) => (fast ? Math.round(ms * 0.45) : ms) };
  if (!page || !table || !bar || !actions) return;

  const t = window.DATText;
  const slug = window.DAT_GAME || location.pathname.split("/")[2] || "";
  const name = window.DAT_LANG?.game || document.title.replace(/^Play /, "").replace(/ Online.*$/, "");
  const phone = window.matchMedia("(max-width: 760px)");
  const lying = window.matchMedia("(orientation: landscape) and (max-height: 500px)"); // a phone on its side
  const track = (action) => window.datTrack?.("game_control", { action, placement: "table_menu" });
  function make(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) node.setAttribute(k, v);
    node.append(...children.filter(Boolean));
    return node;
  }

  // ---------- 1. Bar and menu ----------
  bar.prepend(make("a", { class: "bar-home", href: "/", "aria-label": t("DAT Games home") }, "D"));

  // Copied from the page's own store buttons, so it always points at the right app.
  function appButton(selector, cls, tweak) {
    const src = document.querySelector(selector);
    if (!src) return null;
    const url = new URL(src.href);
    tweak(url.searchParams);
    const a = make("a", { class: `bar-btn bar-store ${cls}`, href: url.href, rel: "noopener", "data-any-platform": "", "data-placement": "game_bar", "aria-label": src.getAttribute("aria-label") });
    const icon = src.querySelector("svg");
    if (icon) a.append(icon.cloneNode(true));
    a.append(make("span", {}, t("Get app")));
    return a;
  }
  const play = appButton('a.store-btn[href^="https://play.google.com/store/apps/details"]', "bar-store-play", (q) => q.set("utm_content", "game_bar"));
  const ios = appButton('a.store-btn[href^="https://apps.apple.com/app/"]', "bar-store-ios", (q) => q.set("ct", "web_game_bar"));
  const daily = actions.querySelector(".bar-daily");
  actions.prepend(...[daily, play, ios].filter(Boolean));

  const menu = make("div", { class: "table-menu", id: "table-menu", hidden: "" });
  const menuBtn = make("button", { type: "button", class: "bar-btn bar-menu", "aria-expanded": "false", "aria-controls": "table-menu", "aria-label": t("Menu") }, "☰");
  function toggleMenu(open, refocus) {
    menu.hidden = !open;
    menuBtn.setAttribute("aria-expanded", String(open));
    if (open) menu.querySelector("button, a")?.focus({ preventScroll: true });
    else if (refocus) menuBtn.focus();
  }
  function item(icon, text, onClick) {
    const b = make("button", { type: "button", class: "tm-item" }, make("i", { "aria-hidden": "true" }, icon), text);
    b.addEventListener("click", () => { toggleMenu(false); onClick(); });
    return b;
  }
  const link = (icon, text, href, cls = "") => make("a", { class: `tm-item ${cls}`, href, "data-placement": "table_menu" }, make("i", { "aria-hidden": "true" }, icon), text);

  // The game's own controls move here; each game has already found them by their data attribute.
  const newBtn = actions.querySelector("[data-new]");
  if (newBtn) {
    const label = newBtn.textContent.trim();
    newBtn.className = "tm-item";
    newBtn.replaceChildren(make("i", { "aria-hidden": "true" }, "↻"), label);
    newBtn.addEventListener("click", () => toggleMenu(false));
    menu.append(newBtn);
  }
  const rules = document.querySelector(".play-info article ul");
  if (rules) menu.append(item("?", t("How to play"), openRules));
  const fastBtn = make("button", { type: "button", class: "tm-item", role: "switch", "aria-checked": String(fast) }, make("i", { "aria-hidden": "true" }, "»"), t("Fast play"), make("span", { class: "tm-switch", "aria-hidden": "true" }));
  fastBtn.addEventListener("click", () => {
    fast = !fast;
    write(FAST_KEY, fast ? "1" : "0");
    fastBtn.setAttribute("aria-checked", String(fast));
    track(fast ? "fast_on" : "fast_off");
  });
  menu.append(fastBtn);
  // On phones the bar has no room for these; the originals stay in the bar on wider screens.
  for (const [selector, icon, text] of [["[data-sheet]", "≡", "Score sheet"], ["[data-mode]", "⚙", "Game length"]]) {
    const original = bar.querySelector(selector); // gone when today's deal is being played
    if (!original) continue;
    const b = item(icon, t(slug === "gin-rummy" ? "Game mode" : text), () => original.click());
    b.classList.add("tm-phone");
    menu.append(b);
  }

  // The same game in other languages, from the links at the end of the page's rules.
  for (const a of document.querySelectorAll(".lang-alt a")) {
    const other = link("Aa", a.textContent, a.getAttribute("href"));
    other.lang = other.hreflang = a.lang;
    menu.append(other);
  }

  const FELTS = [
    ["classic", "Classic"],
    ["emerald", "Emerald", "#1f8f62", "#05301f"],
    ["sapphire", "Sapphire", "#2a5fae", "#081a3e"],
    ["oxblood", "Oxblood", "#922a3a", "#2a060c"],
    ["onyx", "Onyx", "#46464e", "#0b0b0d"],
    ["teal", "Teal", "#17948a", "#03302d"],
  ];
  const applyFelt = (id) => { if (id === "classic") delete document.body.dataset.felt; else document.body.dataset.felt = id; };
  applyFelt("classic"); // read the game's own colours before a saved choice covers them
  const css = getComputedStyle(page);
  FELTS[0].push(css.getPropertyValue("--felt-hi").trim() || "#239b4f", css.getPropertyValue("--felt-lo").trim() || "#0f4a24");
  let felt = FELTS.some(([id]) => id === read(FELT_KEY)) ? read(FELT_KEY) : "classic";
  applyFelt(felt);
  const felts = make("div", { class: "tm-felts", role: "group", "aria-label": t("Table colour") });
  for (const [id, label, hi, lo] of FELTS) {
    const s = make("button", { type: "button", class: "felt-swatch", "data-felt-id": id, "aria-pressed": String(id === felt), "aria-label": t(`${label} table`), title: t(`${label} table`) });
    s.style.background = `radial-gradient(circle at 40% 35%, ${hi}, ${lo})`;
    s.addEventListener("click", () => {
      felt = id;
      applyFelt(id);
      write(FELT_KEY, id);
      felts.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.feltId === id)));
      track(`felt_${id}`);
    });
    felts.append(s);
  }
  menu.append(make("p", {}, t("Table colour")), felts);
  if (window.DATPlayer?.DEALS[slug] && !("deal" in document.body.dataset)) menu.append(link("♦", t("Today's deal"), "?deal=today"));
  if (daily) menu.append(link("★", t("Today's puzzle"), daily.getAttribute("href"), "tm-phone"));
  menu.append(link("♠", t("All games"), "/play/", "tm-phone"), link("☺", t("My games"), "/you/", "tm-phone"));

  const holder = make("div", { class: "menu-holder" }, menuBtn, menu);
  actions.append(holder);
  menuBtn.addEventListener("click", () => toggleMenu(menu.hidden));
  document.addEventListener("click", (e) => { if (!menu.hidden && !holder.contains(e.target)) toggleMenu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) toggleMenu(false, true); });

  function openRules() {
    track("rules");
    let box = document.querySelector(".rules-box");
    if (!box) {
      // The page's own rules, so there is one text to keep right.
      const article = rules.closest("article");
      const more = article.querySelector('a[href^="/how-to-play/"]');
      const close = make("button", { type: "button", class: "dlg-btn" }, t("Back to the table"));
      box = make("dialog", { class: "rules-box dialog", "aria-labelledby": "rules-title" }, make("h2", { id: "rules-title", tabindex: "-1", autofocus: "" }, t("{name} in a minute", { name })), rules.cloneNode(true));
      if (more) box.append(make("p", {}, make("a", { href: more.getAttribute("href"), target: "_blank", rel: "noopener", "data-placement": "rules_box" }, t("Full rules and tips"))));
      box.append(close);
      close.addEventListener("click", () => box.close());
      box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
      page.append(box); // inside the page, for its colours
    }
    box.showModal();
  }

  // ---------- 2. The hand ----------
  const hand = document.querySelector(".play-page .hand");
  const ownHand = !hand || hand.classList.contains("gr-hand"); // Gin Rummy lays out its own melds
  const EIGHT_CARDS = ["twenty-nine", "baloot", "belote"];
  let shape = "";
  function layHand() {
    if (ownHand) return;
    const cards = [...hand.children];
    if (!phone.matches || lying.matches) {
      if (shape) { hand.classList.remove("laid", "tall"); hand.removeAttribute("style"); cards.forEach((c) => c.classList.remove("row-2")); shape = ""; }
      return;
    }
    const tall = !EIGHT_CARDS.includes(slug); // 13-card games keep room for two rows all deal, so the table never jumps
    const two = cards.length > 8;
    const perRow = two ? Math.ceil(cards.length / 2) : cards.length;
    const width = hand.clientWidth - 14; // its padding, and a little for rounding
    const card = Math.min(64, Math.floor(width / 5.9));
    const step = perRow > 1 ? Math.min(card + 5, (width - card) / (perRow - 1)) : card;
    cards.forEach((c, i) => c.classList.toggle("row-2", two && i >= perRow));
    const next = `${tall}|${card}|${step.toFixed(1)}`;
    if (next === shape) return;
    shape = next;
    hand.classList.add("laid");
    hand.classList.toggle("tall", tall);
    hand.style.setProperty("--cw", `${card}px`);
    hand.style.setProperty("--step", `${step.toFixed(1)}px`);
  }

  // ---------- 3. Fill the space ----------
  function fit() {
    // Before the bar takes a second line: "Get app" loses its words, then the round number
    // goes, then the target score.
    const steps = ["is-tight", "is-tiny", "is-mini"];
    bar.classList.remove(...steps);
    const home = bar.querySelector(".bar-home");
    if (phone.matches) for (const step of steps) if (actions.offsetTop > home.offsetTop + 8) bar.classList.add(step);
    if (ownHand) return;
    // clientHeight is the viewport with the browser's address bar shown, so it does not jump while scrolling.
    const view = document.documentElement.clientHeight;
    const top = table.getBoundingClientRect().top + window.scrollY;
    const below = hand.offsetHeight + parseFloat(getComputedStyle(hand).marginTop || "0");
    const legend = phone.matches || lying.matches ? 0 : document.querySelector(".play-page .legend")?.offsetHeight || 0;
    const [low, high] = lying.matches ? [180, 400] : phone.matches ? [270, 620] : [220, 660];
    const height = Math.max(low, Math.min(high, Math.floor(view - top - below - legend - 8)));
    const narrow = phone.matches && !lying.matches;
    table.style.height = `${height}px`;
    // A low table puts the names beside the faces (play.css); trick.js then sizes the cards to the room left.
    table.classList.toggle("is-row", !narrow && height < 470);
    table.classList.toggle("is-row-north", narrow && height < 400);
    table.classList.toggle("is-low", !narrow && height < 300);
  }
  let frame = 0;
  const refit = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; layHand(); fit(); }); };
  layHand();
  fit();
  window.addEventListener("resize", refit);
  if (!ownHand) new MutationObserver(layHand).observe(hand, { childList: true });
  if ("ResizeObserver" in window) {
    const ro = new ResizeObserver(refit);
    [bar, hand].filter(Boolean).forEach((el) => ro.observe(el));
  }
  document.fonts?.ready.then(refit);

  // ---------- 4. Result card ----------
  const overlay = document.querySelector("[data-overlay]");
  let last = "";
  const inner = window.datTrack;
  window.datTrack = (event, params) => {
    inner?.(event, params);
    if (event === "match_finish") last = params?.result || "";
  };
  const firstWord = (text) => (text || "").trim().split(/[^\p{L}]/u)[0]; // "Arthur (partner)", "Nadia 👑"
  const faces = new Map([...document.querySelectorAll(".seat")].map((seat) => {
    const who = firstWord(seat.querySelector("[data-name]")?.textContent);
    return [who, seat.querySelector("img, svg.av")];
  }));

  function dressResult() {
    const card = overlay.querySelector(".dialog");
    const next = card?.querySelector(".dlg-btn[data-next], .dlg-btn[data-again]");
    if (!next || card.classList.contains("result")) return;
    const matchOver = next.hasAttribute("data-again");
    const news = window.DATToday?.news();
    card.classList.add("result");
    const head = card.querySelector("h2");
    if (head?.classList.contains("good")) card.classList.add("is-good");
    if (head?.classList.contains("bad")) card.classList.add("is-bad");
    for (const cell of card.querySelectorAll(".score-table tbody th, .final-list li > strong, .final-list li > b")) {
      const first = cell.firstChild;
      const face = first?.nodeType === 3 && faces.get(firstWord(first.textContent));
      if (!face) continue;
      const copy = face.cloneNode(true);
      copy.removeAttribute("style");
      copy.classList.add("who-face");
      cell.prepend(copy);
    }
    const foot = make("div", { class: "res-foot" });
    next.replaceWith(foot);
    foot.append(next);
    if (news) foot.before(news);
    if (matchOver) {
      const g = window.DATPlayer?.profile().games[slug];
      if (g?.matches > 1) foot.before(make("p", { class: "res-record" }, t("Your {name} record: {wins} won, {matches} played", { name, wins: g.wins, matches: g.matches })));
      const deal = window.DATPlayer?.DEALS[slug] && !window.DATPlayer.deal(slug); // a short game to stay for
      foot.append(make("a", { class: "res-other", href: deal ? "?deal=today" : "/play/", "data-placement": "result_card" }, t(deal ? "Today's deal" : "Other games")));
    }
    const offer = window.DATOffer?.card(matchOver ? (last === "won" ? "match_win" : "match_end") : "round");
    if (offer) card.append(offer);
    const tip = matchOver && last === "won" && window.DATSupport?.winLine();
    if (tip) card.append(tip);
    next.focus({ preventScroll: true });
  }
  if (overlay) { new MutationObserver(dressResult).observe(overlay, { childList: true }); dressResult(); }

  // Side panel: the visitor's record at this game.
  const record = document.querySelector("[data-panel-record]");
  const g = window.DATPlayer?.profile().games[slug];
  if (record && g?.matches) { record.textContent = t("Your record: {wins} won, {matches} played", { wins: g.wins, matches: g.matches }); record.hidden = false; }
})();
