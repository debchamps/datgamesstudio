// "Buy me a coffee": one tip link, shown in a few quiet places. Loaded after player.js.
//
// To switch it on, paste the page's full address below, such as "https://buymeacoffee.com/yourname".
// While it is empty, visitors see no tip link anywhere. On localhost a sample link always shows.
// Clicks are counted by assets/analytics.js as site_click, with the placements used here:
// support_result, support_game, support_guide, support_home and support_page.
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
.tip-line a { display: inline-block; padding: 8px 4px; color: #0d5a3c; font-weight: 700; }`;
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
  const note = (placement) => make("aside", { class: "tip-note", "data-placement": placement, "aria-label": t("Buy me a coffee") },
    make("p", {}, t("An independent developer makes these games. This website has no ads.")), button());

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
