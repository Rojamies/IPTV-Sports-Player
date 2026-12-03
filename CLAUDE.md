# CLAUDE.md — Sports IPTV App

## 1. Project Overview

Build a personal-use, mobile-first IPTV application focused on live sports.

The app should organize the viewing experience around sporting events rather than traditional television channels.

**Primary goal: "What's on now, and where can I watch it?"**

Users should be able to:
- Discover live and upcoming sporting events.
- Select a game and see available IPTV broadcasts.
- Choose a broadcast and watch it.
- Quickly switch between games.

This project uses an existing IPTV subscription. It is not intended to distribute or resell streaming content.

## 2. Development Principles

- Prioritize reliability, usability, and mobile compatibility.
- Keep the architecture practical and affordable for a personal project.
- Avoid unnecessary dependencies, abstractions, and enterprise-level complexity.
- Inspect existing code before making changes.
- Do not rewrite working code unnecessarily.
- Break large tasks into manageable steps.
- Explain significant technical decisions before implementing them.
- Test changes and update documentation when appropriate.
- Clearly distinguish confirmed facts from assumptions.
- Do not invent provider capabilities, APIs, or data sources.

Use Sonnet for routine development. Reserve more capable models for difficult architectural or debugging problems when needed.

## 3. Product Requirements

### Game Discovery
- Prioritize live games, upcoming games, and recently watched events.
- Organize the primary experience around games, not channels.
- Keep traditional channel browsing available as a secondary feature.

### Game Details
Display teams, sport, competition, event status, and reliable score information when available.

Support two broadcast types:
- **Linear:** Match games through EPG/program-guide information.
- **Event-specific:** Identify games through channel names, categories, and provider metadata.

Deduplicate matching broadcasts.

Initially show the three best recommendations, with a Show All option.

Rank broadcasts using objective criteria:
1. Confidence that the channel carries the event.
2. Main broadcast versus alternate coverage.
3. Verified stream reliability.
4. Resolution and quality when known.

Do not personalize channel rankings using viewing history. Distinguish confirmed, probable, and unverified matches.

### Video Player
- Mobile-first, with portrait and landscape support.
- Minimal controls and temporary game/channel information.
- Full-screen automatically rotates to landscape.
- Exiting full-screen restores the previous orientation.
- Provide Quick Switch, reconnect, and alternate-broadcast access.
- Only implement quality/audio controls when supported by the provider.
- Do not assume DVR, pause, rewind, or catch-up support.

### Quick Switch
Quick Switch is a core feature.

Open it through both:
- A visible player button.
- A swipe-up gesture from the bottom of the player.

Both open the same drawer.

Show the current game, approximately five or six recently watched games, scores/status when available, and each game's last-selected channel.

When switching games:
- Reopen the last-selected broadcast when possible.
- If unavailable or expired, show available broadcasts.
- If no broadcast was selected, open game details.

Switch streams rather than maintaining multiple simultaneous streams. Do not promise exact video-position resumption.

## 4. Technical Requirements

Investigate IPTV compatibility before selecting the final architecture.

Potential integration methods include:
- M3U playlists.
- Xtream Codes API.
- XMLTV EPG.
- Provider-specific APIs.

Verify actual provider capabilities rather than making assumptions.

Investigate:
- Stream formats, including HLS.
- Video/audio codecs and DRM.
- Authentication and expiring URLs.
- Android and iOS playback compatibility.
- Sports schedule and live-score data sources.
- Hosting and deployment costs.

Reliable playback is more important than choosing the easiest framework. A PWA is an option, not a requirement.

Use reliable sports-data sources for scores and game status. Do not rely exclusively on EPG data.

## 5. Security

- Never commit IPTV credentials or private playlist URLs.
- Never expose authentication tokens or secrets in public frontend code.
- Use environment variables or an appropriate secure configuration system.
- Keep credentials out of logs.
- Do not attempt to bypass provider authentication or DRM.

## 6. Testing

Test incrementally, including:
- Playlist and EPG parsing.
- Successful and failed stream playback.
- Expired URLs and authentication failures.
- Live, upcoming, and completed games.
- Broadcast matching and deduplication.
- Full-screen orientation.
- Quick Switch button and swipe gesture.
- Switching and returning to previously watched games.
- Actual playback on target mobile devices.

Browser simulation alone is insufficient to establish mobile IPTV compatibility.

## 7. Development Roadmap

1. **Discovery:** Investigate IPTV provider, playlist, EPG, playback, and sports-data options.
2. **Architecture:** Select framework, player, backend, and hosting.
3. **Foundation:** Build application shell and navigation.
4. **Sports Discovery:** Implement schedules, game details, and broadcast matching.
5. **Playback:** Implement IPTV integration and player.
6. **Quick Switch:** Implement recent games and stream switching.
7. **Deployment:** Configure hosting and test on actual devices.
8. **Refinement:** Improve reliability and add features as needed.

## 8. Immediate Task

Begin with technical discovery, not implementation.

First:
1. Review the project requirements.
2. Ask which IPTV provider I use and what integration methods it offers.
3. Identify what sample playlist and EPG information is needed.
4. Investigate mobile playback compatibility.
5. Recommend an affordable technology stack.
6. Present an implementation plan.

Do not begin building the entire application until we agree on the technical approach.

Keep important product and architecture decisions documented in the project rather than relying on conversation history.