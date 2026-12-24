// Platform-aware store links and the post-game install prompt. Loaded on every
// page after analytics.js (both deferred, so order is preserved).
//
// 1. Phones see only their own store: Android hides App Store links (and the
//    "iPhone coming soon" placeholders), iOS hides Google Play links. Desktop
//    and tablets we cannot classify keep both, since those visitors usually
//    install on a phone later.
// 2. On a browser game page, a phone visitor who finishes a round gets a
//    bottom sheet linking to that game's app, if it exists on their platform.
//    It is not a redirect and never blocks the result screen.
// 3. Every store link is tagged when it is used, so installs can be credited to
//    this site (see "Install attribution" in docs/analytics.md).
(() => {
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
  width: min(440px, calc(100% - 24px)); transform: translate(-50%, 140%);
  display: grid; grid-template-columns: 56px 1fr; gap: 6px 14px; align-items: center;
  padding: 16px 44px 16px 16px; color: #fff; background: #0c3a30;
  border: 1px solid rgba(242, 193, 78, 0.55); border-radius: 18px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, sans-serif;
  transition: transform 320ms cubic-bezier(.2, .9, .3, 1.15);
}
.install-sheet.is-open { transform: translate(-50%, 0); }
.install-sheet img { width: 56px; height: 56px; border-radius: 13px; grid-row: span 2; }
.install-sheet b { font-family: "Plus Jakarta Sans", Inter, sans-serif; font-size: 16px; line-height: 1.2; }
.install-sheet p { margin: 0; font-size: 13px; line-height: 1.35; color: rgba(255, 255, 255, 0.78); }
.install-sheet .install-go {
  grid-column: 1 / -1; display: flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 46px; margin-top: 8px; color: #15120e; background: #f2c14e; border-radius: 12px;
  font-family: "Plus Jakarta Sans", Inter, sans-serif; font-size: 15px; font-weight: 800; text-decoration: none;
}
.install-sheet .install-go svg { width: 20px; height: 20px; }
.install-sheet .install-close {
  position: absolute; top: 6px; right: 6px; width: 36px; height: 36px; padding: 0;
  color: rgba(255, 255, 255, 0.75); background: none; border: 0; font-size: 24px; line-height: 1; cursor: pointer;
}
@media (prefers-reduced-motion: reduce) { .install-sheet { transition: none; } }`;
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

  // ---------- Post-game install prompt ----------
  const page = location.pathname.match(/^\/play\/([^/]+)\/$/);
  if (!page || platform === "desktop") return;
  const slug = page[1];

  const SESSION_KEY = "dat:install-prompt:shown";
  const SNOOZE_KEY = "dat:install-prompt:snooze-until";
  const DAY = 24 * 60 * 60 * 1000;
  const get = (store, key) => { try { return store.getItem(key); } catch (_) { return null; } };
  const set = (store, key, value) => { try { store.setItem(key, value); } catch (_) {} };

  // The game page's own store buttons are the source of truth for which app
  // exists on which platform, so no second registry can drift out of date.
  function storeLink() {
    const link = document.querySelector(platform === "android"
      ? 'a.store-btn[href^="https://play.google.com/store/apps/details"]'
      : 'a.store-btn[href^="https://apps.apple.com/app/"]');
    if (!link) return null;
    const url = new URL(link.href);
    if (platform === "android") url.searchParams.set("utm_content", "post_game");
    else url.searchParams.set("ct", "web_post_game");
    // aria-label reads "Hearts on Google Play"; page titles vary too much to parse.
    const name = (link.getAttribute("aria-label") || "").replace(/\s+on\s+(Google Play|the App Store)\s*$/i, "").trim();
    return { href: url.href, name };
  }

  const blocked = () => get(sessionStorage, SESSION_KEY)
    || Number(get(localStorage, SNOOZE_KEY) || 0) > Date.now();

  let timer = null;
  function show() {
    if (blocked() || document.querySelector(".install-sheet")) return;
    const link = storeLink();
    if (!link) return;
    const { href, name } = link;
    set(sessionStorage, SESSION_KEY, "1");
    const icon = document.querySelector('img[src*="/assets/img/icons/"]:not([src*="favicon"])')?.getAttribute("src");
    const storeName = platform === "android" ? "Google Play" : "the App Store";
    const sheet = document.createElement("aside");
    sheet.className = "install-sheet";
    sheet.dataset.placement = "install_prompt";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-label", `Get the app on ${storeName}`);
    sheet.innerHTML = `
      ${icon ? `<img src="${icon}" alt="" width="56" height="56">` : ""}
      <b>Enjoyed that? Get the ${name ? `${name} ` : ""}app</b>
      <p>Play anytime, even offline. Free on ${storeName}.</p>
      <a class="install-go" href="${href}" rel="noopener" aria-label="${name || "Our game"} on ${storeName}">
        <svg aria-hidden="true"><use href="${platform === "android" ? "#i-play" : "#i-apple"}"/></svg>
        <span>Get it on ${platform === "android" ? "Google Play" : "the App Store"}</span>
      </a>
      <button class="install-close" type="button" aria-label="Not now">×</button>`;
    if (!icon) sheet.style.gridTemplateColumns = "1fr";
    const close = (snoozeDays) => {
      set(localStorage, SNOOZE_KEY, String(Date.now() + snoozeDays * DAY));
      sheet.classList.remove("is-open");
      setTimeout(() => sheet.remove(), 350);
    };
    sheet.querySelector(".install-close").addEventListener("click", () => {
      window.datTrack?.("install_prompt", { action: "dismiss", store: platform === "android" ? "google_play" : "app_store" });
      close(7);
    });
    // The click itself is reported as store_click (placement install_prompt) by analytics.js.
    sheet.querySelector(".install-go").addEventListener("click", () => close(30));
    document.body.appendChild(sheet);
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add("is-open")));
    window.datTrack?.("install_prompt", { action: "shown", store: platform === "android" ? "google_play" : "app_store" });
  }

  // Every game reports round_finish (Snake Uncoil: match_finish per level) through
  // window.datTrack (assets/analytics.js), so wrapping it catches all of them.
  const original = window.datTrack;
  window.datTrack = (name, params) => {
    original?.(name, params);
    // Let the result screen appear first; the sheet then slides in beneath it.
    if ((name === "round_finish" || name === "match_finish") && !timer) timer = setTimeout(() => { timer = null; show(); }, 1800);
  };
  window.DATInstallPrompt = { platform, show, storeLink };
})();
