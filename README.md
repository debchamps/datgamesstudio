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

## Browser card tables

`play/table.js` and `play/table.css` are shared by all card games: the bar and its menu,
the two-row hand on phones, the table height, and the result card with the app offer.
A new game needs the same markup (`.game-bar`, `.table`, `.hand`, `[data-overlay]`), a
`data-reason` on `.side-promo`, and a QR code from `swift tools/build_qr.swift`.
`tests/table.test.cjs` checks every game page.

## Daily Trick upkeep

`.github/workflows/daily-runway.yml` checks every Monday, and fails (GitHub emails
the owner) when puzzle pages have under 30 days left or link-preview images under 7.
Refill the images on a Mac with Chrome:

```bash
python3 tools/render_daily_images.py --from 83 --to 130
python3 tools/build_daily.py
```

Puzzles are exported up to #180 (May 15, 2027). After that, export more first.
