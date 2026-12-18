# Session Log

## 2026-12-17
- Picked the project back up and audited the working tree.
- **Findings:**
  - The `tools/academic-map/` pipeline is built and working for a 5-topic seed (`topics.csv`), generating `candidates.json`, `geoguessr-locations.json`, and `trivia-index.min.json`.
  - A basic post-round trivia panel (`RoundTriviaPanel.tsx`) and matching flow (`content.ts` → `currentRoundResult.ts` → `triviaMatcher.ts` → `triviaBus.ts`) already exist in uncommitted changes, though live behavior in GeoGuessr is unverified.
  - `npm test` (7/7) and `npm run typecheck` pass.
  - **Bug found:** `src/assets/academic-map/trivia-index.min.json` is stale vs `tools/academic-map/generated/trivia-index.min.json` (`battle_of_hastings` and `peace_of_westphalia` still hold photosphere `panoId`s while the generated files use official panos).
  - **Suspicion flagged:** GeoGuessr `/api/v3/games/<token>` may hex-encode `panoId` (unverified).
  - None of the academic-map work has been committed yet.
- **Actions:** Created [AGENTS.md](../AGENTS.md), [CLAUDE.md](../CLAUDE.md), and `.pm/` project-memory files (`STATUS.md`, `ROADMAP.md`, `OPEN_QUESTIONS.md`, `DECISIONS.md`, `VISION.md`, `LOG.md`). Docs-only handoff; no code or asset files modified.
- **Next:** [ROADMAP.md](ROADMAP.md) P0 (commit baseline, sync `trivia-index.min.json` into `src/assets/academic-map/` and automate sync in `build.mjs`) and P1 (live test on classic GeoGuessr + verify `panoId` format).

## 2026-12-17 (Asset Sync Fix)
- Updated [tools/academic-map/src/build.mjs](../tools/academic-map/src/build.mjs) to automatically sync `trivia-index.min.json` to `src/assets/academic-map/trivia-index.min.json` when using the default `--out` folder (with `--sync-asset` / `--no-sync-asset` overrides), and updated [tools/academic-map/README.md](../tools/academic-map/README.md).
- Re-ran `npm run academic:build -- --input tools/academic-map/input/topics.csv --official-only` (5 reused, 0 refreshed) and `npm run build` (using Node `v24.14.1` via nvm since default `/usr/local/bin/node` is `v20.8.0`).
- Verified all three copies of `trivia-index.min.json` (`generated/`, `src/assets/`, `build/assets/`) are byte-for-byte identical, `npm test` (7/7), and `npm run typecheck` pass.
- **Next:** Commit the baseline work (remaining P0 item), then move to P1 (reload extension in Chrome, import `geoguessr-locations.json`, and live-test all 5 rounds + check `panoId` format).

## 2026-12-17 (MAIN-World Fetch Interceptor)
- User tested the 5-location map live: confirmed GeoGuessr's native Map Maker Trivia field does NOT export in JSON, and confirmed GeoGuessr's redesigned classic results UI broke the old `result-layout_root__` DOM detector (breaking both game saving and the trivia panel).
- Added standalone `MAIN`-world fetch interceptor [src/extension/pageHook.ts](../src/extension/pageHook.ts) and bridge [src/capture/gameNetworkDetector.ts](../src/capture/gameNetworkDetector.ts), wired into [manifest.json](../manifest.json), [vite.config.ts](../vite.config.ts), and [src/extension/content.ts](../src/extension/content.ts).
- Added `decodePanoId` (handles hex-encoded GeoGuessr `panoId`s) and `isRoundResultState` in [src/capture/currentRoundResult.ts](../src/capture/currentRoundResult.ts), plus optional `prefetchedRaw` in [src/capture/importFinishedGame.ts](../src/capture/importFinishedGame.ts) to avoid duplicate API fetches.
- Added unit tests in [tools/academic-map/test/triviaMatcher.test.mjs](../tools/academic-map/test/triviaMatcher.test.mjs). Verified `npm run build` (Node 24; `build/pageHook.js` 0.90 kB + `build/content.js` 286.92 kB), `npm run typecheck`, and `npm test` (8/8 passing).
- **Next:** Reload GeoLens in `chrome://extensions` and play a classic game to verify both stats import and `RoundTriviaPanel` live.

