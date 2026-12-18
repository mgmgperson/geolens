import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCandidate,
  cleanQuizbowlAnswerline,
  exportUnresolvedReport,
  normalizeTopic,
  summarizeExtract,
} from "../src/core.mjs";
import { buildQbreaderFrequencyUrl, normalizeQbreaderRows } from "../src/qbreader.mjs";

test("cleans QBReader HTML tags and bracketed/parenthetical directives", () => {
  assert.equal(
    cleanQuizbowlAnswerline("<b><u>Battle of Hastings</u></b> [accept Battle of Senlac Hill]"),
    "Battle of Hastings"
  );
  assert.equal(
    cleanQuizbowlAnswerline("Peace of Westphalia (or Treaties of Münster and Osnabrück)"),
    "Peace of Westphalia"
  );
  assert.equal(
    cleanQuizbowlAnswerline("Haymarket affair (prompt on Chicago)"),
    "Haymarket affair"
  );
});

test("summarizes Wikipedia extracts cleanly at sentence boundaries", () => {
  const extract =
    "The Haymarket affair was the aftermath of a bombing in Chicago in 1886. It began as a peaceful rally in support of workers striking for an eight-hour work day. An unknown person threw a dynamite bomb at the police.";
  const summary = summarizeExtract(extract, 160);
  assert.equal(
    summary,
    "The Haymarket affair was the aftermath of a bombing in Chicago in 1886. It began as a peaceful rally in support of workers striking for an eight-hour work day."
  );

  const singleLong = "A".repeat(300);
  const clipped = summarizeExtract(singleLong, 50);
  assert.equal(clipped.length, 50);
  assert.ok(clipped.endsWith("…"));
});

test("normalizes and deduplicates QBReader rows while summing frequencies", () => {
  const url = buildQbreaderFrequencyUrl({
    category: "History",
    subcategory: "European History",
    questionType: "tossup",
    limit: 50,
  });
  assert.ok(url.includes("category=History"));
  assert.ok(url.includes("subcategory=European+History"));
  assert.ok(url.includes("questionType=tossup"));
  assert.ok(url.includes("limit=50"));

  const topics = normalizeQbreaderRows(
    [
      { answer: "<b>Battle of Hastings</b> [accept Senlac Hill]", count: 40 },
      { answer: "Battle of Hastings", count: 12 },
      { answer: "Council of Nicaea", count: 65 },
    ],
    { category: "History", subcategory: "European History" }
  );

  assert.equal(topics.length, 2);
  assert.equal(topics[0].id, "council_of_nicaea");
  assert.equal(topics[0].frequency, 65);
  assert.equal(topics[1].id, "battle_of_hastings");
  assert.equal(topics[1].frequency, 52);
  assert.equal(topics[1].raw_answerline, "<b>Battle of Hastings</b> [accept Senlac Hill]");
  assert.equal(topics[1].frequency_source, "qbreader");
});

test("tracks unresolved statuses cleanly for Wikidata/Wikipedia/person/coord/Street View misses", () => {
  const playable = buildCandidate(normalizeTopic({ answerline: "Haymarket affair", category: "History" }), {
    wikidata_qid: "Q232572",
    wikipedia_title: "Haymarket affair",
    true_lat: 41.8849,
    true_lng: -87.6442,
    drop_lat: 41.8849,
    drop_lng: -87.6442,
    panoId: "pano1",
    blurb: "1886 labor rally.",
  });
  const person = buildCandidate(normalizeTopic({ answerline: "Napoleon", category: "History" }), {
    wikidata_qid: "Q517",
    wikipedia_title: "Napoleon",
    entity_kind: "person",
  });
  const noMatch = buildCandidate(normalizeTopic({ answerline: "Some Obscure Line", category: "History" }), {});
  const noWiki = buildCandidate(normalizeTopic({ answerline: "Unlinked Entity", category: "History" }), {
    wikidata_qid: "Q99999999",
  });
  const noCoord = buildCandidate(normalizeTopic({ answerline: "Feudalism", category: "History" }), {
    wikidata_qid: "Q37739",
    wikipedia_title: "Feudalism",
  });
  const noSv = buildCandidate(normalizeTopic({ answerline: "Remote Battle", category: "History" }), {
    wikidata_qid: "Q12345",
    wikipedia_title: "Remote Battle",
    true_lat: 10,
    true_lng: 20,
  });

  const report = exportUnresolvedReport([playable, person, noMatch, noWiki, noCoord, noSv]);
  assert.equal(report.total, 6);
  assert.deepEqual(report.counts, {
    playable: 1,
    skipped_person: 1,
    no_wikidata_match: 1,
    no_wikipedia_link: 1,
    no_coordinates: 1,
    no_streetview: 1,
  });
  assert.equal(report.unresolved.skipped_person[0].id, "napoleon");
  assert.equal(report.unresolved.no_wikipedia_link[0].id, "unlinked_entity");
});
