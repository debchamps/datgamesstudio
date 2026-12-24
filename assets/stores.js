// Platform-aware store links and the post-game install prompt. Loaded on every
// page after analytics.js (both deferred, so order is preserved).
//
// 1. Phones see only their own store: Android hides App Store links (and the
//    "iPhone coming soon" placeholders), iOS hides Google Play links. Desktop
//    and tablets we cannot classify keep both, since those visitors usually
//    install on a phone later.
// 2. On a game page it makes the app offer that the result card shows: a store
//    button on phones, a QR code on computers.
// 3. Every store link is tagged when it is used, so installs can be credited to
//    this site (see "Install attribution" in docs/analytics.md).
//
// It also holds DATText, the translator every script and table uses: English is the key and the
// fallback, and pages in other languages load assets/lang/<code>.js first (tools/build_languages.py).
(() => {
  const lang = window.DAT_LANG;
  // In right-to-left text each inserted name or number keeps its own direction, so "7–3" stays "7–3".
  const [open, shut] = lang?.dir === "rtl" ? ["\u2068", "\u2069"] : ["", ""];
  const t = (en, vars = {}) => (lang?.strings[en] ?? en).replace(/\{(\w+)\}/g, (_, key) => (vars[key] === undefined ? "" : `${open}${vars[key]}${shut}`));
  window.DATText = t;

  const ua = navigator.userAgent || "";
  // iPadOS reports a Mac user agent; touch points tell them apart.
  const platform = /android/i.test(ua) ? "android"
    : /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "ios"
    : "desktop";
  const root = document.documentElement;
  root.dataset.platform = platform;

  const PLAY = 'a[href^="https://play.google.com/"]';
  const APPLE = 'a[href^="https://apps.apple.com/"]';
  const css = `
html[data-platform="android"] ${APPLE}:not([data-any-platform]),
html[data-platform="android"] .store-btn.is-soon,
html[data-platform="ios"] ${PLAY}:not([data-any-platform]) { display: none !important; }
html[data-platform="android"] .store-row,
html[data-platform="ios"] .store-row { grid-template-columns: 1fr; }
.install-sheet {
  position: fixed; left: 50%; bottom: max(12px, env(safe-area-inset-bottom)); z-index: 2147483000;
  width: min(440px, calc(100% - 24px)); transform: translateX(-50%);
  display: grid; grid-template-columns: 56px 1fr; gap: 6px 14px; align-items: center;
  padding: 16px 44px 16px 16px; color: #fff; background: #0c3a30;
  border: 1px solid rgba(242, 193, 78, 0.55); border-radius: 18px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, sans-serif;
}
.install-sheet img { width: 56px; height: 56px; border-radius: 13px; grid-row: span 2; }
.install-sheet b { font-family: "Plus Jakarta Sans", Inter, sans-serif; font-size: 16px; line-height: 1.2; }
.install-sheet p { margin: 0; font-size: 13px; line-height: 1.35; color: rgba(255, 255, 255, 0.78); }
.install-sheet .install-go {
  grid-column: 1 / -1; display: flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 46px; margin-top: 8px; color: #15120e; background: #f2c14e; border-radius: 12px;
  font-family: "Plus Jakarta Sans", Inter, sans-serif; font-size: 15px; font-weight: 800; text-decoration: none;
}
.install-sheet .install-close {
  position: absolute; top: 6px; right: 6px; width: 36px; height: 36px; padding: 0;
  color: rgba(255, 255, 255, 0.75); background: none; border: 0; font-size: 24px; line-height: 1; cursor: pointer;
}`;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  // ---------- Install attribution ----------
  // Google Play passes only the `referrer` parameter on to the installed app; plain
  // utm_* parameters stop at the listing. Copy ours into it.
  // Apple credits a campaign (`ct`) only together with the account's provider token.
  // It is not secret, but only App Store Connect can create it: Analytics > Campaigns >
  // create a link, then paste the number after "pt=" here.
  const APPLE_PROVIDER_TOKEN = "";
  function tagStoreLink(link) {
    let url;
    try { url = new URL(link.href); } catch (_) { return; }
    const q = url.searchParams;
    if (url.hostname === "play.google.com" && q.has("utm_source") && !q.has("referrer")) {
      const utm = new URLSearchParams();
      for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) if (q.has(key)) utm.set(key, q.get(key));
      q.set("referrer", utm.toString());
      link.href = url.href;
    } else if (url.hostname === "apps.apple.com" && APPLE_PROVIDER_TOKEN && url.pathname.includes("/app/") && !q.has("pt")) {
      q.set("pt", APPLE_PROVIDER_TOKEN);
      if (!q.has("ct")) q.set("ct", "website");
      q.set("mt", "8");
      link.href = url.href;
    }
  }
  // At the moment of use, so links that games add later (result dialogs) are covered too.
  // contextmenu covers "copy link" and "open in new tab".
  for (const type of ["click", "auxclick", "contextmenu"]) {
    document.addEventListener(type, (event) => {
      const link = event.target instanceof Element && event.target.closest('a[href*="play.google.com"], a[href*="apps.apple.com"]');
      if (link) tagStoreLink(link);
    }, { capture: true });
  }

  // ---------- App offers on game pages ----------
  // The game page's own store buttons are the source of truth for which app exists on which
  // platform, so no second registry can drift out of date. The offer appears where a player has
  // a reason to want the app: inside the result card (placed there by play/table.js), and once
  // on a phone that arrives by scanning a desktop page's QR code.
  const page = location.pathname.match(/^\/(play|fa|ar|bn|hi|ne)\/([^/]+)\/$/);
  if (!page) return;
  const slug = page[2];
  const qr = `/play/qr/${lang ? `${lang.code}-` : ""}${slug}.svg`;
  const SESSION_KEY = "dat:install-prompt:shown";
  const SNOOZE_KEY = "dat:install-prompt:snooze-until";
  const DAY = 24 * 60 * 60 * 1000;
  const get = (store, key) => { try { return window[store].getItem(key); } catch (_) { return null; } };
  const set = (store, key, value) => { try { window[store].setItem(key, value); } catch (_) {} };
  const snooze = (days) => set("localStorage", SNOOZE_KEY, String(Date.now() + days * DAY));
  const make = (tag, attrs = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    node.append(...children.filter(Boolean));
    return node;
  };
  const STORES = {
    android: ['a.store-btn[href^="https://play.google.com/store/apps/details"]', "Google Play", "google_play", (q, label) => q.set("utm_content", label)],
    ios: ['a.store-btn[href^="https://apps.apple.com/app/"]', "the App Store", "app_store", (q, label) => q.set("ct", `web_${label}`)],
  };
  // Every offer carries its own label, so each moment's installs can be counted.
  function storeLink(which, label) {
    const [selector, store, id, tag] = STORES[which];
    const link = document.querySelector(selector);
    if (!link) return null;
    const url = new URL(link.href);
    tag(url.searchParams, label);
    return { href: url.href, store, id };
  }
  const panel = () => document.querySelector(".side-promo");
  // aria-label reads "Hearts on Google Play"; page titles vary too much to parse.
  const appName = () => lang?.game || (document.querySelector("a.store-btn[aria-label]")?.getAttribute("aria-label") || "").replace(/\s+on\s+(Google Play|the App Store)\s*$/i, "").trim();
  const iconSrc = () => document.querySelector('img[src*="/assets/img/icons/"]:not([src*="favicon"])')?.getAttribute("src");
  const report = (action, offer, store) => window.datTrack?.("install_prompt", { action, placement: `offer_${offer}`, store });

  let results = 0;
  const original = window.datTrack;
  window.datTrack = (name, params) => {
    original?.(name, params);
    if (name === "round_finish") results += 1;
  };

  // moment: "round", "match_win", "match_end" or "deal" (today's deal, play/deal.js). Returns the offer to show, or null.
  function card(moment) {
    let offer = moment;
    if (moment === "round") {
      const returning = (window.DATPlayer?.profile().days || 0) > 1;
      if (get("sessionStorage", SESSION_KEY) || Number(get("localStorage", SNOOZE_KEY) || 0) > Date.now()) return null;
      if (!returning && results < 2) return null; // after one round nobody has decided yet
      offer = returning ? "return" : "second_result";
    }
    const name = appName();
    // One true reason, written on the game's own page.
    const reason = (moment !== "round" && panel()?.dataset.reason) || t("Play anywhere, even offline.");
    const box = make("aside", { class: "app-offer", "data-placement": `offer_${offer}`, "aria-label": t("Get the {name} app", { name }) });
    let store = "qr";
    if (platform === "desktop") {
      const links = ["android", "ios"].map((w) => storeLink(w, `offer_${offer}`)).filter(Boolean);
      const row = make("p", { class: "offer-links" });
      links.forEach((l, i) => row.append(i ? " · " : "", make("a", { href: l.href, rel: "noopener" }, l.store.replace("the ", ""))));
      box.append(make("img", { class: "qr", src: qr, width: 104, height: 104, alt: t("QR code that opens {name} on your phone", { name }) }),
        make("div", {}, make("strong", {}, t("Take it on your phone")), make("p", {}, `${t("Scan to open {name}.", { name })} ${reason.replace(/^Play/, "The free app lets you play")}`), row));
    } else {
      const link = storeLink(platform, `offer_${offer}`);
      if (link) {
        store = link.id;
        const go = make("a", { class: "offer-go", href: link.href, rel: "noopener" }, t(`Get it on ${link.store}`));
        go.addEventListener("click", () => snooze(30));
        box.append(make("img", { src: iconSrc(), alt: "", width: 52, height: 52 }), make("div", {}, make("strong", {}, t("Get the free {name} app", { name })), make("p", {}, reason)), go);
      } else if (platform === "ios") {
        // No iPhone app yet: a way back is more use than a button that goes nowhere.
        store = "home_screen";
        box.setAttribute("aria-label", t("Add to Home Screen"));
        box.append(make("img", { src: iconSrc(), alt: "", width: 52, height: 52 }), make("div", {}, make("strong", {}, t("Keep {name} on your Home Screen", { name })), make("p", {}, t("Tap Share, then Add to Home Screen."))));
      } else return null;
    }
    if (moment === "round") {
      set("sessionStorage", SESSION_KEY, "1");
      const close = make("button", { class: "offer-close", type: "button", "aria-label": t("Not now") }, "×");
      close.addEventListener("click", () => { report("dismiss", offer, store); snooze(7); box.remove(); });
      box.append(close);
    }
    report("shown", offer, store);
    return box;
  }

  // Scanned from a desktop: the game is here, and so is the right store.
  function welcomeScan() {
    if (platform === "desktop" || new URLSearchParams(location.search).get("utm_source") !== "qr" || get("sessionStorage", SESSION_KEY)) return;
    const link = storeLink(platform, "offer_qr");
    if (!link) return;
    set("sessionStorage", SESSION_KEY, "1");
    const name = appName();
    const sheet = make("aside", { class: "install-sheet", "data-placement": "offer_qr", "aria-label": t("Get the {name} app", { name }) },
      make("img", { src: iconSrc(), alt: "", width: 56, height: 56 }),
      make("b", {}, t("{name} is ready below", { name })), make("p", {}, t("Play here, or get the free app and play offline.")));
    const go = make("a", { class: "install-go", href: link.href, rel: "noopener" }, t(`Get it on ${link.store}`));
    const close = make("button", { class: "install-close", type: "button", "aria-label": t("Not now") }, "×");
    close.addEventListener("click", () => { report("dismiss", "qr", link.id); sheet.remove(); });
    go.addEventListener("click", () => { snooze(30); sheet.remove(); });
    sheet.append(go, close);
    document.body.append(sheet);
    report("shown", "qr", link.id);
  }
  window.DATOffer = { platform, card };
  // After player.js and the analytics wrappers that load after this file.
  if (document.readyState === "complete") welcomeScan();
  else document.addEventListener("DOMContentLoaded", welcomeScan);
})();
