// The "My games" page: everything assets/player.js remembers, with a name to edit
// and a way to erase it all. Text is set with textContent because it comes from storage.
(() => {
  const P = window.DATPlayer;
  const catalog = window.DATGameCatalog?.games;
  const $ = (sel) => document.querySelector(sel);
  if (!P || !catalog || !$(".you-page")) return;

  const fill = (sel, list, main) => {
    const box = $(sel);
    box.hidden = !list.length;
    box.querySelector("[data-list]").replaceChildren(...list.map((s) => P.seatLink(s, main)));
  };

  function render() {
    const p = P.profile();
    const known = P.seats();
    const games = Object.values(p.games);
    const total = (key) => games.reduce((n, g) => n + g[key], 0);
    const daily = P.dailyTrick();

    const avatar = $("[data-you-avatar]");
    avatar.textContent = P.AVATARS[p.avatar];
    avatar.setAttribute("aria-label", "Change picture");
    $("[data-you-name]").value = p.name;
    $("[data-you-me]").hidden = false;

    const tiles = [["Matches won", total("wins")], ["Matches finished", total("matches")], ["Days played", p.days],
      daily.streak > 1 ? ["Daily Trick streak", daily.streak] : ["Daily Tricks solved", daily.solved]];
    $("[data-you-tiles]").replaceChildren(...tiles.map(([k, v]) => P.make("div", {}, P.make("dt", {}, k), P.make("dd", {}, String(v)))));
    $("[data-you-tiles]").hidden = !known.length && !daily.solved;

    fill("[data-you-waiting]", known.filter((s) => s.waiting), true);
    // Every game played before, including those with a match waiting: this list is the record.
    fill("[data-you-played]", known.filter((s) => p.games[s.game]?.rounds || s.game === "snake-uncoil").map((s) => ({ ...s, waiting: false, line: P.resultLine(s.game, p.games[s.game]) })));
    fill("[data-you-new]", Object.keys(catalog).filter((g) => !known.some((s) => s.game === g))
      .map((g) => ({ ...catalog[g], game: g, line: catalog[g].description })));
    $("#you-new").textContent = known.length ? "Try next" : "Play a game and it will appear here";
    $("[data-you-keep]").hidden = !known.length && !daily.solved && !p.name;
  }

  $("[data-you-name]").addEventListener("change", (e) => P.change((p) => { p.name = e.target.value.trim().slice(0, 20); }));
  $("[data-you-avatar]").addEventListener("click", () => {
    P.change((p) => { p.avatar = (p.avatar + 1) % P.AVATARS.length; });
    render();
  });

  const forget = $("[data-you-forget]");
  let sure = null;
  forget.addEventListener("click", () => {
    if (!sure) {
      forget.textContent = "Erase name, results, matches and streak?";
      forget.classList.add("is-sure");
      sure = setTimeout(() => { sure = null; forget.textContent = "Clear my progress"; forget.classList.remove("is-sure"); }, 5000);
      return;
    }
    clearTimeout(sure);
    sure = null;
    forget.textContent = "Clear my progress";
    forget.classList.remove("is-sure");
    P.forget();
    render();
    window.DATToday?.render();
    $(".you-page h1").scrollIntoView?.();
  });
  // A match may have moved on in another tab, or before coming "back" to this page.
  window.addEventListener("pageshow", render);
  render();
})();