## 2026-12-18 (Live Verification & Cleanup)
- User verified live in Chrome: both classic game stats saving and `RoundTriviaPanel` popups work via the `MAIN`-world fetch interceptor.
- Cleaned up [RoundTriviaPanel.tsx](../src/extension/ui/trivia/RoundTriviaPanel.tsx) to show only `category` and `subcategory` pills (removed approximation and match-distance pills).
- Removed unused legacy DOM detectors `src/capture/finishDetector.ts` and `src/capture/startDetector.ts` and updated [AGENTS.md](../AGENTS.md).
- Verified `Static Street View Metadata` is a $0 SKU and confirmed QBReader provides `GET https://www.qbreader.org/api/frequency-list` (documented in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md)).
- Verified `npm run build` (Node 24), `npm run typecheck`, and `npm test` (8/8 passing).
- **Next:** Modularize `tools/academic-map/src/` and build the QBReader ingestion + Wikipedia summary + entity-type filtering pipeline toward the ~100-location History MVP ([ROADMAP.md](ROADMAP.md) P2/P4).

## 2026-12-18 (Modular Pipeline & QBReader Ingestion)
- Added `tools/academic-map/generated` and `.env.*` to [.gitignore](../.gitignore).
- Modularized `tools/academic-map/src/` into focused ESM modules: `io.mjs` (rate limiter, disk cache, fetch, `.env`), `core.mjs` (`cleanQuizbowlAnswerline`, `summarizeExtract`, `resolveCandidateStatus`, `exportUnresolvedReport`), `wikidata.mjs` (Wikidata resolution, human & broad-polity skipping, Wikipedia REST summary blurbs), `streetview.mjs` (ring prober), `qbreader.mjs` (`npm run academic:qbreader` CLI + deduplication), and slimmed `build.mjs`.
- Smoke-tested `npm run academic:qbreader -- --category History --limit 25` live against `qbreader.org/api/frequency-list` (discovered QBReader returns `{ frequencyList: [{ count, answer, ... }] }` and top History rows include countries/empires, so added `broad_polity` filtering alongside `person`).
- Added [qbreader.test.mjs](../tools/academic-map/test/qbreader.test.mjs); verified `npm test` (12/12 passing) and `npm run typecheck`.
- **Next:** Run a larger QBReader History pull (e.g., `--limit 300`), run `academic:build -- --official-only`, inspect `unresolved.json` & `candidates.json`, and curate the ~100-location History MVP.

