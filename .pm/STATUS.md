# Project Status

Last updated: 2026-12-18

## Built & Working

- **Extension core:** GeoLens Chrome MV3 extension (`v0.2.0`) works for classic GeoGuessr stats tracking (world map choropleth + games tab).
- **Academic map pipeline (`tools/academic-map/src/`):** Modular dependency-free Node ESM pipeline split into `io.mjs` (cache/rate-limiter/fetch with `429` backoff), `core.mjs` (answerline cleaning, decimal-safe sentence summarization, scoring, `warnings[]` guardrails, exports), `qbreader.mjs` (`GET /api/frequency-list` ingestion + `GET /api/query` pyramidal tossup clues), `wikidata.mjs` (Wikipedia-first canonical resolution via `pageprops=wikibase_item`, entity-kind filtering for people & broad polities/wars, restricted `P276`/`P706` fallback, Wikipedia REST 1-sentence summaries), `streetview.mjs` (concentric official Street View Metadata probing with `> 500 m` origin-drift cache invalidation), and `build.mjs` (CLI orchestrator). Emits:
  - `tools/academic-map/generated/candidates.json` (rich metadata, gitignored)
  - `tools/academic-map/generated/geoguessr-locations.json` (GeoGuessr import JSON, gitignored)
  - `tools/academic-map/generated/trivia-index.min.json` (compact extension index, auto-synced to `src/assets/academic-map/trivia-index.min.json`)
  - `tools/academic-map/generated/unresolved.json` (grouped report of `no_wikidata_match`, `no_wikipedia_link`, `skipped_person`, `skipped_broad_polity`, `no_coordinates`, `no_streetview`, and `flagged_playable`)
- **Current 300-topic QBReader History build (`tools/academic-map/input/qbreader-history.json`):**
  - `43 playable` (official Street View only), `133 skipped_broad_polity`, `76 skipped_person`, `38 no_coordinates`, `10 no_streetview`, `0 no_wikidata_match`, `0 no_wikipedia_link`, `7 flagged_playable`.
  - Playtested live in Chrome with Hybrid Mode; user satisfied with gameplay and clue flow.
- **Checks:** `npm test` (15/15 passing across `core.test.mjs`, `qbreader.test.mjs`, and `triviaMatcher.test.mjs`), `npm run typecheck` (`tsc --noEmit`, exit 0), and `npm run build` (using Node 24) all pass.
- **Trivia asset sync:** `tools/academic-map/src/build.mjs` automatically syncs `trivia-index.min.json` to `src/assets/academic-map/trivia-index.min.json` when writing to the default `--out` folder (overridable via `--sync-asset` / `--no-sync-asset`).
- **Network-based classic game & SPA detection (verified live):** `src/extension/pageHook.ts` (MV3 `MAIN`-world content script at `document_start`) wraps `window.fetch` for `/api/v3/games` and `/api/v3/games/<token>` and intercepts `history.pushState`/`replaceState`/`popstate` for SPA `url-change` events, forwarding to `src/capture/gameNetworkDetector.ts` and `src/capture/tokenDetector.ts` → `src/extension/content.ts` (with SSR initial-state sync for Round 1). Legacy DOM detectors (`finishDetector.ts`, `startDetector.ts`) have been removed.
- **Post-round & Hybrid in-round trivia panel (`RoundTriviaPanel.tsx`):**
  - **Active round (Hybrid Mode):** Starts collapsed as a spoiler-free `"Round N · Quizbowl Clue 1/K"` bar; expanding reveals progressive pyramidal clues from QBReader one by one (`Next Clue`) with title/answerline/blurb hidden.
  - **Post-guess reveal:** Auto-expands to show title, answerline, 1-sentence Wikipedia blurb, `category`/`subcategory` pills, optional `"Show Quizbowl Clues"` toggle, and Wikipedia source link. Scrollable body isolates wheel events from Street View and auto-closes when leaving `/game/<token>`.

## Known Bugs & Risks

1. **Local Node version note:** Default `/usr/local/bin/node` on this machine is `v20.8.0`, which is too old for Vite 7 (`npm run build` requires Node `20.19+` or `22.12+`; Node `v24.14.1` is available via nvm).

## Current Limitations

- **Classic games only:** The `MAIN`-world fetch hook currently matches `/api/v3/games` and `/api/v3/games/<token>` only. Duels / Battle Royale / Party / (unverified: Challenges) are not supported yet; rework deferred (see [ROADMAP.md](ROADMAP.md) P5).
- **Dataset scale:** Top 300 QBReader History answerlines yield 43 official-coverage playable locations because ~70% (`209/300`) are people (`76`) or broad polities/wars (`133`). Scaling to 100–200+ locations needs a larger QBReader pull (800–1,000), people mapping (`P19`/`P119`/`P20`/`P937`), and/or Phase B clue-anchored locationizing.
- **Camera heading & review workflow:** `heading` still defaults to `0` (north) rather than computing the compass bearing from `(drop_lat, drop_lng)` to `(true_lat, true_lng)`; no `overrides.json` yet for manually pinning/excluding `flagged_playable` items.

## Uncommitted Work

Recent commits: `97d667d` (`feat: added historical pipelines`), `2acd6ce` (`feat: added qbreader`), `8e61752` (`chore: deleted jsons`, untracked `tools/academic-map/generated/`). Currently uncommitted: Hybrid Mode UI (`RoundTriviaPanel.tsx`), scroll fix, SPA auto-close (`pageHook.ts` + `tokenDetector.ts`), QBReader pyramidal clues, Wikipedia-first canonical resolution, decimal-safe 1-sentence summaries, `flagged_playable` guardrails, and `.pm/` updates.
