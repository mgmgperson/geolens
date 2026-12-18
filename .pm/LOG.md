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
