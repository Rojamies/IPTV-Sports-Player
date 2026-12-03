# Decisions and findings

## Confirmed (Phase 0, tested against the provider on 2026-12-02)
- Xtream Codes API; login works; 2 max connections; EPG available from the same login.
- Provider is HTTPS and sends `Access-Control-Allow-Origin: *` on API, playlists and segments.
- Live streams are available as `.ts` and `.m3u8`. Tested linear channels (ESPN, ESPN2) are H.264 + AAC (ESPN also has AC-3).
- ~41k live channels; ~6.3k have names like `PREFIX NN: Team A vs. Team B @ 2 Dec 06:00 PM ET`.
- Event channels only stream during their time slot (confirmed by owner).
- Playback via hls.js works in Chrome on the owner's Android phone (Phase 0b test page).

## Decisions
- **Architecture: static PWA, no backend** (Option A). Credentials are typed into the app once and kept in that
  browser's localStorage only. Nothing secret is in the repo. `xtream.env` and `reports/` are git-ignored.
- Plain JavaScript, no build step (same style as Sports Calendar). hls.js loaded from jsDelivr (vendor later if needed).
- Schedules/scores: ESPN public scoreboard feed (unofficial). Favorites seeded from Sports Calendar, keyed by league + team id.
- Fallback: Android APK (ExoPlayer) if the PWA proves unreliable.

## Matching and ranking
- Event channels: parse teams + ET start time from the name; both teams must match; time within 90 min = Confirmed,
  within 5 h or missing = Probable, teams partial = Probable. Linear: national network named by ESPN = Unverified.
- Rank: confidence tier, main before alternate, on-device reliability (worked/failed), quality. No viewing-history personalization.
- Reliability is learned only from real playback on this device. No background probing (2-connection limit).

## Added after first release
- **Guide (EPG) check for linear channels:** when a game's detail opens, up to 12 candidate network channels are checked with
  `get_short_epg` (API calls only, no stream connections). A guide listing naming both teams = Confirmed; a different
  program = Unverified with the program shown. Needs Xtream mode.
- **Editable favorites:** star toggle next to each team in game detail; stored on the device; reset button in settings.
- **Local affiliates are user-configured** (`keyword=network`, default `wsoc=abc`). The provider has no city-named locals
  (confirmed by catalog scan: only single channels like "US: WSOC Charlotte"), so the old "ABC NY"-style guess was removed.
- **M3U fallback:** paste a playlist URL in settings. A standard `get.php?username=&password=` link is converted to full
  Xtream mode; any other playlist works for playback with no guide checks. `.ts` live URLs are rewritten to `.m3u8`.
  (Unverified: whether a given provider's playlist host allows browser CORS.)
- Provider naming formats handled: `PREFIX NN: Sport - Team A at Team B (Network) @ time`, `US: CBS East`, `US: CBS 4K UHD (Event Only)`.

## Added in build 2026-12-02.5
- **Team-name channels** (categories like "USA | NBA Teams": `US: NBA CHARLOTTE HORNETS FHD`, `NHL: Buffalo Sabres`, `NFL Teams: CBS Panthers (WBTV)…`).
  Matched by league + team name/nickname. Tier 1.5 (above locals) when no national network channel exists for the game,
  0.75 (below it) when one does. They are included in the guide check, so a guide listing can still make them Confirmed.
- **Game list order:** live/upcoming/final, then favorites, then games on a national network (ESPN, ABC, CBS, TNT, ...), then start time.
- **Default locals** `wsoc=abc, wbtv=cbs, wcnc=nbc, wjzy=fox` (all four stations exist in the provider catalog).
- **M3U check (real provider):** `get.php?...&type=m3u_plus` allows browser CORS and parses correctly, but is ~380 MB / 1.5M entries
  (includes VOD and series). So the app converts a get.php link into Xtream mode instead of downloading it. Pasting any other large playlist will not work on a phone.

## Not built yet / assumptions
- Provider's `.ts`-only channels (no `.m3u8`) cannot play in the browser.
- Orientation restore on fullscreen exit relies on `screen.orientation.unlock()` (works on the owner's phone).
