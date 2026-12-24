// Shared table UI for the browser Baloot and Belote games. boot("BALOOT" | "BELOTE").
import * as E from "./engine.js";

const NAMES = { SOUTH: "You", EAST: "Emma", NORTH: "Arthur", WEST: "William" };
const GLYPH = { S: "♠", H: "♥", C: "♣", D: "♦" };
const SUIT_NAME = { S: "Spades", H: "Hearts", C: "Clubs", D: "Diamonds" };
const FAST = new URLSearchParams(location.search).has("fast"); // test mode: skip the pacing delays
const SPEED = FAST ? { bid: 5, play: 5, trickHold: 5, note: 5 } : { bid: 800, play: 700, trickHold: 1100, note: 1200 };
const STORE = { BALOOT: "com.datgames.baloot", BELOTE: "com.datgames.belote" };
const APPLE = { BALOOT: "6841274523", BELOTE: "6841275008" };

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isRed = (c) => c.suit === "H" || c.suit === "D";
const FACE = new Set(["J", "Q", "K"]);
const fmtSuit = (s) => `${GLYPH[s]} ${SUIT_NAME[s]}`;

export function boot(variant) {
  const BALOOT = variant === "BALOOT";
  const GAME = BALOOT ? "Baloot" : "Belote";
  document.body.dataset.game = variant.toLowerCase();
  const el = {
    score: $("[data-score]"), round: $("[data-round]"), hand: $("[data-hand]"), trick: $("[data-trick]"),
    bid: $("[data-bid]"), bidInfo: $("[data-bid-info]"), bidButtons: $("[data-bid-buttons]"),
    trumpChip: $("[data-trump-chip]"), contract: $("[data-contract]"), status: $("[data-status]"),
    overlay: $("[data-overlay]"), hint: $("[data-hint]"), table: $("[data-table]"),
    seats: Object.fromEntries(E.SEATS.map((s) => [s, $(`[data-seat="${s}"]`)])),
  };

  let state = null;
  // Keeps the match for the next visit (assets/player.js). Raise version if the state changes shape.
  const keep = window.DATPlayer?.table({
    version: 1,
    read: () => ({ state, handsPlayed }),
    write: (saved) => { ({ state, handsPlayed } = saved); },
    render: () => render(),
    label: () => `Hand ${state.handNumber} · Us ${state.scores[1]}, Them ${state.scores[2]}`,
  });
  let run = 0;
  let hintCard = null;
  let hintCall = null;
  let shownTrick = null;
  let handsPlayed = 0; // thrown-in deals don't count as rounds
  const seenTrick = new Set();
  const tricksOf = (seat) => state.completedTricks.filter((t) => t.winner === seat).length;
  const teamTricks = (team) => state.completedTricks.filter((t) => E.teamOf(t.winner) === team).length;
  const bidding = () => ["BID_ROUND_1", "BID_ROUND_2", "CHOOSE_TRUMP"].includes(state.phase);

  function cardEl(card) {
    const d = document.createElement("div");
    d.className = `pcard ${isRed(card) ? "red" : "black"}${FACE.has(card.rank) ? " face" : ""}`;
    d.setAttribute("role", "img");
    d.setAttribute("aria-label", `${card.rank} of ${SUIT_NAME[card.suit].toLowerCase()}`);
    d.innerHTML = `<span class="pc-corner">${card.rank}<i>${GLYPH[card.suit]}</i></span><span class="pc-pip" data-rank="${card.rank}">${GLYPH[card.suit]}</span><span class="pc-corner pc-br">${card.rank}<i>${GLYPH[card.suit]}</i></span>`;
    return d;
  }

  const callText = (label) => {
    if (!label) return "–";
    if (label.startsWith("TAKE ")) return `Take ${GLYPH[label.slice(5)]}`;
    if (label.startsWith("TRUMP ") || label.startsWith("CHOOSE")) return "Choosing…";
    return { PASS: "Pass", HOKUM: "Hokum", SUN: "Sun", ASHKAL: "Ashkal" }[label] || label;
  };
  const contractName = () => (state.contract === "SUN" ? "Sun" : "Hokum");

  function render() {
    if (!state) return;
    const pct = (n) => Math.min(100, Math.round((n / state.target) * 100));
    el.score.innerHTML = [1, 2].map((t) => `<div class="bb-team ${t === 1 ? "us" : "them"}"><span class="bb-name">${t === 1 ? "Us" : "Them"}</span><b>${state.scores[t]}</b><span class="bb-bar"><i style="width:${pct(state.scores[t])}%"></i></span></div>`).join("") + `<span class="bb-target">First to <b>${state.target}</b></span>`;
    el.round.textContent = `Hand ${state.handNumber}`;
    const playing = ["PLAY", "HAND_OVER", "MATCH_OVER"].includes(state.phase);

    for (const s of E.SEATS) {
      const seat = el.seats[s];
      seat.querySelector("[data-name]").textContent = NAMES[s] + (s === "NORTH" ? " (partner)" : "");
      const label = state.callLog[s];
      const call = seat.querySelector("[data-call]");
      call.textContent = playing
        ? `${tricksOf(s)} trick${tricksOf(s) === 1 ? "" : "s"}${s === state.dealer ? " · dealer" : ""}`
        : label ? callText(label) : s === state.dealer ? "Dealer" : state.turn === s ? (s === "SOUTH" ? "Your call" : "Thinking…") : "–";
      call.className = !playing && label ? (label === "PASS" ? "call-bubble is-pass" : "call-bubble is-bid") : "";
      seat.classList.toggle("is-turn", state.turn === s && !["HAND_OVER", "MATCH_OVER"].includes(state.phase) && !shownTrick);
      seat.classList.toggle("is-winner", !!shownTrick && shownTrick.winner === s);
      seat.classList.toggle("is-bidder", playing && state.taker === s);
    }

    el.contract.hidden = !playing;
    el.trumpChip.hidden = !playing;
    if (playing) {
      const us = E.teamOf(state.taker) === 1;
      const pts = { 1: 0, 2: 0 };
      for (const t of state.completedTricks) pts[E.teamOf(t.winner)] += t.points;
      el.contract.innerHTML = `<span class="cc-kind ${state.contract === "SUN" ? "sun" : "hokum"}">${state.contract === "SUN" ? "☀ Sun" : "Hokum"}</span><span class="cc-main">${us ? "Your team" : "Them"} · <b>${NAMES[state.taker]}</b>${BALOOT && state.bestBid === "ASHKAL" ? " (Ashkal)" : ""}</span><span class="cc-pts">Points <b>${pts[1]}</b> – <b>${pts[2]}</b> · tricks ${teamTricks(1)}–${teamTricks(2)}</span>`;
      el.contract.title = us ? "Your team took the contract" : "The opponents took the contract";
      el.trumpChip.className = "chip-trump " + (state.trump === "H" || state.trump === "D" ? "red" : "");
      el.trumpChip.innerHTML = state.trump ? `<small>Trump</small><b>${GLYPH[state.trump]}</b><span>${SUIT_NAME[state.trump]}</span>` : `<small>Trump</small><b>☀</b><span>None</span>`;
    }

    // Hand
    el.hand.replaceChildren();
    el.hand.classList.toggle("is-preview", bidding());
    el.table.classList.toggle("is-bidding", bidding());
    el.table.classList.toggle("my-call", bidding() && state.turn === "SOUTH");
    const legal = state.phase === "PLAY" && state.turn === "SOUTH" && !shownTrick ? E.legalCards(state, "SOUTH") : [];
    const cards = bidding() ? E.sortHand(state.hands.SOUTH, null) : state.hands.SOUTH;
    cards.forEach((card) => {
      const ok = legal.some((c) => E.sameCard(c, card));
      const b = document.createElement("button");
      b.type = "button";
      b.className = "hand-card" + (ok ? " is-legal" : "") + (hintCard && E.sameCard(hintCard, card) ? " is-hint" : "");
      b.disabled = !ok;
      b.appendChild(cardEl(card));
      b.addEventListener("click", () => onPlay(card));
      el.hand.appendChild(b);
    });

    // Centre of the table: the turned-up card while bidding, the trick while playing
    el.trick.replaceChildren();
    if (bidding() && state.exposed) {
      const round2 = state.phase === "BID_ROUND_2" || state.phase === "CHOOSE_TRUMP";
      const wrap = document.createElement("div");
      wrap.className = "turned-up" + (round2 ? " is-round2" : "");
      const pile = document.createElement("div");
      pile.className = "stock-pile";
      pile.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 3; i++) pile.appendChild(Object.assign(document.createElement("div"), { className: "pcard pcard-back" }));
      const face = document.createElement("div");
      face.className = "turned-face";
      face.appendChild(cardEl(state.exposed));
      const cap = document.createElement("p");
      cap.className = "turned-cap";
      cap.innerHTML = round2
        ? `Round 2 · <b class="${isRed(state.exposed) ? "red" : ""}">${GLYPH[state.exposedSuit]}</b> is out`
        : `Turned card · <b class="${isRed(state.exposed) ? "red" : ""}">${state.exposed.rank}${GLYPH[state.exposedSuit]}</b>`;
      wrap.append(pile, face, cap);
      el.trick.appendChild(wrap);
    }
    const plays = shownTrick ? shownTrick.plays : state.currentTrick;
    if (!plays.length) seenTrick.clear();
    for (const p of plays) {
      const slot = document.createElement("div");
      slot.className = `trick-slot slot-${p.player.toLowerCase()}` + (seenTrick.has(E.cardId(p.card)) ? "" : " fresh") + (shownTrick && shownTrick.winner === p.player ? " is-winner" : "");
      seenTrick.add(E.cardId(p.card));
      slot.appendChild(cardEl(p.card));
      el.trick.appendChild(slot);
    }

    renderBidPanel();
    el.hint.disabled = !((bidding() && state.turn === "SOUTH") || legal.length);
  }

  function callButton(call, label, cls) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.innerHTML = label;
    b.addEventListener("click", () => onCall(call));
    return b;
  }

  function renderBidPanel() {
    const mine = bidding() && state.turn === "SOUTH";
    el.bid.hidden = !mine;
    el.bidButtons.replaceChildren();
    if (!mine) return;
    const calls = E.legalCalls(state);
    const isHint = (c) => hintCall && hintCall.type === c.type && hintCall.suit === c.suit;
    const turned = `${state.exposed.rank}${GLYPH[state.exposedSuit]}`;
    let info;
    if (state.phase === "CHOOSE_TRUMP") info = `You won the Hokum bid. Choose trump (not ${GLYPH[state.exposedSuit]}).`;
    else if (!BALOOT) info = state.phase === "BID_ROUND_1" ? `Take the turned ${turned} and make ${fmtSuit(state.exposedSuit)} trump?` : `Nobody took ${GLYPH[state.exposedSuit]}. Name another suit as trump, or pass.`;
    else if (state.sunWindow) info = "Last chance: overcall with Sun, or pass.";
    else if (state.phase === "BID_ROUND_1") info = `Your call on the ${turned}. Bid, or pass.`;
    else info = `Second round. Hokum (you name trump, not ${GLYPH[state.exposedSuit]}) or Sun.`;
    el.bidInfo.textContent = info;

    for (const c of calls) {
      if (c.type === "TAKE" && state.phase === "BID_ROUND_1") {
        el.bidButtons.appendChild(callButton(c, `<strong>Take ${GLYPH[c.suit]}</strong><small>${SUIT_NAME[c.suit]} become trump</small>`, "bid-btn bb-call bb-take" + (isHint(c) ? " is-hint" : "")));
      } else if (c.type === "TAKE" || c.type === "CHOOSE") {
        const red = c.suit === "H" || c.suit === "D";
        const label = c.type === "TAKE" && state.phase === "BID_ROUND_1" ? `<b>${GLYPH[c.suit]}</b><span>Take ${SUIT_NAME[c.suit]}</span>` : `<b>${GLYPH[c.suit]}</b><span>${SUIT_NAME[c.suit]}</span>`;
        el.bidButtons.appendChild(callButton(c, label, "suit-btn " + (red ? "red" : "") + (isHint(c) ? " is-hint" : "")));
      } else {
        const hokumSub = state.phase === "BID_ROUND_1" ? `${GLYPH[state.exposedSuit]} is trump` : "You name trump";
        const [text, sub] = { PASS: ["Pass", ""], HOKUM: ["Hokum", hokumSub], SUN: ["☀ Sun", "No trumps · worth more"], ASHKAL: ["Ashkal", "Partner plays Sun"] }[c.type];
        el.bidButtons.appendChild(callButton(c, `<strong>${text}</strong>${sub ? `<small>${sub}</small>` : ""}`, `bid-btn bb-call bb-${c.type.toLowerCase()}` + (c.type === "PASS" ? " bid-pass" : "") + (isHint(c) ? " is-hint" : "")));
      }
    }
  }

  const setStatus = (t) => (el.status.textContent = t);

  const callPhrase = (call) => {
    const who = NAMES[call.player];
    if (call.type === "PASS") return `${who} passes.`;
    if (call.type === "TAKE") return `${who} takes ${fmtSuit(call.suit)}.`;
    if (call.type === "CHOOSE") return `${who} names ${fmtSuit(call.suit)} as trump.`;
    return `${who} calls ${{ HOKUM: "Hokum", SUN: "Sun", ASHKAL: "Ashkal" }[call.type]}.`;
  };

  async function advance() {
    const token = ++run; // only the newest loop drives the table
    while (state && token === run) {
      render();
      keep?.save();
      if (bidding()) {
        if (state.turn === "SOUTH") {
          setStatus(state.phase === "CHOOSE_TRUMP" ? "Choose the trump suit." : "Your call. Pass or bid.");
          return;
        }
        setStatus(`${NAMES[state.turn]} is deciding…`);
        await sleep(SPEED.bid);
        if (token !== run) return;
        if (!bidding() || state.turn === "SOUTH") continue;
        const call = E.chooseCall(state, state.turn);
        const before = state.handNumber;
        state = E.applyCall(state, call);
        if (state.handNumber !== before) {
          // Everyone passed twice: new deal by the next dealer
          hintCall = null;
          setStatus("Everyone passed. New deal.");
          render();
          await sleep(SPEED.note);
          if (token !== run) return;
        } else if (state.phase === "PLAY") {
          setStatus(callPhrase(call) + ` ${contractName()} it is.`);
          render();
          await sleep(SPEED.note);
          if (token !== run) return;
        }
      } else if (state.phase === "PLAY") {
        if (state.turn === "SOUTH") {
          setStatus(state.currentTrick.length === 0 ? "Your lead. Play any card." : "Your turn. Glowing cards are legal plays.");
          return;
        }
        setStatus(`${NAMES[state.turn]} is thinking…`);
        await sleep(SPEED.play);
        if (token !== run) return;
        if (state.phase !== "PLAY" || state.turn === "SOUTH") continue;
        await playCard(state.turn, E.chooseCard(state, state.turn), token);
        if (token !== run) return;
      } else {
        showHandOver();
        return;
      }
    }
  }

  function projectLines() {
    if (!state.declarationWinner) return "";
    const team = state.declarationWinner;
    const lines = [];
    for (const [seat, list] of Object.entries(state.declarations)) {
      if (E.teamOf(seat) !== team) continue;
      for (const p of list) lines.push(`${NAMES[seat]}: ${E.projectName(p, variant, state.contract)} +${E.projectPoints(p, state)}`);
    }
    return lines.join(" · ");
  }

  async function playCard(seat, card, token) {
    const before = state.completedTricks.length;
    state = E.playCard(state, seat, card);
    if (seat === "SOUTH") window.DATAnalytics?.cardPlayed();
    hintCard = null;
    const notes = state.announcements.filter((a) => !a.projects);
    if (notes.length) {
      render();
      setStatus(notes.map((a) => `${NAMES[a.player]}: ${a.text}`).join(" "));
    }
    if (state.completedTricks.length > before) {
      shownTrick = { plays: state.lastCompletedTrick, winner: state.lastTrickWinner };
      render();
      const lines = state.completedTricks.length === 1 ? projectLines() : "";
      setStatus(`${NAMES[state.lastTrickWinner]} takes the trick.` + (lines ? ` Projects: ${lines}` : ""));
      await sleep(lines ? SPEED.trickHold + SPEED.note : SPEED.trickHold);
      if (token !== run) return;
      shownTrick = null;
    }
  }

  function onCall(call) {
    if (!bidding() || state.turn !== "SOUTH") return;
    hintCall = null;
    state = E.applyCall(state, call);
    advance();
  }

  async function onPlay(card) {
    if (!(state.phase === "PLAY" && state.turn === "SOUTH") || shownTrick) return;
    if (!E.isLegal(state, "SOUTH", card)) return;
    const token = run;
    await playCard("SOUTH", card, token);
    if (token === run) advance();
  }

  function onHint() {
    if (bidding() && state.turn === "SOUTH") hintCall = E.chooseCall(state, "SOUTH");
    else if (state.phase === "PLAY" && state.turn === "SOUTH") hintCard = E.chooseCard(state, "SOUTH");
    window.DATAnalytics?.hint?.();
    render();
  }

  // ── Overlays ──────────────────────────────────────────────────────────────

  const signed = (n) => (n ? "+" + n : "0");

  function showHandOver() {
    const r = state.handResult;
    const matchDone = state.phase === "MATCH_OVER";
    const weWon = r.winner === 1;
    handsPlayed++;
    window.DATAnalytics?.roundFinish({ round_number: handsPlayed, result: weWon ? "won" : "lost" });
    if (matchDone) window.DATAnalytics?.finishMatch({ result: state.matchWinnerTeam === 1 ? "won" : "lost" });
    const takerUs = E.teamOf(r.taker) === 1;
    const takerName = takerUs ? "Us" : "Them";
    let head;
    let note = "";
    let rows;
    if (BALOOT) {
      head = r.kaboot ? (weWon ? "Kaboot! You swept every trick" : "They swept every trick (Kaboot)") : weWon ? "You won the hand!" : "They won the hand";
      if (r.khasara) note = `<p class="dlg-note moon">💥 <b>Khasara.</b> The ${contractName() === "Sun" ? "Sun" : "Hokum"} caller's team (${takerName.toLowerCase() === "us" ? "you" : "they"}) lost, so the other team takes all the points.</p>`;
      const gp = r.gamePoints || { 1: "–", 2: "–" };
      rows = [1, 2].map((t) => `<tr class="${t === 1 ? "me" : ""}"><th>${t === 1 ? "Us" : "Them"}${E.teamOf(r.taker) === t ? " (called)" : ""}</th><td>${r.cardPoints[t]}</td><td>${gp[t]}</td><td class="${r.awarded[t] ? "good" : ""}">${signed(r.awarded[t])}</td><td><strong>${state.scores[t]}</strong></td></tr>`).join("");
      var cols = "<th></th><th>Card pts</th><th>Game pts</th><th>Scored</th><th>Total</th>";
    } else {
      head = r.kaboot ? (weWon ? "Capot! You took all eight tricks" : "They took all eight tricks (Capot)") : weWon ? "You won the hand!" : "They won the hand";
      if (r.dedans) note = `<p class="dlg-note moon">💥 <b>Dedans.</b> The team that took the trump fell short, so the defenders score all 162 points plus every declaration.</p>`;
      rows = [1, 2].map((t) => `<tr class="${t === 1 ? "me" : ""}"><th>${t === 1 ? "Us" : "Them"}${E.teamOf(r.taker) === t ? " (took)" : ""}</th><td>${r.cardPoints[t] + (r.lastTrickTeam === t ? 10 : 0)}</td><td>${r.declarationPoints[t] + r.belotePoints[t] || 0}</td><td class="${r.awarded[t] ? "good" : ""}">${signed(r.awarded[t])}</td><td><strong>${state.scores[t]}</strong></td></tr>`).join("");
      var cols = "<th></th><th>Cards</th><th>Decl.</th><th>Scored</th><th>Total</th>";
    }
    const bonus = [r.declarationPoints && (r.declarationPoints[1] || r.declarationPoints[2]) ? "Projects counted for " + (r.declarationPoints[1] ? "your team" : "the opponents") + "." : "", (r.belotePoints[1] || r.belotePoints[2]) ? (BALOOT ? "Baloot (K+Q of trump) scored for " : "Belote-rebelote (K+Q of trump) scored for ") + (r.belotePoints[1] ? "your team." : "the opponents.") : ""].filter(Boolean).join(" ");
    el.overlay.hidden = false;
    el.overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
        <p class="dlg-eyebrow">Hand ${state.handNumber} · ${contractName()}${r.trump ? " " + fmtSuit(r.trump) : ""}</p>
        <h2 id="dlg-title" class="${weWon ? "good" : "bad"}">${head}</h2>
        <table class="score-table"><thead><tr>${cols}</tr></thead><tbody>${rows}</tbody></table>
        ${note}
        ${bonus ? `<p class="dlg-note">${bonus}</p>` : ""}
        <button class="dlg-btn" type="button" data-next autofocus>${matchDone ? "See final result" : "Next hand"}</button>
      </div>`;
    el.overlay.querySelector("[data-next]").addEventListener("click", () => {
      el.overlay.hidden = true;
      if (matchDone) return showMatchOver();
      state = E.nextHand(state);
      hintCard = hintCall = null;
      advance();
    });
  }

  function showMatchOver() {
    const won = state.matchWinnerTeam === 1;
    el.overlay.hidden = false;
    el.overlay.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
        <p class="dlg-eyebrow">Match complete</p>
        <h2 id="dlg-title" class="${won ? "good" : "bad"}">${won ? "You won the match! 🏆" : "The opponents won the match"}</h2>
        <p class="dlg-score">Final: <b>Us ${state.scores[1]}</b> · <b>Them ${state.scores[2]}</b></p>
        <button class="dlg-btn" type="button" data-again autofocus>Play again</button>
        <div class="dlg-promo">
          <p><strong>Like it? Get the full game.</strong> ${BALOOT ? "Arabic and English, doubling up to Gahwa, stats and trophies." : "English and French, Coinche mode, stats and trophies."}</p>
          <div class="store-row">
            <a class="store-btn" href="https://play.google.com/store/apps/details?id=${STORE[variant]}&amp;utm_source=website&amp;utm_medium=web_game&amp;utm_campaign=play_${GAME.toLowerCase()}&amp;utm_content=match_over" rel="noopener"><svg aria-hidden="true"><use href="#i-play"/></svg><span><small>Get it on</small>Google Play</span></a>
            <a class="store-btn" href="https://apps.apple.com/app/id${APPLE[variant]}?ct=web_game_match_over" rel="noopener"><svg aria-hidden="true"><use href="#i-apple"/></svg><span><small>Download on the</small>App Store</span></a>
          </div>
        </div>
      </div>`;
    el.overlay.querySelector("[data-again]").addEventListener("click", newMatch);
  }

  async function newMatch(event) {
    window.DATAnalytics?.startMatch(event);
    run++;
    el.overlay.hidden = true;
    hintCard = hintCall = null;
    shownTrick = null;
    handsPlayed = 0;
    state = E.startMatch(variant, E.SEATS[Math.floor(Math.random() * 4)]);
    advance();
  }

  $("[data-new]").addEventListener("click", newMatch);
  el.hint.addEventListener("click", onHint);
  if (keep?.resume()) advance();
  else newMatch();
}
