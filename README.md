# DAT Games Studio

Static GitHub Pages site for [datgamesstudio.com](https://www.datgamesstudio.com/).

The site contains:

- A migrated and redesigned DAT Games Studio landing page.
- A privacy policy page for the mobile game catalog.
- `app-ads.txt` for advertising network verification.

Analytics events, reporting setup, and local verification are documented in
[docs/analytics.md](docs/analytics.md).

The homepage features three browser games selected automatically by approximate
IP country, with working static and language fallbacks. Configuration, mobile
behaviour, tests and the optional country Worker are documented in
[docs/regional-recommendations.md](docs/regional-recommendations.md).

## Returning players

`assets/player.js` keeps matches in progress, results and an optional name in the
visitor's browser. Nothing is sent to a server. The homepage and `/play/` show
"Continue", and `/you/` shows and erases everything stored. When a game's `state`
changes shape, raise `version` in that game's `DATPlayer.table()` call so old saves
are dropped instead of breaking the table.

## Every day: today's deal, goals, stamps

- `play/deal.js` picks one deal per date (Callbreak, Hokm, 29, Estimation) and plays it out with
  the game's own computer players; that score is "the house". The rules of each game's deal are in
  `play/<game>/deal.js`. Any change to a game's `engine.js` bots or to these files changes the
  cards or the house score of past and future dates, including links already shared.
- `assets/today.js` draws the three goals, the stamped days and the passport wherever a page has
  `data-today` or `data-passport`. The counting is in `assets/player.js`.
- `tests/today.test.cjs` plays the deals to the end in all four games.

## Browser card tables

`play/table.js` and `play/table.css` are shared by all card games: the bar and its menu,
the two-row hand on phones, the table height, and the result card with the app offer.
A new game needs the same markup (`.game-bar`, `.table`, `.hand`, `[data-overlay]`), a
`data-reason` on `.side-promo`, and a QR code from `swift tools/build_qr.swift`.
`tests/table.test.cjs` checks every game page.

`play/trick.js` draws the cards in the middle for every trick game. It measures the seats and the
status line and sizes the four cards to fit between them, so never give `.trick-slot` a fixed
place or size. Its animations copy the apps' times and curves: a card flies from its seat and turns
over, the winning card is raised in the light, and the trick slides together and goes to the winner.
Add `?fast` to a game's address to skip them.

`play/moments.js` plays the apps' special moments: signs (hearts or spades broken, the trump, a pair,
double), badges at a seat, the Queen of Spades, coins for a trick's points, and the big celebrations.
The big ones are drawn on a canvas by `play/scenes.js`, which loads at the visitor's first touch.
`await moments.play("sweep", …)` ends when the scene is over; a tap or key ends it sooner. Nothing plays
with `?fast`, with reduced motion, or before the first touch. The words on them are translated like any
others, so new ones need lines in `tools/languages/`.

## Homepage hand

`assets/home-hand.js` deals today's hand on the homepage. The call made there goes to the table as
`/play/<game>/?deal=today&call=4`; `play/deal.js` ignores any call the rules do not allow.

## Game pages in other languages

`/fa/hokm/`, `/ar/estimation/`, `/bn/twenty-nine/`, `/hi/callbreak/` and `/ne/callbreak/` are written by
`python3 tools/build_languages.py`; do not edit them by hand. The wording is in `tools/languages/`.
Run it again after changing one of those four English game pages or any text at their tables.
`--check` fails when a page is out of date or a word has no translation.

## Playable rules pages

`play/try.js` puts three tricks at the top of each rules guide, played with the game's own engine.
The hand for each game is a seed in `play/try-hands.js`. After changing an engine or its computer
players, run `node --no-warnings tools/find_try_hands.mjs` to pick hands that still show both rules.

`tests/reach.test.cjs` covers all three.

## Daily Trick upkeep

`.github/workflows/daily-runway.yml` checks every Monday, and fails (GitHub emails
the owner) when puzzle pages have under 30 days left or link-preview images under 7.
Refill the images on a Mac with Chrome:

```bash
python3 tools/render_daily_images.py --from 83 --to 130
python3 tools/build_daily.py
```

Puzzles are exported up to #180 (May 15, 2027). After that, export more first.
