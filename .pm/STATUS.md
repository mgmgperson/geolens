# Project Status

Last updated: 2026-12-18

## Built & Working

- **Extension core:** GeoLens Chrome MV3 extension (`v0.2.0`) works for classic GeoGuessr stats tracking (world map choropleth + games tab).
- **Academic map pipeline (`tools/academic-map/`):** Dependency-free Node ESM pipeline (`src/build.mjs`, `src/core.mjs`) reads CSV/JSON/JSONL topic lists, resolves Wikidata entities and coordinates (`P625`, falling back to `P276`/`P706` → `P625`), probes Google Street View Metadata in concentric bearing/radius rings (`0–2500 m`), caches responses in `tools/academic-map/cache/`, scores candidates, and emits:
  - `tools/academic-map/generated/candidates.json` (rich metadata, stays outside bundle)
  - `tools/academic-map/generated/geoguessr-locations.json` (GeoGuessr import JSON)
  - `tools/academic-map/generated/trivia-index.min.json` (compact extension index)
- **Current 5-topic MVP seed (`tools/academic-map/input/topics.csv`):**
  - `haymarket_affair` (12 m, `exact`, hand-written blurb)
  - `council_of_nicaea` (7 m, `exact`, hand-written blurb)
  - `peace_of_westphalia` (91 m, `exact`, Wikidata description)
  - `battle_of_hastings` (150 m, `nearby`, Wikidata description)
  - `seneca_falls_convention` (162 m, `nearby`, Wikidata description)
- **Checks:** `npm test` (8/8 passing across `core.test.mjs` and `triviaMatcher.test.mjs`), `npm run typecheck` (`tsc --noEmit`, exit 0), and `npm run build` (using Node 24; Vite 7 requires Node 20.19+ or 22.12+) all pass.
- **Trivia asset sync:** `tools/academic-map/src/build.mjs` automatically syncs `trivia-index.min.json` to `src/assets/academic-map/trivia-index.min.json` when writing to the default `--out` folder (overridable via `--sync-asset` / `--no-sync-asset`). All three copies (`generated/`, `src/assets/`, and `build/assets/`) are byte-for-byte identical with the official-only 5-topic index.
- **Network-based classic game detection (verified live):** `src/extension/pageHook.ts` (MV3 `MAIN`-world content script at `document_start`) wraps `window.fetch` for `/api/v3/games` and `/api/v3/games/<token>`, forwarding cloned JSON payloads to `src/capture/gameNetworkDetector.ts` → `src/extension/content.ts`. Live playtest confirmed both classic game saving and `RoundTriviaPanel` work end-to-end. Legacy DOM detectors (`finishDetector.ts`, `startDetector.ts`) have been removed.
- **Post-round trivia panel (`RoundTriviaPanel.tsx`):** Displays title, answerline, blurb, `category` / `subcategory` pills only (removed approximation/match-distance pills), and source link.

## Known Bugs & Risks

1. **Local Node version note:** Default `/usr/local/bin/node` on this machine is `v20.8.0`, which is too old for Vite 7 (`npm run build` requires Node `20.19+` or `22.12+`; Node `v24.14.1` is available via nvm).

## Current Limitations

- **Classic games only:** The `MAIN`-world fetch hook currently matches `/api/v3/games` and `/api/v3/games/<token>` only. Duels / Battle Royale / Party / (unverified: Challenges) are not supported yet; rework deferred (see [ROADMAP.md](ROADMAP.md) P5).
- **Placeholder quizbowl signal:** `topics.csv` has 5 topics with hand-typed placeholder `frequency` values (`100`, `95`, or blank); no real QBReader ingestion or answerline normalization beyond trimming whitespace/quotes exists yet.
- **Minimal blurbs & camera heading:** 3 of 5 topics rely on terse Wikidata descriptions (e.g., `"battle which occurred on 14 October 1066"`); `heading` defaults to `0` rather than facing the landmark.
- **No filtering / review workflow:** No negative filters or manual approval CSV yet.

## Uncommitted Work (All Academic Map Changes)

Everything for the academic-map feature is currently uncommitted in the working tree:
- **Modified:** `.gitignore`, `README.md`, `manifest.json`, `package.json`, `vite.config.ts`, `src/extension/content.ts`, `src/extension/ui/GeoLensOverlay.tsx`, `src/extension/ui/styles/index.ts`
- **Added:** `src/academic/`, `src/assets/academic-map/`, `src/capture/currentRoundResult.ts`, `src/extension/trivia/`, `src/extension/ui/trivia/`, `tools/`
- **Untracked:** `ideation.txt` (ignored via `*.txt`)
