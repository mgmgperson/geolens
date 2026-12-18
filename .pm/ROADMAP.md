# Roadmap

See [STATUS.md](STATUS.md) for current state and [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) for unresolved questions.

## P0 — Housekeeping
- [ ] Commit the current uncommitted academic-map work (after syncing the asset below, or as a clean baseline commit).
- [x] Sync `tools/academic-map/generated/trivia-index.min.json` → `src/assets/academic-map/trivia-index.min.json`.
- [x] Update `tools/academic-map/src/build.mjs` to sync `src/assets/academic-map/trivia-index.min.json` automatically (e.g., via `--sync-asset` flag or by default).

## P1 — Prove the Loop Live
- [x] Import `tools/academic-map/generated/geoguessr-locations.json` into a GeoGuessr map (official coverage only) and verify whether native Trivia exports in JSON (confirmed: native Trivia does NOT export in JSON).
- [x] Replace broken DOM-class round detection (`finishDetector.ts`) with a `MAIN`-world `window.fetch` interceptor (`pageHook.ts` + `gameNetworkDetector.ts`) and add hex `panoId` decoding + unit tests.
- [x] Reload extension in Chrome, play a classic game on the 5-location map, and confirm both game saving and `RoundTriviaPanel` work for all 5 seed locations.
- [x] Clean up `RoundTriviaPanel` pills (keep only `category` and `subcategory`) and remove unused legacy DOM detectors (`finishDetector.ts`, `startDetector.ts`).
- [ ] Evaluate widening `DEFAULT_COORDINATE_MATCH_RADIUS_M` (currently `75 m`) and/or matching on `true_lat`/`true_lng` if `panoId` matching ever misses.

## P2 — Content Quality
- [x] Replace terse Wikidata descriptions with rich blurbs (Wikipedia REST page summary fallback + curated/hand-written blurbs).
- [ ] Include historical date and a "why this is canonical / relevant" note in candidate & trivia schemas.
- [ ] Compute or support Street View camera `heading` facing the true event coordinate rather than defaulting to `0`.
- [ ] Add a manual review workflow (e.g., review CSV/overrides file for approve/reject, custom `approximation_level`, and `true_location_note`).

## P3 — Modal / UX Polish
- [ ] Upgrade `RoundTriviaPanel` into a richer post-round learning card (strictly post-guess so rounds aren't spoiled).
- [ ] Link directly to QBReader search/questions for the round's `answerline`.
- [ ] Track "seen topics" / study history in IndexedDB (`src/storage/`).
- [ ] Display explicit `true_location_note` / approximation warnings for contested or proxy sites.

## P4 — Quizbowl Dataset Pipeline
- [x] Build QBReader ingestion script in `tools/academic-map/src/` (`qbreader.mjs`) to pull answerlines and real frequency counts by category.
- [x] Implement quizbowl answerline normalization (`cleanQuizbowlAnswerline` strips `[accept …]`, `<b>`/`<u>` tags, parenthetical directives).
- [x] Add Wikidata entity-kind filtering (skip humans `Q5` and broad polities `Q6256`/`Q3624078`/`Q3024240`/`Q48349`/`Q164950` for site maps; track misses in `unresolved.json`).
- [ ] Add negative filters (recent true crime, local murders, celebrity gossip, low-academic-value pages, overly vague locations).
- [ ] Scale to a manually reviewed ~100-location History MVP, then expand to additional quizbowl categories and people/birthplaces.

## P5 — Other GeoGuessr Game Modes (Deferred)
- [ ] Research URL patterns, game-server APIs, and post-round DOM selectors for Duels, Battle Royale, Party, and Challenges.
- [ ] Generalize `src/capture/` detection beyond classic `/game/<token>` without breaking existing stats tracking.

## P6 — Additional Maps & General GeoLens Ideas
- [ ] Additional maps: *Academic History — Includes Photospheres*, *Approximate / Hard Mode*, *Revolutions, Battles, and Treaties*, *Labor, Protest, and Political Movements*, *Quizbowl Canon: People & Birthplaces*.
- [ ] General GeoLens ideas from `ideation.txt`: time-bounded analytics (accuracy/score over last N days), Admin-1 subdivision views, per-map stats.
