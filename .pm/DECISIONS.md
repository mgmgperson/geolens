# Architectural & Product Decisions

## 2026-12-17 (decided in earlier sessions & codified at handoff)

- **GeoGuessr JSON over CSV:** Canonical playable export format is GeoGuessr-compatible JSON (`lat`, `lng`, `panoId`, `heading`, `pitch`, `zoom`, `description`), not lossy CSV.
- **Trivia lives in the extension:** Rich per-location trivia is stored in a compact extension index (`src/assets/academic-map/trivia-index.min.json`) and displayed by GeoLens (`RoundTriviaPanel.tsx`), rather than relying on GeoGuessr map descriptions.
- **Follow existing repo structure:** Extension runtime/UI stays under `src/` (`src/academic/`, `src/capture/`, `src/extension/`), and offline dataset pipeline stays under `tools/academic-map/` as dependency-free Node ESM (`.mjs`)—no top-level `/data` or `/scripts` folders.
- **Split rich candidates from compact runtime index:** `tools/academic-map/generated/candidates.json` and `tools/academic-map/cache/` hold full review/scoring/provenance fields and stay out of the Chrome extension bundle; only `trivia-index.min.json` ships in `build/assets/academic-map/`.
- **Wikidata-first coordinate resolution:** Resolve coordinates from Wikidata `P625` first, falling back to linked location entities (`P276`, `P706` → `P625`); keep external geocoders as a last-resort fallback.
- **Cache all API responses & avoid Street View images:** Persist Wikidata and Street View Metadata responses under `tools/academic-map/cache/` and reuse existing candidates unless `--refresh` is passed; query Street View Metadata only (no Static Street View image fetches).
- **Official coverage for MVP:** Target Google-owned official Street View coverage (`--official-only`) for the first MVP map; defer photospheres to a separate later map.
- **Round matching order:** Match round results by `panoId` first (`byPanoId`), falling back to nearest `dropLat`/`dropLng` within `75 m` (`src/academic/triviaMatcher.ts`).
- **Approximation tier thresholds:** `exact` ≤ `100 m`, `nearby` ≤ `1000 m`, otherwise `approximate` (`approximationLevel` in `tools/academic-map/src/core.mjs`).
- **Quizbowl frequency as primary relevance signal:** Prefer quizbowl answerline frequency as the primary academic relevance signal, using Wikipedia/pageviews only for enrichment/secondary scoring (`frequency` treated as QBReader-only in `scoreCandidate`).
- **Reviewed ~100-location MVP before full automation:** Prove the end-to-end loop with a small seed (`topics.csv`), scale to ~100 manually reviewed History locations for MVP, and defer full multi-category automation.

## 2026-12-17 (Network Interception & Native Trivia)

- **Use `MAIN`-world `window.fetch` interception instead of DOM class observers:** GeoGuessr's classic results UI redesign removed `result-layout_root__`, breaking both game saving and the trivia popup. Intercepting `/api/v3/games` responses in a `MAIN`-world content script (`src/extension/pageHook.ts`) is immune to UI redesigns, avoids redundant API fetches, and establishes the pattern needed for Duels later.
- **Keep automated trivia in the extension (confirmed):** GeoGuessr's native Map Maker Trivia field does not survive JSON export, confirming that bulk trivia must be served by GeoLens (`trivia-index.min.json`).

## 2026-12-18 (Hybrid GeoGuessr × Quizbowl Mode)

- **Opt-in in-round pyramidal clues (starts collapsed):** On active rounds for matched locations with QBReader clues, `RoundTriviaPanel` starts collapsed as a spoiler-free `"Round N · Quizbowl Clue 1/K"` bar (never revealing title, answerline, or blurb until after the guess) and auto-expands into full Reveal Mode once the guess is submitted.
- **Reject broad-polity `P276` fallbacks & multi-theater wars for direct coordinate drops:** Multi-theater wars (WWI, Thirty Years' War), famines, and subnational states/provinces/continents are skipped from naive centroid drops; clue-anchored locationizing is deferred to Phase B.
- **Wikipedia-first canonical entity resolution:** Resolve answerlines via English Wikipedia `action=query&redirects=1&prop=pageprops&ppprop=wikibase_item` first, falling back to category-scoped Wikipedia search (`list=search`) for disambiguation pages and Wikidata `wbsearchentities` last. Prevents Wikidata search mis-matches like `Philadelphia` → Amman, `Mecca` → Mecca, CA, and `Cherokee` → Cherokee, IA.

## 2026-12-18 (Phase C — Tossup-First & On-Demand Clue Fetch Architecture)

- **Normalized 2-table index (`places` + `tossupsByPano` `qbId` pointers) over bundled clue text:** Instead of bundling full tossup text (~1.15 KB/tossup), Phase C stores unique `places` once per `panoId` and compact tossup pointers (`[qbId, difficulty, subcategory, answerline, locationNote?]`, ~15 bytes gzipped) per `panoId`. At runtime, GeoLens picks an unseen tossup matching the user's chosen difficulty tier and fetches that single tossup on demand via `GET https://www.qbreader.org/api/tossup?_id=<qbId>` (using `host_permissions` + background service worker fetch).
- **No SQLite WASM in the extension:** A gzipped JSON index decompressed once via Chrome's native `DecompressionStream("gzip")` is smaller, faster (O(1) map lookup), and zero-dependency compared to SQLite WASM. Offline pipeline `cache/` stays flat JSON for now (can optionally migrate to Node's built-in `node:sqlite` if file count ever exceeds ~20k).
- **Avoid IndexedDB bloat:** Keep fetched tossup text in an in-memory session cache (or small capped LRU), and only persist compact `seenTossupIds` (~24 bytes each) in IndexedDB.
- **Same-location tossup pooling:** Specific sites (e.g., Gettysburg with 50 tossups) stay 1 (or capped 2–3) drops in GeoGuessr so they don't dominate map RNG, while all matching tossups pool under that `panoId` for runtime difficulty filtering & variety. Broad wars/polities spread naturally across distinct clue-anchored sites (`clueAnchor.mjs`).
- **Omit `description` from `geoguessr-locations.json`:** GeoGuessr Map Maker imports `description` into its native yellow Trivia box (while stripping it on export), so omitting `description` prevents duplicate/conflicting native Trivia popups.
