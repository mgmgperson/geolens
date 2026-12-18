# Roadmap

See [STATUS.md](STATUS.md) for current state and [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) for unresolved questions.

## P0 — Housekeeping
- [x] Commit the current uncommitted academic-map work (baseline committed in `97d667d`).
- [x] Sync `tools/academic-map/generated/trivia-index.min.json` → `src/assets/academic-map/trivia-index.min.json`.
- [x] Update `tools/academic-map/src/build.mjs` to sync `src/assets/academic-map/trivia-index.min.json` automatically (e.g., via `--sync-asset` flag or by default).
- [x] Untrack `tools/academic-map/generated/` (done in `8e61752`).
- [ ] **Next (Step 1):** Commit the Hybrid Mode + Wikipedia-first resolution + SPA auto-close milestone before scaling up.

## P1 — Prove the Loop Live
- [x] Import `tools/academic-map/generated/geoguessr-locations.json` into a GeoGuessr map (official coverage only) and verify whether native Trivia exports in JSON (confirmed: native Trivia does NOT export in JSON).
- [x] Replace broken DOM-class round detection (`finishDetector.ts`) with a `MAIN`-world `window.fetch` interceptor (`pageHook.ts` + `gameNetworkDetector.ts`) and add hex `panoId` decoding + unit tests.
- [x] Reload extension in Chrome, play a classic game on the 5-location map, and confirm both game saving and `RoundTriviaPanel` work for all 5 seed locations.
- [x] Clean up `RoundTriviaPanel` pills (keep only `category` and `subcategory`) and remove unused legacy DOM detectors (`finishDetector.ts`, `startDetector.ts`).
- [ ] Evaluate widening `DEFAULT_COORDINATE_MATCH_RADIUS_M` (currently `75 m`) and/or matching on `true_lat`/`true_lng` if `panoId` matching ever misses.

## P2 — Content Quality
- [x] Replace terse Wikidata descriptions with rich blurbs (Wikipedia REST 1-sentence summary + decimal-safe sentence splitting).
- [ ] Compute initial Street View camera `heading` via geodesic bearing from `(drop_lat, drop_lng)` → `(true_lat, true_lng)` (pure math, no extra API calls) so drops face the landmark instead of due north (`0°`).
- [ ] Add a manual `overrides.json` review workflow (exclude bad matches, pin custom coordinates, set `approximation_level` / `true_location_note` for `flagged_playable` items).
- [ ] Include historical date and a "why this is canonical / relevant" note in candidate & trivia schemas.

## P3 — Modal / UX Polish
- [x] Upgrade `RoundTriviaPanel` into Hybrid Mode: collapsed spoiler-free in-round QBReader clue stepper (`Next Clue`) + auto-expanded post-guess reveal card, working scroll, and SPA auto-close.
- [ ] Add a direct QBReader search link on the reveal card for the round's `answerline` (e.g. `https://www.qbreader.org/db?queryString=...&searchType=answer`).
- [ ] Track "seen topics" / study history in IndexedDB (`src/storage/`).
- [ ] Display explicit `true_location_note` / approximation warnings for contested or proxy sites.

## P4 — Quizbowl Dataset Pipeline
- [x] Build QBReader ingestion script in `tools/academic-map/src/` (`qbreader.mjs`) to pull answerlines and real frequency counts by category.
- [x] Implement quizbowl answerline normalization (`cleanQuizbowlAnswerline` strips `[accept …]`, `<b>`/`<u>` tags, parenthetical directives).
- [x] Add Wikipedia-first canonical entity resolution, entity-kind filtering (skip humans `Q5`, broad polities/states/continents/families/ethnic groups, and broad multi-theater wars/famines; restrict `P276`/`P706` fallback), and `flagged_playable` quality warnings in `unresolved.json`.
- [x] Fetch & cache QBReader tossups (`GET /api/query`) per playable location and split into pyramidal sentence clues (`clues[]`).
- [ ] **Next (Step 2) — Scale History MVP to ~100–200+ locations:**
  - Pull top `800–1,000` History answerlines from QBReader (tossups + bonuses).
  - Unlock **People** (`76/300`) via structured Wikidata place properties (`P19` birthplace, `P119` burial, `P20` death, `P937` work location) with clear provenance notes.
  - Pair with `overrides.json` to clean up `flagged_playable` items.
- [ ] Phase B — Clue-anchored & multi-drop locationizing:
  - Map broad polities & multi-theater wars (`133/300`) by extracting concrete physical sites mentioned in QBReader clues at build time.
  - Far future: one answerline → multiple distinct playable drops mapped by individual sub-clues (supported natively by `byPanoId` → unique `item.id`).
- [ ] Add negative filters (recent true crime, local murders, celebrity gossip, low-academic-value pages, overly vague locations).
- [ ] Future: Expand beyond History to additional quizbowl categories (Geography, Fine Arts, Religion, Science).

## P5 — Other GeoGuessr Game Modes (Deferred)
- [ ] Research URL patterns, game-server APIs, and post-round DOM selectors for Duels, Battle Royale, Party, and Challenges.
- [ ] Generalize `src/capture/` detection beyond classic `/game/<token>` without breaking existing stats tracking.

## P6 — Additional Maps & General GeoLens Ideas
- [ ] Additional maps: *Academic History — Includes Photospheres*, *Approximate / Hard Mode*, *Revolutions, Battles, and Treaties*, *Labor, Protest, and Political Movements*, *Quizbowl Canon: People & Birthplaces*.
- [ ] General GeoLens ideas from `ideation.txt`: time-bounded analytics (accuracy/score over last N days), Admin-1 subdivision views, per-map stats.
