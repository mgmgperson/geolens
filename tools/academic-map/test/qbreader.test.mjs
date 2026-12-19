import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCandidate,
  cleanQuizbowlAnswerline,
  collectCandidateWarnings,
  exportUnresolvedReport,
  normalizeTopic,
  splitTossupIntoClues,
  summarizeExtract,
} from "../src/core.mjs";
import {
  buildQbreaderFrequencyUrl,
  normalizeQbreaderRows,
  normalizeQbreaderTossup,
  selectBestTossupClues,
} from "../src/qbreader.mjs";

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

  const corinth =
    "Corinth was a city-state (polis) on the Isthmus of Corinth, the narrow stretch of land that joins the Peloponnese peninsula to mainland Greece, roughly halfway between Athens and Sparta. The modern city of Corinth is located approximately 5 kilometres (3.1 mi) northeast of the ancient ruins.";
  assert.equal(
    summarizeExtract(corinth, 260),
    "Corinth was a city-state (polis) on the Isthmus of Corinth, the narrow stretch of land that joins the Peloponnese peninsula to mainland Greece, roughly halfway between Athens and Sparta."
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

test("splits pyramidal tossup into clean clues without breaking on abbreviations or ellipses", () => {
  const tossup =
    'During this battle, Gen. George Meade said he had "grown... almost blind" defending U.S. forces. (*) Earlier, St. Augustine was not involved here. For 10 points, name this 1863 Pennsylvania battle.';
  const clues = splitTossupIntoClues(tossup);
  assert.equal(clues.length, 3);
  assert.equal(
    clues[0],
    'During this battle, Gen. George Meade said he had "grown... almost blind" defending U.S. forces.'
  );
  assert.equal(clues[1], "Earlier, St. Augustine was not involved here.");
  assert.equal(clues[2], "For 10 points, name this 1863 Pennsylvania battle.");
});

test("selects best matching QBReader tossup for a topic", () => {
  const queryResponse = {
    tossups: {
      questionArray: [
        {
          question_sanitized: "Sentence one about something else entirely. Sentence two is here too.",
          answer_sanitized: "Battle of Antietam",
          set: { name: "2020 ACF", year: 2020 },
        },
        {
          question_sanitized:
            "On the first day of this battle, John Reynolds was killed near McPherson Ridge. On the second day, Joshua Chamberlain held Little Round Top. For 10 points, name this 1863 battle.",
          answer_sanitized: "Battle of Gettysburg",
          set: { name: "2023 ACF Fall", year: 2023 },
        },
      ],
    },
  };

  const result = selectBestTossupClues(queryResponse, { answerline: "Battle of Gettysburg" });
  assert.equal(result.clues.length, 3);
  assert.equal(result.clues_source, "qbreader:2023 ACF Fall");
  assert.equal(result.clue_answer_matched, true);
  assert.ok(result.clues[0].includes("John Reynolds"));
});

test("flags title mismatch, indirect coords, and clue mismatch on playable candidates", () => {
  const suspicious = buildCandidate(normalizeTopic({ answerline: "Philadelphia", category: "History" }), {
    wikidata_qid: "Q3805",
    wikipedia_title: "Amman",
    coordinate_source: "wikidata:P276->P625",
    true_lat: 31.95,
    true_lng: 35.93,
    drop_lat: 31.95,
    drop_lng: 35.93,
    panoId: "p1",
    blurb: "Amman.",
    clues: ["Clue 1.", "Clue 2."],
    clue_answer_matched: false,
  });

  assert.deepEqual(suspicious.warnings, ["title_mismatch", "indirect_coord", "clue_answer_mismatch"]);

  const commaQualified = collectCandidateWarnings({
    answerline: "Cherokee",
    wikipedia_title: "Cherokee, Iowa",
  });
  assert.deepEqual(commaQualified, ["title_mismatch"]);

  const report = exportUnresolvedReport([suspicious]);
  assert.equal(report.flagged_playable_count, 1);
  assert.equal(report.flagged_playable[0].id, "philadelphia");
});

test("rejects unrelated QBReader tossups matched via parenthetical notes or partial words", () => {
  const queryResponse = {
    tossups: {
      questionArray: [
        {
          question_sanitized: "This leader's rival described his life as never mediocre. He led Vichy France.",
          answer_sanitized:
            "Philippe Petain [accept Marshal Petain] (The rival in the first line is Charles de Gaulle)",
          set: { name: "2026 COOT", year: 2026 },
        },
        {
          question_sanitized: "This leader founded the Fifth Republic. He led the Free French in WWII.",
          answer_sanitized: "Charles de Gaulle",
          set: { name: "2026 ARCADIA", year: 2026 },
        },
      ],
    },
  };

  assert.equal(selectBestTossupClues(queryResponse, { answerline: "Gaul" }), null);

  const georgeResponse = {
    tossups: {
      questionArray: [
        {
          question_sanitized: "This leader gave the Newburgh Address. For 10 points, name this first US president.",
          answer_sanitized: "George Washington",
          subcategory: "American History",
          difficulty: 3,
          set: { name: "2026 HS", year: 2026 },
        },
      ],
    },
  };
  assert.equal(selectBestTossupClues(georgeResponse, { answerline: "George" }), null);
  const exactWashington = selectBestTossupClues(georgeResponse, { answerline: "George Washington" });
  assert.equal(exactWashington.clue_subcategory, "American History");
  assert.equal(exactWashington.clue_difficulty, 3);
});

test("normalizes raw QBReader tossup into tossup-first pipeline row", () => {
  const row = normalizeQbreaderTossup({
    _id: "6a6975a9",
    question_sanitized: "First clue sentence with plenty of detail. (*) Second clue sentence for 10 points.",
    answer_sanitized: "Battle of Gettysburg [accept Gettysburg] (note)",
    category: "History",
    subcategory: "American History",
    difficulty: 5,
    set: { name: "2025 ACF", year: 2025 },
  });
  assert.equal(row.id, "qb_6a6975a9");
  assert.equal(row.qb_id, "6a6975a9");
  assert.equal(row.answerline, "Battle of Gettysburg");
  assert.equal(row.difficulty, 5);
  assert.equal(row.clues.length, 2);
});
