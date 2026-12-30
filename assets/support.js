// "Buy me a coffee": one tip link, shown in a few quiet places. Loaded after player.js.
//
// To switch it on, paste the page's full address below, such as "https://buymeacoffee.com/yourname".
// While it is empty, visitors see no tip link anywhere. On localhost a sample link always shows.
// Clicks are counted by assets/analytics.js as site_click, with the placements used here:
// support_sticky, support_result, support_game, support_guide, support_home and support_page.
(() => {
  const LINK = "https://buymeacoffee.com/debarghyamajumdar";

  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const href = LINK || (local ? "https://buymeacoffee.com/" : "");
  if (!href) return;
  const t = window.DATText || ((en) => en);

  const style = document.createElement("style");
  style.textContent = `
.tip-btn, .play-info a.tip-btn, .policy-content a.tip-btn { display: inline-flex; align-items: center; gap: 8px; min-height: 46px; padding: 6px 18px; color: #15120e; background: #f2c14e; border-radius: 12px; font: 800 15px/1.3 var(--display); text-decoration: none; }
.tip-btn:hover { background: #f7cf6a; }
.tip-btn:focus-visible, .tip-line a:focus-visible { outline: 3px solid var(--green); outline-offset: 2px; }
.tip-note { margin-top: 28px; padding: 18px 20px; background: #fff; border: 1px solid var(--line); border-radius: 16px; }
.tip-note p { margin: 0 0 12px; color: #3f3a33; font-size: 16px; line-height: 1.6; }
.tip-line { margin: 14px 0 0; color: #3f3a33; font-size: 14.5px; line-height: 1.5; text-align: center; }
.tip-line a { display: inline-block; padding: 8px 4px; color: #0d5a3c; font-weight: 700; }
.tip-pill, .site-nav a.tip-pill { display: inline-flex; align-items: center; justify-content: center; gap: 8px; flex: none; min-height: 40px; margin-left: 10px; padding: 4px 16px 4px 11px; color: #3a2408; background: linear-gradient(180deg, #ffe9a8, #f2c14e 55%, #dda52f); border: 1px solid rgba(255, 246, 214, .75); border-radius: 99px; box-shadow: 0 6px 16px rgba(0, 0, 0, .3); font: 800 14px/1.2 var(--display); text-decoration: none; white-space: nowrap; }
.tip-pill svg { flex: none; width: 24px; height: 24px; }
.tip-pill .steam { opacity: .75; }
.tip-pill:hover, .site-nav a.tip-pill:hover { color: #3a2408; background: linear-gradient(180deg, #fff1c4, #f7cf6a 55%, #e6b23f); }
.tip-pill:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
.table > .tip-pill { display: none; }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .tip-pill:hover .steam { animation: tip-steam 1.1s ease-in-out infinite; }
  @keyframes tip-steam { 0% { opacity: 0; transform: translateY(2px); } 50% { opacity: .9; } 100% { opacity: 0; transform: translateY(-2px); } }
}
@media (max-width: 760px) {
  .site-nav a.tip-pill { width: 40px; margin-left: 2px; padding: 0; }
  .tip-pill span { display: none; }
}
@media (max-width: 359px) { .site-nav a.tip-pill { display: none; } }
/* A phone's table hides the site header, so there the cup sits on the felt, under the corner chip.
   Very narrow and sideways phones have players in that corner, so they go without. */
@media (min-width: 360px) and (max-width: 760px) and (min-height: 501px) {
  .table > .tip-pill { position: absolute; top: 44px; right: 6px; z-index: 1; display: inline-flex; width: 40px; height: 40px; margin: 0; padding: 0; }
  .table > .tip-pill span { display: none; }
  [data-game="estimation"] .table > .tip-pill { right: 64px; } /* a player sits in the corner */
}`;
  document.head.append(style);

  const make = (tag, attrs = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    node.append(...children);
    return node;
  };
  // A new tab, so a match in progress stays open.
  const link = (attrs = {}) => make("a", { href, target: "_blank", rel: "noopener", ...attrs });
  const button = () => {
    const a = link({ class: "tip-btn" });
    a.append(make("span", { "aria-hidden": "true" }, "☕"), t("Buy me a coffee"));
    return a;
  };
  const CUP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="steam" d="M8.5 7c-1-1.200 1-1.900 0-3.300M12.500 7c-1-1.200 1-1.900 0-3.300" fill="none" stroke="#7a4a16" stroke-width="1.500" stroke-linecap="round"/><path d="M16 11.200h1.600a2.600 2.600 0 0 1 0 5.200H15.400" fill="none" stroke="#5b3410" stroke-width="1.800"/><path d="M4.500 9.300h12v5.200a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z" fill="#fff" stroke="#5b3410" stroke-width="1.600" stroke-linejoin="round"/><path d="M5.300 11.600h10.400" stroke="#8a5420" stroke-width="2.400"/><path d="M3.500 21.600h14" stroke="#5b3410" stroke-width="1.600" stroke-linecap="round"/></svg>';
  // Always in view: in the fixed header, and on a phone's card table, which has no header.
  const pill = () => {
    const a = link({ class: "tip-pill", "data-placement": "support_sticky", "aria-label": t("Buy me a coffee"), title: t("Buy me a coffee") });
    a.innerHTML = CUP;
    a.append(make("span", {}, t("Buy me a coffee")));
    return a;
  };
  const note = (placement) => make("aside", { class: "tip-note", "data-placement": placement, "aria-label": t("Buy me a coffee") },
    make("p", {}, t("An independent developer makes these games. This website has no ads.")), button());

  document.querySelector(".site-nav")?.append(pill());
  document.querySelector(".play-page .table")?.append(pill());
  document.querySelector(".play-page .play-info article")?.append(note("support_game"));
  document.querySelector(".guide-cta")?.after(note("support_guide"));
  document.querySelector("#studio")?.append(make("p", { "data-placement": "support_home" }, button()));
  document.querySelector("[data-support]")?.append(button());
  const about = document.querySelector('.site-footer nav a[href="/#studio"]');
  about?.after(" ", make("a", { href: "/support/" }, t("Support us")));

  // Result card (play/table.js): only after a match win, from the second win on, once a week.
  const KEY = "dat:tip:next";
  const WEEK = 7 * 24 * 60 * 60 * 1000;
  function winLine() {
    try {
      const games = Object.values(window.DATPlayer?.profile().games || {});
      if (games.reduce((sum, g) => sum + (g.wins || 0), 0) < 2) return null;
      if (Number(localStorage.getItem(KEY) || 0) > Date.now()) return null;
      localStorage.setItem(KEY, String(Date.now() + WEEK));
    } catch (_) { return null; } // no storage: we could not keep to once a week
    const a = link();
    a.append("☕ ", t("Buy me a coffee"));
    return make("p", { class: "tip-line", "data-placement": "support_result" }, t("Enjoying the games?"), " ", a);
  }
  window.DATSupport = { winLine };
})();