## 2026-12-18 (Hybrid Mode Phase A + Wikidata Filtering + Rate-Limit Retry)
- Fixed Wikidata `429` throttling in [io.mjs](../tools/academic-map/src/io.mjs) (Wikimedia-compliant `User-Agent`, `429`/`502–504` `Retry-After` + exponential backoff) and slowed `wikiRateLimiter` to `500 ms`.
- Tightened [wikidata.mjs](../tools/academic-map/src/wikidata.mjs): expanded `BROAD_POLITY_QIDS` (continents, US states, Canadian provinces, Italian regions, 1st-level admin divisions), skipped broad multi-theater wars/famines (`Q198`, `Q168247`, `Q180684` unless also a specific battle/siege/treaty), rejected broad-polity `P276` coordinate fallbacks, and added History-aware search result ranking (avoids `Jamestown, ND` beating `Jamestown, Virginia`).
- Added `splitTossupIntoClues` in [core.mjs](../tools/academic-map/src/core.mjs) and `fetchQbreaderCluesForTopic` (`GET /api/query`, cached under `cache/qbreader/clues/`) in [qbreader.mjs](../tools/academic-map/src/qbreader.mjs), wired into [build.mjs](../tools/academic-map/src/build.mjs) for playable locations.
- Implemented **Hybrid Mode** in [currentRoundResult.ts](../src/capture/currentRoundResult.ts), [triviaBus.ts](../src/extension/trivia/triviaBus.ts), [content.ts](../src/extension/content.ts), [RoundTriviaPanel.tsx](../src/extension/ui/trivia/RoundTriviaPanel.tsx), and [styles/index.ts](../src/extension/ui/styles/index.ts): starts collapsed during active rounds with spoiler-free progressive QBReader clues, auto-expands into Reveal Mode after guessing.
- Verified `npm test` (14/14 passing), `npm run typecheck`, and `npm run build` (Node 24).
- **Next:** Re-run `academic:build -- --input tools/academic-map/input/qbreader-history.json --official-only --refresh` (uses Wikidata/Street View caches + fetches QBReader clues for playable sites), rebuild extension with Node 24, re-import `geoguessr-locations.json`, and playtest Hybrid Mode live!

## 2026-12-18 (Round 1 SSR Sync & Trivia Panel Scroll Fix)
- Fixed Round 1 SSR initial state sync in [content.ts](../src/extension/content.ts) (fetches `/api/v3/games/<token>` once on boot/SPA nav when no network event has fired yet).
- Fixed `RoundTriviaPanel` scrolling in [styles/index.ts](../src/extension/ui/styles/index.ts) (`display: flex; flexDirection: column` on `triviaPanel`, `flex: 1; minHeight: 0; overflowY: auto; overscrollBehavior: contain` on `triviaBody`) and stopped wheel event bubbling into Street View in [RoundTriviaPanel.tsx](../src/extension/ui/trivia/RoundTriviaPanel.tsx), plus auto-scroll to new clues on `Next Clue`.
- Recorded People (`P19`/`P119`), Broad Polities/Wars, and Multi-Location Sub-Clues in [ROADMAP.md](ROADMAP.md) Phase B.
- Fixed Wikipedia extract sentence-splitting cutoff (decimals/parentheses like `5 kilometres (3.1 mi)`) in [core.mjs](../tools/academic-map/src/core.mjs) and capped substantial first sentences at 1 sentence.
- Switched entity resolution in [wikidata.mjs](../tools/academic-map/src/wikidata.mjs) to **Wikipedia-first canonical title/redirect lookup** (`pageprops=wikibase_item`) → category-scoped Wikipedia search → Wikidata fallback, fixing `Philadelphia` → Amman, `Cherokee` → Cherokee, IA, and `Mecca` → Mecca, CA.
- Added origin-drift invalidation (> 500 m) in [streetview.mjs](../tools/academic-map/src/streetview.mjs) so fixed coordinates automatically refresh stale cached Street View panos.
- Added 1k+ scale guardrails: restricted `P276`/`P706` fallbacks to dated/event-like entities, expanded polity/family/ethnic-group filtering in [wikidata.mjs](../tools/academic-map/src/wikidata.mjs), and added `collectCandidateWarnings` (`title_mismatch`, `indirect_coord`, `clue_answer_mismatch`) + `flagged_playable` reporting in `unresolved.json` ([core.mjs](../tools/academic-map/src/core.mjs), [qbreader.mjs](../tools/academic-map/src/qbreader.mjs)). Verified `npm test` (15/15 passing).
- Fixed trivia popup not auto-closing on SPA navigation away from `/game/<token>`: moved `history.pushState`/`replaceState` interception into `MAIN`-world [pageHook.ts](../src/extension/pageHook.ts) and bridged `url-change` messages to [tokenDetector.ts](../src/capture/tokenDetector.ts). Rebuilt with Node 24; verified `npm run typecheck` and `npm test` (15/15).
