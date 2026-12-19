import assert from "node:assert/strict";
import test from "node:test";
import {
  applyTopicOverride,
  bearingDegrees,
  buildCandidate,
  exportGeoGuessrLocations,
  exportTriviaIndex,
  exportTriviaIndexV2,
  normalizeAnswerline,
  normalizeTopic,
  parseCsv,
  scoreCandidate,
} from "../src/core.mjs";
import { extractPagesByRequestedTitle } from "../src/wikidata.mjs";
import { selectBestPhotosphereFromProbes } from "../src/streetview.mjs";

test("normalizes answerlines and parses quoted CSV rows", () => {
  assert.equal(normalizeAnswerline("  “Haymarket   affair” "), "Haymarket affair");
  const rows = parseCsv('answerline,category,subcategory\n"Battle, of Red Cliffs",History,Military\n');
  assert.deepEqual(rows, [{ answerline: "Battle, of Red Cliffs", category: "History", subcategory: "Military" }]);
});

test("normalizes QBReader frequency without inventing non-QB scores", () => {
  const topic = normalizeTopic({ answerline: "Haymarket affair", category: "History", frequency: "100" });
  assert.equal(topic.frequency, 100);
  assert.equal(topic.frequency_source, "qbreader");

  const noFrequency = normalizeTopic({ answerline: "Council of Nicaea", category: "History" });
  assert.equal(noFrequency.frequency, undefined);
  assert.equal(noFrequency.frequency_source, undefined);
});

test("scores playable candidates higher than unresolved candidates", () => {
  const unresolved = scoreCandidate({ frequency: 100, frequency_source: "qbreader" });
  const playable = scoreCandidate({
    frequency: 100,
    frequency_source: "qbreader",
    true_lat: 41.884,
    true_lng: -87.629,
    drop_lat: 41.8845,
    drop_lng: -87.6295,
    panoId: "pano",
  });
  assert.ok(playable > unresolved);
});

test("exports GeoGuessr locations and compact trivia index", () => {
  const topic = normalizeTopic({
    answerline: "Haymarket affair",
    category: "History",
    subcategory: "Labor",
    frequency: 100,
    blurb: "Site associated with the 1886 labor demonstration and bombing.",
  });
  const candidate = buildCandidate(topic, {
    true_lat: 41.884,
    true_lng: -87.629,
    drop_lat: 41.8842,
    drop_lng: -87.6291,
    panoId: "abc",
    source_url: "https://example.test",
  });

  const locations = exportGeoGuessrLocations([candidate]);
  assert.equal(locations[0].lat, 41.8842);
  assert.equal(locations[0].lng, -87.6291);
  assert.equal(locations[0].panoId, "abc");
  assert.ok(locations[0].heading > 150 && locations[0].heading < 170, `expected SE heading, got ${locations[0].heading}`);
  assert.equal(locations[0].pitch, 0);
  assert.equal(locations[0].zoom, 0);
  assert.equal(locations[0].description, undefined);

  const index = exportTriviaIndex([candidate]);
  assert.equal(index.byPanoId.abc, candidate.id);
  assert.equal(index.items[candidate.id].answerline, "Haymarket affair");
  assert.equal(index.items[candidate.id].approximationLevel, "exact");
});

test("does not export unresolved true coordinates as playable locations", () => {
  const topic = normalizeTopic({
    answerline: "Seneca Falls Convention",
    category: "History",
    blurb: "1848 women's rights convention in New York.",
  });
  const candidate = buildCandidate(topic, {
    true_lat: 42.91361111111111,
    true_lng: -76.79027777777777,
  });

  assert.equal(candidate.playable, false);
  assert.equal(candidate.manual_review_required, true);
  assert.deepEqual(exportGeoGuessrLocations([candidate]), []);
  assert.deepEqual(exportTriviaIndex([candidate]), { version: 1, byPanoId: {}, items: {} });
});

test("computes cardinal bearings accurately", () => {
  assert.equal(bearingDegrees({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }), 0);
  assert.equal(bearingDegrees({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }), 90);
  assert.equal(bearingDegrees({ lat: 1, lng: 0 }, { lat: 0, lng: 0 }), 180);
  assert.equal(bearingDegrees({ lat: 0, lng: 1 }, { lat: 0, lng: 0 }), 270);
});

test("applies topic overrides for exclusion and locationNote", () => {
  const base = normalizeTopic({ answerline: "Napoleon", category: "History", blurb: "French emperor." });
  const withNote = applyTopicOverride(base, { location_note: "Birthplace: Ajaccio", heading: 45 });
  const playable = buildCandidate(withNote, {
    true_lat: 41.9192,
    true_lng: 8.7386,
    drop_lat: 41.9195,
    drop_lng: 8.7388,
    panoId: "nap1",
  });
  assert.equal(playable.heading, 45);
  assert.equal(exportTriviaIndex([playable]).items[playable.id].locationNote, "Birthplace: Ajaccio");

  const excluded = buildCandidate(applyTopicOverride(base, { exclude: true }), { excluded: true });
  assert.equal(excluded.playable, false);
  assert.equal(excluded.resolution_status, "excluded");
});

