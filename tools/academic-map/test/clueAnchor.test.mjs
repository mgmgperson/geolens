import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { extractPlaceCandidatesFromClues, resolveClueAnchorForTopic } from "../src/clueAnchor.mjs";
import { classifyEntityKind } from "../src/wikidata.mjs";
import { writeJson } from "../src/io.mjs";

test("extracts explicit landmarks ahead of spatial phrases and filters stop words", () => {
  const clues = [
    "In January 1916, forces clashed in France near Paris and at the Battle of Verdun.",
    "Earlier, the Topkapi Palace was visited by diplomats from the Ottoman Empire.",
  ];
  const candidates = extractPlaceCandidatesFromClues(clues, "Ottoman Empire");
  const phrases = candidates.map((c) => c.phrase);

  assert.equal(candidates[0].phrase, "Battle of Verdun");
  assert.equal(candidates[0].specificity, "landmark");
  assert.ok(phrases.includes("Topkapi Palace"));
  assert.ok(phrases.includes("Paris"));
  assert.ok(!phrases.includes("January"));
  assert.ok(!phrases.includes("Ottoman Empire"));
});

test("resolves first concrete non-person, non-polity site from shared caches and caches anchor", async () => {
  const tempDir = await mkdtemp(join(tmpdir(), "geolens-clue-anchor-"));
  try {
    // Seed shared Wikipedia title cache for 3 candidates:
    // 1. "Napoleon" (person -> must be rejected)
    // 2. "France" (broad polity -> must be rejected)
    // 3. "Topkapi Palace" (concrete site with P625 -> must be selected!)
    await writeJson(join(tempDir, "wikipedia", "title", "napoleon.json"), {
      query: { pages: { "1": { pageid: 1, title: "Napoleon", pageprops: { wikibase_item: "Q517" } } } },
    });
    await writeJson(join(tempDir, "wikipedia", "title", "france.json"), {
      query: { pages: { "2": { pageid: 2, title: "France", pageprops: { wikibase_item: "Q142" } } } },
    });
    await writeJson(join(tempDir, "wikipedia", "title", "topkapi_palace.json"), {
      query: { pages: { "3": { pageid: 3, title: "Topkapi Palace", pageprops: { wikibase_item: "Q170495" } } } },
    });

    // Seed shared Wikidata entity cache
    await writeJson(join(tempDir, "wikidata", "entities", "Q517.json"), {
      entities: {
        Q517: {
          id: "Q517",
          labels: { en: { value: "Napoleon" } },
          claims: { P31: [{ mainsnak: { datavalue: { value: { "entity-type": "item", id: "Q5" } } } }] },
        },
      },
    });
    await writeJson(join(tempDir, "wikidata", "entities", "Q142.json"), {
      entities: {
        Q142: {
          id: "Q142",
          labels: { en: { value: "France" } },
          claims: {
            P31: [{ mainsnak: { datavalue: { value: { "entity-type": "item", id: "Q6256" } } } }],
            P625: [{ mainsnak: { datavalue: { value: { latitude: 47, longitude: 2 } } } }],
          },
        },
      },
    });
    await writeJson(join(tempDir, "wikidata", "entities", "Q170495.json"), {
      entities: {
        Q170495: {
          id: "Q170495",
          labels: { en: { value: "Topkapi Palace" } },
          sitelinks: { enwiki: { title: "Topkapi Palace" } },
          claims: {
            P31: [{ mainsnak: { datavalue: { value: { "entity-type": "item", id: "Q16560" } } } }],
            P625: [{ mainsnak: { datavalue: { value: { latitude: 41.0115, longitude: 28.9834 } } } }],
          },
        },
      },
    });

    const topic = { id: "ottoman_empire", answerline: "Ottoman Empire" };
    const clues = ["Ambassadors from Napoleon arrived in France before meeting at Topkapi Palace."];

    const resolved = await resolveClueAnchorForTopic(topic, clues, tempDir);
    assert.equal(resolved.coordinate_source, "qbreader:clue_anchor");
    assert.equal(resolved.coordinate_source_qid, "Q170495");
    assert.equal(resolved.location_note, "Clue site: Topkapi Palace");
    assert.equal(resolved.true_lat, 41.0115);
    assert.equal(resolved.true_lng, 28.9834);

    // Second call hits cache/clue-anchors/ottoman_empire.json directly
    const cachedAgain = await resolveClueAnchorForTopic(topic, clues, tempDir);
    assert.deepEqual(cachedAgain, resolved);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test("classifies cities with admin-1 P31 as concrete places and extracts Tier-3 proper nouns", () => {
  const bucharest = {
    id: "Q19660",
    claims: {
      P31: [
        { mainsnak: { datavalue: { value: { "entity-type": "item", id: "Q515" } } } },
        { mainsnak: { datavalue: { value: { "entity-type": "item", id: "Q10864048" } } } },
      ],
    },
  };
  assert.equal(classifyEntityKind(bucharest), "other");

  const candidates = extractPlaceCandidatesFromClues(
    ["Protests rocked Damascus and Tehran throughout the decade."],
    "1979 Iranian Revolution"
  );
  const phrases = candidates.map((c) => c.phrase);
  assert.ok(phrases.includes("Damascus"));
  assert.ok(phrases.includes("Tehran"));
  assert.ok(!phrases.includes("Protests"));
});
