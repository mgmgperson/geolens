# GeoLens — Agent Handoff & Repo Guide

GeoLens is a Chrome MV3 extension (React 19 + d3 + IndexedDB via `idb`, built with Vite) that adds a stats overlay—world map choropleth and past-games breakdown—for classic GeoGuessr games. Inside this repo is an in-progress sub-project: an **Academic / Quizbowl History Map** pipeline and post-round trivia overlay that resolves quizbowl-style answerlines to playable Street View coordinates (via Wikidata + Google Street View Metadata) and surfaces round context in-game after a guess.

## Session Protocol

1. **At the start of every session**, read [.pm/STATUS.md](.pm/STATUS.md) and then [.pm/ROADMAP.md](.pm/ROADMAP.md). Check [.pm/OPEN_QUESTIONS.md](.pm/OPEN_QUESTIONS.md) and [.pm/DECISIONS.md](.pm/DECISIONS.md) as needed.
2. **Note on `.pm/VISION.md`:** [.pm/VISION.md](.pm/VISION.md) preserves the original handoff brief verbatim; [.pm/STATUS.md](.pm/STATUS.md) and [.pm/DECISIONS.md](.pm/DECISIONS.md) supersede it wherever they conflict.
3. **At the end of every session** (before finishing):
   - Update [.pm/STATUS.md](.pm/STATUS.md) with current state, bugs, and verification results.
   - Tick completed checkboxes in [.pm/ROADMAP.md](.pm/ROADMAP.md).
   - Append a dated entry to [.pm/LOG.md](.pm/LOG.md).
   - Record any new architectural or product decisions in [.pm/DECISIONS.md](.pm/DECISIONS.md).

## Repository Map

- `src/extension/` — Chrome content script (`content.ts`), `MAIN`-world fetch hook (`pageHook.ts`), UI overlay (`ui/`), trivia bus/loader (`trivia/`), and post-round panel (`ui/trivia/RoundTriviaPanel.tsx`).
- `src/capture/` — Classic game detection (`tokenDetector.ts`, `gameNetworkDetector.ts`), API fetch (`fetchGame.ts`), and round/game normalization (`currentRoundResult.ts`, `normalizeGame.ts`, `importFinishedGame.ts`).
- `src/academic/` — Shared TypeScript types (`triviaTypes.ts`) and round-to-trivia matcher (`triviaMatcher.ts`).
- `src/assets/` — Extension runtime assets, including `academic-map/trivia-index.min.json` (copied into `build/assets/` by `vite.config.ts`).
- `src/country/` — Country geo-lookup and polygon/distance helpers.
- `src/core/` — Core schema, stats/analytics, and logger.
- `src/storage/` — IndexedDB persistence (`db.ts`, `repo.ts`, `indexedDbRepos.ts`, `migrations.ts`).
- `src/types/` — Shared TypeScript type declarations (`geojson.ts`).
- `tools/academic-map/` — Standalone academic-map build pipeline (`src/build.mjs`, `src/core.mjs`), tests (`test/`), topic inputs (`input/`), API caches (`cache/`, gitignored), and outputs (`generated/`).
- `build/` — Vite build output (gitignored; loaded by `manifest.json`).
- `.pm/` — Project-memory docs (`STATUS.md`, `ROADMAP.md`, `OPEN_QUESTIONS.md`, `DECISIONS.md`, `VISION.md`, `LOG.md`).

## Commands

- `npm run build` — Build extension bundle (`build/content.js` + copied assets) via Vite.
- `npm run dev` — Run `vite build --watch`.
- `npm run typecheck` — Run `tsc --noEmit`.
- `npm test` — Run `npm run academic:test` (`node --test tools/academic-map/test/*.test.mjs`).
- `npm run academic:build -- --input tools/academic-map/input/topics.csv [--official-only] [--offline] [--refresh] [--limit N] [--out dir]` — Enrich topics and write `candidates.json`, `geoguessr-locations.json`, and `trivia-index.min.json` into `tools/academic-map/generated/` (or `--out`).

## Conventions

- **Languages & structure:** Extension source in `src/` uses TypeScript + React. Pipeline code stays in `tools/academic-map/` as dependency-free Node ESM (`.mjs`). Follow existing repo folders—do not create top-level `/data` or `/scripts` directories.
- **Bundle separation:** Rich candidate metadata (`tools/academic-map/generated/candidates.json`) and API caches (`tools/academic-map/cache/`) must stay outside the Chrome extension bundle. Only the compact `trivia-index.min.json` belongs in `src/assets/academic-map/`.
- **API caching & rate limits:** Cache all Wikidata and Street View responses on disk under `tools/academic-map/cache/` and reuse existing candidates unless `--refresh` is passed. Rate-limit external requests when scaling up.
- **MVP coverage policy:** Target official Google Street View coverage only (`--official-only`) for the initial MVP map; avoid photospheres unless building a separate photosphere-inclusive map.

## Safety & Cost Rules

- **Secrets:** `.env` holds `GOOGLE_STREET_VIEW_API_KEY` and is gitignored. Never print, log, or commit `.env` or any API key value.
- **Street View API usage:** Use the Street View **Metadata** endpoint only; do not fetch Static Street View images unless explicitly approved.