test("maps batched Wikipedia query responses back across normalizations and redirects", () => {
  const response = {
    query: {
      normalized: [{ from: "battle_of_yorktown", to: "Battle of yorktown" }],
      redirects: [{ from: "Battle of yorktown", to: "Siege of Yorktown" }],
      pages: {
        "123": { pageid: 123, title: "Siege of Yorktown", pageprops: { wikibase_item: "Q459447" } },
        "456": { pageid: 456, title: "Philadelphia", pageprops: { wikibase_item: "Q1345" } },
      },
    },
  };
  const mapped = extractPagesByRequestedTitle(
    ["battle_of_yorktown", "Philadelphia", "Nonexistent Page"],
    response
  );
  assert.equal(mapped.get("battle_of_yorktown")?.pageprops?.wikibase_item, "Q459447");
  assert.equal(mapped.get("Philadelphia")?.pageprops?.wikibase_item, "Q1345");
  assert.equal(mapped.get("Nonexistent Page")?.missing, "");
});

test("deduplicates colliding panoIds keeping first (highest-scored) candidate", () => {
  const nero = buildCandidate(normalizeTopic({ answerline: "Nero", category: "History", blurb: "Roman emperor." }), {
    drop_lat: 41.45,
    drop_lng: 12.62,
    panoId: "antium_pano",
    clue_subcategory: "Ancient History",
    clue_difficulty: 6,
  });
  const caligula = buildCandidate(normalizeTopic({ answerline: "Caligula", category: "History", blurb: "Roman emperor." }), {
    drop_lat: 41.45,
    drop_lng: 12.62,
    panoId: "antium_pano",
  });

  const locations = exportGeoGuessrLocations([nero, caligula]);
  assert.equal(locations.length, 1);
  assert.equal(locations[0].panoId, "antium_pano");

  const index = exportTriviaIndex([nero, caligula]);
  assert.equal(index.byPanoId.antium_pano, "nero");
  assert.equal(Object.keys(index.items).length, 1);
  assert.equal(index.items.nero.subcategory, "Ancient History");
  assert.equal(index.items.nero.difficulty, 6);
});

test("selects nearest photosphere from cached probes and tags isPhotosphere in trivia index", () => {
  const origin = { lat: 39.9042, lng: 116.4074 };
  const probes = [
    { query: { radius: 0, bearing: 0 }, status: "ZERO_RESULTS" },
    {
      query: { radius: 300, bearing: 90 },
      status: "OK",
      pano_id: "far_ps",
      location: { lat: 39.908, lng: 116.4074 },
      copyright: "© User A",
      date: "2022-05",
      official: false,
    },
    {
      query: { radius: 75, bearing: 0 },
      status: "OK",
      pano_id: "near_ps",
      location: { lat: 39.9045, lng: 116.4074 },
      copyright: "© User B",
      date: "2023-08",
      official: false,
    },
  ];

  const best = selectBestPhotosphereFromProbes(probes, origin);
  assert.equal(best?.pano_id, "near_ps");
  assert.equal(best?.official, false);
  assert.equal(selectBestPhotosphereFromProbes([{ status: "ZERO_RESULTS" }], origin), null);

  const candidate = buildCandidate(
    normalizeTopic({ answerline: "Forbidden City", category: "History", blurb: "Imperial palace in Beijing." }),
    { drop_lat: 39.9045, drop_lng: 116.4074, panoId: "near_ps", pano_official: false }
  );
  const index = exportTriviaIndex([candidate]);
  assert.equal(index.items.forbidden_city.isPhotosphere, true);
});

test("exports normalized v2 index pooling multiple tossups under one panoId without cross-topic bleed", () => {
  const t1 = buildCandidate(
    normalizeTopic({
      id: "qb_1",
      qb_id: "6a1",
      answerline: "Abdication",
      category: "History",
      subcategory: "European History",
      difficulty: 7,
      blurb: "Relinquishing monarchical authority.",
    }),
    { wikidata_qid: "Q191829", drop_lat: 51.52, drop_lng: 0.61, panoId: "thames_pano", pano_official: true, location_note: "Clue site: River Thames" }
  );
  const t2 = buildCandidate(
    normalizeTopic({
      id: "qb_2",
      qb_id: "6a2",
      answerline: "River Thames",
      category: "History",
      subcategory: "European History",
      difficulty: 4,
      blurb: "River flowing through southern England.",
    }),
    { wikidata_qid: "Q19686", drop_lat: 51.52, drop_lng: 0.61, panoId: "thames_pano", pano_official: true }
  );

  const v2 = exportTriviaIndexV2([t1, t2]);
  assert.equal(v2.version, 2);
  assert.equal(Object.keys(v2.places).length, 1);
  assert.equal(Object.keys(v2.topics).length, 2);
  assert.equal(v2.topics.Q191829.title, "Abdication");
  assert.equal(v2.topics.Q19686.title, "River Thames");
  const placeId = v2.byPanoId.thames_pano;
  assert.equal(v2.tossupsByPlace[placeId].length, 2);
  assert.deepEqual(v2.tossupsByPlace[placeId][0], ["6a1", "Q191829", 7, "European History", "Abdication", "Clue site: River Thames"]);
  assert.deepEqual(v2.tossupsByPlace[placeId][1], ["6a2", "Q19686", 4, "European History", "River Thames"]);
});
