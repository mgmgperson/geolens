# Academic Map Pipeline

This tool turns QBReader-derived answerlines into:

- `geoguessr-locations.json`, a minimal GeoGuessr import file.
- `trivia-index.min.json`, the compact extension asset used by the result popup.
- `candidates.json`, reviewable enriched candidate data that should stay outside the extension bundle.

## Input

CSV, JSON, and JSONL are supported. The only required fields are:

```csv
answerline,category
Haymarket affair,History
Council of Nicaea,History
```

Optional MVP fields include `subcategory`, `frequency`, `wikidata_qid`, `true_lat`, `true_lng`, `lat`, `lng`, `panoId`, `heading`, `pitch`, `zoom`, `title`, `blurb`, and `source_url`.

`frequency` is treated as QBReader-only. For non-QBReader sources, omit it or set `frequency_source` to a non-`qbreader` value.

## Usage

```bash
npm run academic:build -- --input tools/academic-map/input/topics.csv
```

By default, the builder reuses matching entries from the existing `generated/candidates.json` instead of recomputing them. Use `--refresh` to force all selected topics to be regenerated.

```bash
npm run academic:build -- --input tools/academic-map/input/topics.csv --refresh
```

Set `GOOGLE_STREET_VIEW_API_KEY` in the repo root `.env` file to resolve Street View metadata for candidates that have true coordinates but no playable drop/pano data.

```env
GOOGLE_STREET_VIEW_API_KEY=your_key_here
```

Use `--official-only` to reject third-party/photosphere metadata results and export only Google-owned Street View panos.

```bash
npm run academic:build -- --input tools/academic-map/input/topics.csv --official-only
```

Use `--offline` when the input already contains enough manually supplied fields for a local smoke test and you do not want API calls.

```bash
npm run academic:build -- --input tools/academic-map/input/topics.csv --offline
```

By default (when using the default `--out` directory), `academic:build` also syncs the compact trivia index into `src/assets/academic-map/trivia-index.min.json`. Pass `--no-sync-asset` to skip syncing, or `--sync-asset` to sync even with a custom `--out` directory. Run `npm run build` afterward to update `build/assets/academic-map/trivia-index.min.json` for Chrome.
