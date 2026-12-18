import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCandidate,
  exportGeoGuessrLocations,
  exportTriviaIndex,
  normalizeAnswerline,
  normalizeTopic,
  parseCsv,
  scoreCandidate,
} from "../src/core.mjs";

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
  assert.deepEqual(locations[0], {
    lat: 41.8842,
    lng: -87.6291,
    panoId: "abc",
    heading: 0,
    pitch: 0,
    zoom: 0,
    description: "Haymarket affair",
  });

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
