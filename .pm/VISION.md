> **Note:** Original handoff brief, preserved verbatim. [STATUS.md](STATUS.md) and [DECISIONS.md](DECISIONS.md) supersede it wherever they conflict.

# GeoGuessr Academic / Quizbowl History Map Project — Context Summary

## Core idea

I want to build a small/fun GeoGuessr-style map project around academically relevant / quizbowl-relevant places. The goal is not just “random Wikipedia places,” but locations tied to historical events, people, movements, battles, treaties, councils, revolutions, labor events, etc.

Example target locations:

- Haymarket Square / Haymarket affair
- Battle of the Golden Spurs
- Battle of Red Cliffs
- Seneca Falls Convention
- Council of Nicaea
- Peace of Westphalia
- Peterloo Massacre
- Pullman Strike
- important birthplaces or associated places for historically/academically relevant people

The vibe should be closer to “quizbowl canon / historically meaningful places” than “whatever Wikipedia pages are popular.”

## Problem being solved

I want a pipeline that can:

1. Start from a dataset of relevant answerlines/topics.
2. Determine whether each topic has a meaningful location.
3. Resolve that location to coordinates.
4. Convert those coordinates into playable GeoGuessr / Google Street View locations.
5. Preserve extra trivia/learning metadata for each location.
6. Import the final playable locations into GeoGuessr.
7. Potentially show trivia through my own browser extension if GeoGuessr’s import/export cannot preserve rich per-location trivia.

## Uploaded files / current file findings

I uploaded three sample files:

- `andorra.csv`
- `download (1).csv`
- `locations.json`

Important finding:

- The CSV files seem too lossy for this project. They mostly preserve latitude/longitude and not much else.
- The JSON file is much more useful because it preserves GeoGuessr-style fields such as:
  - `lat`
  - `lng`
  - `panoId`
  - `heading`
  - `pitch`
  - `zoom`
  - possibly `description`

Conclusion: final export/import should probably use GeoGuessr-compatible JSON as the canonical playable-location format, not CSV.

## Important repo-structure note

Do not assume the final repository should literally have `/data` and `/scripts` folders.

The existing extension repo already has a structure like:

- `/src`
  - `assets`
  - `capture`
  - `core`
  - etc.

So Codex should inspect the actual extension repo before deciding where things belong.

The earlier `/data` and `/scripts` idea should be treated as conceptual architecture only:

- “data” means generated datasets / metadata / JSON artifacts
- “scripts” means pipeline code for fetching/matching/scoring/exporting
- “extension” means browser-extension UI/runtime code

Actual folder names and module locations should be adapted to the existing repo.

## Recommended high-level architecture

The project should probably separate two things:

### 1. Playable GeoGuessr location data

This is the minimal data GeoGuessr needs:

```json
{
  "lat": 41.884,
  "lng": -87.629,
  "panoId": "...",
  "heading": 0,
  "pitch": 0,
  "zoom": 0
}
```

This should be exportable/importable into GeoGuessr or map-making tooling.

### 2. Rich trivia / learning metadata

This should probably live outside GeoGuessr itself, because GeoGuessr import/export may not preserve rich per-location trivia.

Example metadata shape:

```json
{
  "location_id": "haymarket_affair__chicago__1886",
  "topic": "Haymarket affair",
  "canonical_answer": "Haymarket affair",
  "category": "History",
  "subcategory": "Labor history",
  "source_url": "https://en.wikipedia.org/wiki/Haymarket_affair",
  "wikidata_qid": "Q...",
  "true_event_lat": 41.884,
  "true_event_lng": -87.629,
  "drop_lat": 41.8846,
  "drop_lng": -87.6301,
  "panoId": "...",
  "distance_m": 84,
  "approximation_level": "exact",
  "trivia_blurb": "Site associated with the 1886 labor demonstration and bombing...",
  "quizbowl_frequency_score": 123,
  "wikipedia_pageviews_score": 4567,
  "manual_review_required": false
}
```

The extension can use this metadata to show a popup after a GeoGuessr round.

## Dataset strategy

The best data source should probably not be raw Wikipedia.

Raw Wikipedia has bad signal for this project because it includes many pages that are “notable” but not academically useful, such as random true-crime pages, recent murder mysteries, local incidents, etc.

Better approach:

### Primary relevance signal

Use quizbowl data / answerline frequency.

Possible source:

- QBReader / quizbowl packet data / answerline frequency lists

Reason:

- Quizbowl frequency helps identify topics that are academically canonical.
- This better captures “things people should learn” than pageviews alone.

### Secondary enrichment sources

Use Wikidata / Wikipedia to resolve:

- canonical page title
- Wikidata QID
- coordinates
- date
- event type
- associated place
- source link

Use Wikimedia pageviews or clickstream only as secondary scoring signals, not as the core dataset.

## Candidate filtering / scoring idea

Possible scoring model:

```text
final_score =
  0.55 * quizbowl_frequency
+ 0.20 * historical/event-type priority
+ 0.15 * wikipedia/pageview interest
+ 0.10 * coordinate/playability quality
- penalties for low-academic-value topics
```

Important negative filters:

- recent true crime
- random local murders
- celebrity gossip
- disasters with no academic/history relevance
- extremely obscure pages with no quizbowl or academic signal
- events whose location is too vague or disputed unless manually approved

## Coordinate resolution strategy

Preferred coordinate sources:

1. Wikidata coordinate location, if present.
2. Wikipedia infobox / page-derived coordinates, if reliable.
3. Associated place coordinates, if exact event coordinates are missing.
4. Manual fallback for important topics.
5. OSM/Nominatim or another geocoder only as a fallback.

