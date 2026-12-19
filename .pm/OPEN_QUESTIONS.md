# Open Questions

Tracking the original 10 handoff questions from [VISION.md](VISION.md) plus new questions discovered during implementation.

1. **What exact import format does the current GeoGuessr/map-making workflow support?**
   - **Status:** Partial (`answered` for schema shape; live import of current file unconfirmed).
   - **Current answer:** GeoGuessr JSON array (`lat`, `lng`, `panoId`, `heading`, `pitch`, `zoom`, optional `description`) exported by `exportGeoGuessrLocations` in `tools/academic-map/src/core.mjs`.
2. **Can GeoGuessr currently import/export per-location descriptions/trivia?**
   - **Status:** Answered (No).
   - **Current answer:** GeoGuessr's Map Maker now has a native 300-char Trivia field ("Show to other players in Classic Maps"), **but** testing an export on 2026-12-17 confirmed that exported JSON strips Trivia completely (only `lat`, `lng`, `panoId`, `heading`, `pitch`, `zoom`, `countryCode`, `stateCode`, `cityCode`). Therefore, automated trivia stays in the extension (`src/assets/academic-map/trivia-index.min.json`).
3. **If not, what page state/API data can the extension read to identify the current round?**
   - **Status:** Answered for classic; open for other modes.
   - **Current answer:** A `MAIN`-world content script (`src/extension/pageHook.ts`) intercepts `window.fetch` for `/api/v3/games` and `/api/v3/games/<token>` and posts cloned JSON payloads to the isolated content script (`src/capture/gameNetworkDetector.ts`). Replaces the old `result-layout_root__` DOM class observer that broke after GeoGuessr's UI redesign.
4. **Is `panoId` accessible in the GeoGuessr page/runtime state?**
   - **Status:** Partial.
   - **Current answer:** `currentRoundResult.ts` checks `round.panoId`, `pano_id`, `panoramaId`, `panorama.id`, `streetView.panoId`, `streetView.pano_id` on `/api/v3/games/<token>`, but live round payloads have not been logged yet (see Q12).
5. **If not, can matching be done reliably through rounded coordinates?**
   - **Status:** Partial (implemented, unverified live).
   - **Current answer:** `src/academic/triviaMatcher.ts` falls back to nearest `dropLat`/`dropLng` within `DEFAULT_COORDINATE_MATCH_RADIUS_M = 75` meters. May need widening or `true_lat`/`true_lng` fallback if `panoId` misses.
6. **What is the current cost and quota situation for Google Street View Metadata API?**
   - **Status:** Answered (Free / $0 SKU).
   - **Current answer:** `Static Street View Metadata` (`/maps/api/streetview/metadata`) is a no-charge ($0) SKU on Google Maps Platform (only Static Street View image loads are billed). Pipeline uses Metadata only and caches all responses under `tools/academic-map/cache/streetview/`; add polite rate-limiting when scaling up.
7. **Are user photospheres allowed/desirable, or should MVP use official/road coverage only?**
   - **Status:** Answered (Hybrid `--prefer-official` supported).
   - **Current answer:** `--official-only` remains available for strict road-coverage maps, and `--prefer-official` now prefers official Street View first and falls back to the nearest photosphere from cached `probes[]` when no official coverage exists within 2.5 km (China, Iran, Egypt, Venezuela, etc.), tagging `isPhotosphere: true`.
8. **What is the best source for quizbowl answerline frequency?**
   - **Status:** Answered.
   - **Current answer:** Official QBReader JSON endpoint `GET https://www.qbreader.org/api/frequency-list` (20 req/s rate limit; supports `category`, `subcategory`, `alternateSubcategory`, `difficulties`, `questionType`, `limit`, `minYear`, `maxYear`), returning sorted `[{ answer, frequency }]`. Ingestion script is the next milestone ([ROADMAP.md](ROADMAP.md) P4).
9. **How should answerlines be normalized?**
   - **Status:** Answered (v1 implemented).
   - **Current answer:** `cleanQuizbowlAnswerline` in `tools/academic-map/src/core.mjs` strips HTML tags (`<b>`, `<u>`, etc.), `[accept/or/prompt ...]` brackets, `(accept/or/prompt ...)` parentheticals, and trailing punctuation while preserving `raw_answerline` for reference. Refine as new edge cases appear in `unresolved.json`.
10. **How much data should be bundled directly into the extension vs fetched from a local/static hosted JSON file?**
    - **Status:** Partial (bundled for MVP, revisit at scale).
    - **Current answer:** Compact `trivia-index.min.json` is bundled as a `web_accessible_resources` asset via `manifest.json` + `vite.config.ts`. Revisit external/static hosting once the catalog passes ~1,000 items.
11. **(New) How should Duels / Battle Royale / Party / Challenges round detection work?**
    - **Status:** Open (deferred to [ROADMAP.md](ROADMAP.md) P5).
    - **Context:** Current URL token regex, v3 games endpoint, and `result-layout_root__` DOM selector are classic-only.
12. **(New) Does GeoGuessr `/api/v3/games/<token>` return `panoId` hex-encoded?**
    - **Status:** Mitigated (unverified live, both formats handled).
    - **Context:** `decodePanoId` in `src/capture/currentRoundResult.ts` now automatically decodes even-length printable-ASCII hex strings (≥ 32 chars) while passing raw `panoId`s through unchanged.
13. **(New) Has `tools/academic-map/generated/geoguessr-locations.json` been imported into a live GeoGuessr map yet?**
    - **Status:** Answered (Yes, imported and playable; map URL not yet recorded).
    - **Context:** User imported the 5-location JSON into Map Maker and played a classic round (e.g. `fSEm1vHimNJc47r2`).
14. **(New — Phase C) How should we handle storage/bundle size when scaling to thousands of QBReader tossups?**
    - **Status:** Answered (Decided — see [DECISIONS.md](DECISIONS.md)).
    - **Current answer:** Normalized 2-table index (`places` + compact `tossupsByPano` `qbId` pointers, optionally `.json.gz` via native `DecompressionStream`) + live single-tossup fetch via `GET https://www.qbreader.org/api/tossup?_id=<qbId>` with in-memory session cache (only `seenTossupIds` persisted in IndexedDB). No SQLite WASM in the extension.
15. **(New — Phase C) How should we resolve many tossups (e.g. 50) all pointing to the same site (like Gettysburg)?**
    - **Status:** Answered (Decided — see [DECISIONS.md](DECISIONS.md)).
    - **Current answer:** Pool all tossups for a specific site under its `panoId` (1 or capped 2–3 drops in GeoGuessr so map RNG stays balanced) and let GeoLens pick an unseen tossup matching the user's selected difficulty tier at runtime; broad wars/polities naturally spread across distinct `clueAnchor.mjs` sites.
