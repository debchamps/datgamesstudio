# Website analytics

GA4 property: **DAT Games Web**, `562910986`, measurement ID `G-677P55P83T`.

## Reporting configuration (saved November 9, 2026)

Six event-scoped custom dimensions are registered and verified through the GA4
Data API: **Game** (`game`), **Placement** (`placement`), **Action** (`action`),
**Result** (`result`), **Store** (`store`), and **Page type** (`page_type`).
The Events report was saved with all six available in its primary dimension picker.

[Open the saved Events report](https://analytics.google.com/analytics/web/?authuser=0&hl=en-US#/a213644929p562910986/reports/explorer?r=16301580840&collectionId=games).

Examples:

| Question | Event to filter on | Breakdown |
| --- | --- | --- |
| Which games do visitors actually play? | `game_engaged` | Game; use Total users for players, Event count for engaged matches |
| Which Play buttons attract clicks? | `play_click` | Game, then Placement |
| Which areas send visitors to the stores? | `store_click` | Placement, Game, Store |
| Do visitors complete rounds and matches? | `round_finish`, `match_finish` | Game, Result |
| Are visitors using hints or restarting? | `game_control` | Game, Action |
| Which rules pages are selected? | `guide_click` | Game, Placement |

Use the dropdown beside **Event name** to switch the primary breakdown. The **+**
beside that column adds a secondary breakdown. For several dimensions at once,
use **Explore → Free form**, import the custom dimensions, and put Game and
Placement in Rows, Event name in Columns, and Event count/Total users in Values.
For the clicked button and destination, import the predefined **Link text** and
**Link URL** dimensions; these use `link_text` and `link_url` without new custom
definitions.

Filter on the relevant custom event before interpreting its dimensions. Automatic
events such as `session_start` can have `(not set)` for these fields. Store clicks
measure visits to a store, not installs. Event count is not unique-player count.

Google says custom data can take **24–48 hours** to become available in reports
after the data is sent and the definition exists:
[event-scoped dimensions](https://support.google.com/analytics/answer/14239696?hl=en).
Do not expect old unregistered parameters to backfill these reports.

## Website event definitions

`assets/analytics.js` owns the shared tracker. All existing tagged pages load it;
Do not run `tools/build_guides.py` as it stands: Baloot, Belote and Estimation were added to the
guide and play hubs by hand, and it would remove them.
Google Ads and the GA4 bootstrap remain in the page head. Custom events explicitly
target GA4 so they are not also routed to the Ads tag.

| Event | Trigger |
| --- | --- |
| `play_click` | Internal link to a browser game or the play hub |
| `guide_click` | Internal link to a rules guide or guide hub |
| `store_click` | Google Play or App Store link, including catalog links |
| `daily_click` | Internal link to The Daily Trick (`/daily/...`); Game is the destination, Placement is where it was clicked (`hero_pill`, `game_card`, `game_bar`, `under_table`, `side_panel`, `guide_hero`, `guide_sidebar`, `play_hub_card`, `hub_tile`, `other_puzzles`) |
| `site_click` | Other HTTP(S) links and section anchors |
| `site_control` | Catalog filter button |
| `game_control` | New match, play again, next round, hint, reveal trump, or menu; `felt_<id>` when a table felt is picked and `rules`, `fast_on`, `fast_off` from the table menu (`/play/table.js`) |
| `game_start` | Match initialized; Action distinguishes `auto_start`, `new_match`, `play_again`, `resume` (a saved match carried on after a reload or on a later visit) and `deal` (today's deal) |
| `game_engaged` | First successful human card play in each match |
| `round_finish` | Round/deal/hand result is shown; includes `round_number` and Result |
| `match_finish` | Final round completes, even if the visitor never opens the final result screen |
| `match_restart` | An engaged, unfinished match is replaced by a new match |
| `deal_finish` | Today's deal played to the end, first time only. Result is `beat`, `level` or `lost` against the house; Action is `friend` when it came from a shared link with a score, else `own`. Deals send no `round_finish` or `match_finish` |
| `deal_share` | A deal result was shared; Action is `native` (phone share sheet) or `copy`. Visits from these links arrive with `utm_campaign=todays_deal` |
| `goal_done` | One of the three goals of the day was reached; Action is `deal`, `trick` or `round`. Each once a day per browser |
| `day_stamped` | All three goals done; `streak` is the number of days in a row (custom metric not registered) |
| `passport_stamp` | First match won at a table, or first time the house is beaten there; Game names the table |
| `guide_try` | The three playable tricks at the top of a rules guide (`/play/try.js`); Action is `start` (first card) or `complete` (with `tricks_won`), Game is the guide's game. Its "Play now" button reports `play_click` with Placement `guide_try` |
| `install_prompt` | An app offer on a game page (`/assets/stores.js`); Action is `shown` or `dismiss`, Placement names the moment (below), Store is `google_play`, `app_store`, `home_screen` or `qr`. Its buttons report `store_click` with the same Placement |

`game_start` includes automatically dealt games, so use **game_engaged** to answer
which games people actually play. Engagement resets on every match. Results are
deduplicated; opening the final result screen does not count completion again.
Bray reuses the Hearts module and is attributed to **bray**, using its page URL.

Every custom event includes `game`, `page_type`, and `page_path`. Link events also
include Placement, Link text, and Link URL. Game identifiers are consistent slugs
such as `twenty-nine`, `card-adda`, and `snake-uncoil`; catalog store links use
`all_games`. A navigation link to the play/rules hub uses `hub`.

Placement comes from the actual page region, rather than campaign query strings:
`hero`, `home_hand` (a call made on the homepage hand), `header`, `footer`, `game_card`, `play_hub_card`,
`guide_sidebar`, `guide_hero`, `guide_try`, `guide_download`, `related_guides`,
`game_table`, `game_overlay`, or a containing section ID. An explicit
`data-placement` attribute can override region inference.

Round results describe making/missing the contract or winning the hand. Hearts
and Bray use `clean` for nonpositive round scores and `points_taken` otherwise.
Match Result is `won` or `lost`, following the existing game UI's tie behavior.
Match summaries also send numeric `cards_played` and `rounds_completed` parameters.
Those numbers are available in raw event inspection; custom metrics for summing
them have not been registered. Standard report event counts already measure rounds
and matches directly.

The tracker sends no card identities, bids, invite codes, or form contents.
Custom Link URL drops query strings. Existing automatic GA4 collection is separate.
This is section/button tracking, not a pixel heatmap or session recording.

## Regional recommendations (November 27, 2026)

The homepage and play hub emit `recommendation_view` once the final featured set
is visible. It uses Game `all_games`, and Placement `hero_featured` or `play_hub`.
`recommendation_lookup` records an attempted lookup's Result: `success`, `late`,
`timeout` or `unavailable`. Cached and local-preview visits do not perform a lookup.

Recommendation parameters are `recommendation_region` (the editorial profile),
`recommendation_source` (`ip`, `cache`, `locale`, `default`, `disabled`),
`recommendation_set` (three pipe-separated game slugs), and
`recommendation_version` (`regional-v2` since Egypt got its own profile, December 24, 2026). Country codes and IP addresses are not
added as custom recommendation parameters. Existing GA4 automatic collection is
separate from these custom fields.

`play_click` from the homepage or play hub also reports
`recommendation_position`: 1–3 within the featured set, or 0 for another game.
The selected destination and context are saved in tab session storage. On that
destination's game page only, an entry less than 30 minutes old contributes the
same context and `entry_placement` to gameplay events, including `game_engaged`,
`round_finish` and `match_finish`. Context from another game, invalid data and
expired entries are ignored. A fresh homepage/hub visit clears previous click
attribution. Storage denial never prevents play or basic analytics.

Register the four recommendation parameters, `recommendation_position`, and
`entry_placement` as event-scoped custom dimensions before using them in standard
GA4 reports. These definitions have **not** been created in the live property by
this implementation. Existing Game and Placement dimensions continue to work.
Use unique visitors with `game_engaged` divided by visitors with
`recommendation_view` for the play funnel; `game_start` includes automatic deals.
The attribution describes the entry into a game, not proof of an install.

Implementation and operations: [regional recommendations](regional-recommendations.md).

## Install attribution (December 24, 2026)

`assets/stores.js` tags store links when they are clicked:

- **Google Play:** the link's `utm_*` values are copied into `referrer`, the only parameter Play
  hands to the installed app. Installs then appear in each app's own GA4 property with first-user
  source `website`. Before this date they could not, so do not read earlier zeros as "no installs".
- **App Store:** a campaign (`ct`) counts only with the account's provider token (`pt`). Create any
  campaign link in App Store Connect > Analytics > Campaigns, then paste the number after `pt=`
  into `APPLE_PROVIDER_TOKEN`. Until then iPhone installs from the site are not credited.

## Pages in other languages (December 24, 2026)

`/fa/hokm/`, `/ar/estimation/`, `/bn/twenty-nine/`, `/hi/callbreak/` and `/ne/callbreak/` report the
same events as the English table, with the same Game and Page type `game`; split them by
`page_path`. Their Google Play links carry `utm_term` with the language code, and App Store links
have it in the campaign name.

## Verification and release

Tracking changes are local until the website repository is published. No commit
or push was made as part of this change. The GA4 reporting configuration above is
already live. The pre-existing `app-ads.txt` edit is unrelated to this work.

```sh
npm ci --registry=https://registry.npmjs.org
npm test
git diff --check
```

Tests capture gtag calls without network access and execute the actual game modules
in a DOM through a complete match for all eight browser games. They check game
attribution, actual engagement, round/match completion, controls, duplicate
suppression, guide/sidebar placement, store links, and local-preview suppression.
Node 22.13+ is required; Node's VM module API currently prints an experimental warning.
The site itself remains static and has no production npm dependency.

Both Google tag configurations and custom events are suppressed on localhost,
127.0.0.1, IPv6 loopback, and file previews. Verification does not add synthetic
players to the live property. After publishing, check Realtime with a real visit,
then check the detailed reports once GA4 has processed new traffic.

## Snake Uncoil (puzzle) events

`/play/snake-uncoil/` is a puzzle, not a match of rounds, so it reports through
`platform-site.js` with a `level_number` parameter instead of round results:

| Event | Trigger |
| --- | --- |
| `game_start` | A level loads; Action is `auto_start`, `next_level`, `play_again`, `select` or `restart` |
| `game_engaged` | First snake released on that level attempt |
| `match_finish` | Level cleared; Result is `stars_1` to `stars_3`, plus `moves` |
| `match_restart` | An engaged, unfinished level is replaced |
| `game_control` | `hint` (from the shared click tracker), `restart`, `levels`, `sound_on`, `sound_off` |

`level_number` is not registered as a custom dimension yet; register it (event
scope) before expecting it in standard reports.

## The Daily Trick (`/daily/`)

Emitted by `daily/daily.js`; Game is the page slug (`twenty-nine`), Page type is `daily` or `daily_hub`.

| Event | Trigger | Useful fields |
| --- | --- | --- |
| `puzzle_view` | A puzzle page loaded | Result `new` / `solved_before`, `puzzle_number`, `stars`, `is_today` |
| `puzzle_start` | First card played on a puzzle | `puzzle_number`, `is_today` |
| `puzzle_fail` | A wrong line played out | Result `first_miss` / `repeat_miss`, `attempt` |
| `puzzle_restart` | "Start over" tapped | |
| `puzzle_hint` | "Show me the first card" used | |
| `puzzle_solve` | Puzzle solved | Result `first_try` / `second_try` / `later_try` / `hinted`, `stars`, `attempts`, `first_solve` |
| `puzzle_share` | Share used | Action `native` / `copy` / `whatsapp` |
| `store_click` | Store button on a puzzle page | Placement `daily_result` (after solving) or `daily_side` (side panel) |
| `play_click` | "Play a full match" link | Placement `daily_result` |

Funnel: `puzzle_view` → `puzzle_start` → `puzzle_solve` → `store_click` with Placement
`daily_result`. Events use the already-registered Game, Placement, Action, Result and Page
type dimensions. To break down by the numeric fields too, register these event-scoped custom
dimensions in GA4 (Admin → Custom definitions): `puzzle_number`, `stars`, `attempts`,
`attempt`, `first_solve`, `is_today`.

Share link visits arrive as sessions with `utm_source=whatsapp|share` and
`utm_campaign=daily_trick`; Play Store installs carry `utm_campaign=daily_<game>`.

## Platform-aware store links (`/assets/stores.js`)

Loaded right after `analytics.js` on every page. It sets `data-platform` on
`<html>` (`android`, `ios` or `desktop`) and hides the other platform's store
links: Android hides App Store links and "iPhone coming soon" placeholders, iOS
hides Google Play links. Add `data-any-platform` to a link that must always show.

On `/play/<game>/` pages the app is offered inside the result card (placed there by
`/play/table.js`): a store button on phones, a QR code on computers. Links come from the
page's own store buttons, the reason from `data-reason` on `.side-promo`. Until 24 December
2026 this was a bottom sheet after the first round (`post_game`, Placement `install_prompt`).

| Placement and `utm_content` (`ct=web_...` on iPhone) | When |
| --- | --- |
| `offer_second_result` | Second round result of a visit |
| `offer_return` | First round result of someone who has played on another day |
| `offer_match_win`, `offer_match_end` | Every finished match |
| `offer_deal` | The result of today's deal |
| `offer_qr` | A phone that opened the game from a desktop page's QR code |

The two round offers show at most once per session and are snoozed 7 days after "Not now"
and 30 days after a store click. iPhone games without an iPhone app suggest Add to Home
Screen. QR visits arrive with `utm_source=qr`; `swift tools/build_qr.swift` rebuilds the
codes in `/play/qr/` and must be run when a browser game is added.