Avoid expensive geocoding if Wikidata already provides coordinates.

## Street View / GeoGuessr conversion strategy

Pipeline should take a true event coordinate and find a playable Street View panorama near it.

Conceptual steps:

1. Input: event/topic coordinate.
2. Query Street View metadata near that coordinate.
3. If a panorama exists, save:
   - pano ID
   - actual pano latitude/longitude
   - heading/pitch/zoom defaults
   - distance from true event coordinate
4. Reject or mark approximate if too far.
5. Export accepted locations to GeoGuessr-compatible JSON.

Need to research/confirm current API costs and limits before implementing.

Earlier research direction:

- Google Street View Metadata may be cheap/free compared to loading actual images.
- Avoid loading Static Street View images unless necessary.
- Cache all metadata responses.
- Rate-limit requests.
- Store pano IDs when available.

## Approximation levels

Not all events can be placed exactly.

Suggested tiers:

```text
exact:
  pano is within ~100m of the true coordinate

nearby:
  pano is within ~1km and still meaningfully represents the site/city/landmark

approximate:
  nearest accessible playable location, but the true event site is uncertain,
  inaccessible, disputed, or lacks Street View

reject:
  too far, visually unrelated, or misleading
```

Example:

Battle of Red Cliffs should probably not be treated the same as Haymarket Square. It may need:

```json
{
  "approximation_level": "approximate",
  "true_location_note": "Traditional/contested site; playable Street View is a nearby proxy.",
  "manual_review_required": true
}
```

## Extension idea

I own an existing browser extension repo and can extend it.

This may be the best way to handle trivia because GeoGuessr import/export may not preserve rich per-location descriptions.

Possible behavior:

- During the round:
  - optionally show nothing, to avoid spoiling the guess
- After the guess:
  - detect current pano/location
  - match it to local metadata by `panoId` or nearby rounded coordinates
  - show a popup with:
    - topic title
    - short trivia blurb
    - quizbowl answerline
    - source link
    - category/subcategory
    - approximation warning
    - “why this is relevant/canonical”

This would be similar in spirit to learning/meta extensions, but focused on academically relevant historical/trivia locations.

Important implementation choice:

- Prefer `panoId` matching when possible.
- Fallback to coordinate matching with a tolerance radius.
- Keep the metadata bundle compact for extension use.

## MVP recommendation

Do not start by generating 10,000 locations.

Start with a manually reviewed MVP of around 100 high-quality locations.

Suggested MVP criteria:

- History-heavy
- Quizbowl-canonical
- Coordinate exists
- Street View pano exists nearby
- Not misleading
- Has a short trivia blurb
- Has source URL
- Has clear approximation level

Possible first map:

“Academic History — Official Coverage Only”

Later maps:

- “Academic History — Includes Photospheres”
- “Academic History — Approximate / Hard Mode”
- “Quizbowl Canon: History”
- “Quizbowl Canon: People & Birthplaces”
- “Revolutions, Battles, and Treaties”
- “Labor, Protest, and Political Movements”

## Conceptual pipeline modules

Again, these are conceptual module names, not necessarily final repo folders.

### Topic collection

Input quizbowl / curated answerlines.

Output candidate topics:

```json
{
  "answerline": "Haymarket affair",
  "category": "History",
  "frequency": 123
}
```

### Wikidata matching

Input answerlines.

Output matched entities:

```json
{
  "answerline": "Haymarket affair",
  "wikidata_qid": "Q...",
  "wikipedia_title": "Haymarket affair",
  "match_confidence": 0.97
}
```

### Coordinate resolution

Input matched entities.

Output true coordinates:

```json
{
  "wikidata_qid": "Q...",
  "true_lat": 41.884,
  "true_lng": -87.629,
  "coordinate_source": "wikidata",
  "coordinate_confidence": "high"
}
```

### Street View resolution

Input true coordinates.

Output playable locations:

```json
{
  "true_lat": 41.884,
  "true_lng": -87.629,
  "drop_lat": 41.8846,
  "drop_lng": -87.6301,
  "panoId": "...",
  "distance_m": 84,
  "coverage_type": "official_or_unknown"
}
```

### Scoring/filtering

Input all metadata.

Output accepted/rejected candidates with reasons.

### GeoGuessr export

Output GeoGuessr-compatible JSON.

### Extension metadata export

Output compact trivia metadata JSON used by the extension.

## Open questions for Codex / research

1. What exact import format does the current GeoGuessr/map-making workflow support?
2. Can GeoGuessr currently import/export per-location descriptions/trivia?
3. If not, what page state/API data can the extension read to identify the current round?
4. Is `panoId` accessible in the GeoGuessr page/runtime state?
5. If not, can matching be done reliably through rounded coordinates?
6. What is the current cost and quota situation for Google Street View Metadata API?
7. Are user photospheres allowed/desirable, or should MVP use official/road coverage only?
8. What is the best source for quizbowl answerline frequency?
9. How should answerlines be normalized?
10. How much data should be bundled directly into the extension vs fetched from a local/static hosted JSON file?

## First implementation target

A good first milestone:

- Create a tiny hand-curated metadata file with 10–20 locations.
- Use existing GeoGuessr JSON import format.
- Add extension logic that detects the current location/pano.
- Show a post-guess trivia popup for those locations.
- Do not build the full automated dataset pipeline yet.

This tests the most important unknown:

Can the extension reliably identify the current round and display the correct trivia?

Once that works, build the dataset pipeline.
