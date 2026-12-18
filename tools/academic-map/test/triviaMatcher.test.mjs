import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import ts from "typescript";

async function importTriviaMatcher() {
  const sourcePath = new URL("../../../src/academic/triviaMatcher.ts", import.meta.url);
  const source = await (await import("node:fs/promises")).readFile(sourcePath, "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      importsNotUsedAsValues: ts.ImportsNotUsedAsValues.Remove,
    },
  }).outputText;
  const dir = await mkdtemp(join(tmpdir(), "geolens-trivia-test-"));
  const out = join(dir, "triviaMatcher.mjs");
  await writeFile(out, js);
  return import(out);
}

test("matches trivia by pano id before coordinates", async () => {
  const { matchTriviaForRound } = await importTriviaMatcher();
  const index = {
    version: 1,
    byPanoId: { pano_a: "a" },
    items: {
      a: { id: "a", title: "A", answerline: "A", blurb: "A", approximationLevel: "exact", dropLat: 10, dropLng: 10, panoId: "pano_a" },
      b: { id: "b", title: "B", answerline: "B", blurb: "B", approximationLevel: "exact", dropLat: 0, dropLng: 0 },
    },
  };

  const match = matchTriviaForRound(index, { lat: 0, lng: 0, panoId: "pano_a" });
  assert.equal(match.item.id, "a");
  assert.equal(match.method, "panoId");
});

test("falls back to nearest coordinate match and ignores distant rounds", async () => {
  const { matchTriviaForRound } = await importTriviaMatcher();
  const index = {
    version: 1,
    byPanoId: {},
    items: {
      far: { id: "far", title: "Far", answerline: "Far", blurb: "Far", approximationLevel: "exact", dropLat: 41, dropLng: -87 },
      near: { id: "near", title: "Near", answerline: "Near", blurb: "Near", approximationLevel: "exact", dropLat: 41.0001, dropLng: -87.0001 },
    },
  };

  const match = matchTriviaForRound(index, { lat: 41.00011, lng: -87.00011 }, 100);
  assert.equal(match.item.id, "near");
  assert.equal(match.method, "coordinates");
  assert.ok(match.distanceMeters < 5);

  assert.equal(matchTriviaForRound(index, { lat: 0, lng: 0 }, 100), null);
});

async function importCurrentRoundResult() {
  const sourcePath = new URL("../../../src/capture/currentRoundResult.ts", import.meta.url);
  const source = await (await import("node:fs/promises")).readFile(sourcePath, "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
      importsNotUsedAsValues: ts.ImportsNotUsedAsValues.Remove,
    },
  }).outputText;
  const dir = await mkdtemp(join(tmpdir(), "geolens-round-test-"));
  const out = join(dir, "currentRoundResult.mjs");
  await writeFile(out, js);
  return import(out);
}

test("decodes hex-encoded GeoGuessr panoIds and detects round result state", async () => {
  const { decodePanoId, getActiveRoundLocation, getCurrentRoundResult, isRoundResultState } = await importCurrentRoundResult();
  const plainPano = "NnwvadsCj5SBgXXu4xYthw";
  const hexPano = Buffer.from(plainPano, "ascii").toString("hex");

  assert.equal(decodePanoId(hexPano), plainPano);
  assert.equal(decodePanoId(plainPano), plainPano);

  const inProgress = {
    state: "started",
    rounds: [{ lat: 41.88, lng: -87.64, panoId: hexPano }],
    player: { guesses: [] },
  };
  assert.equal(isRoundResultState(inProgress), false);
  const active = getActiveRoundLocation("tok123", inProgress);
  assert.equal(active.roundIndex, 0);
  assert.equal(active.panoId, plainPano);

  const afterGuess = {
    state: "started",
    rounds: [{ lat: 41.88, lng: -87.64, panoId: hexPano }],
    player: { guesses: [{ lat: 41.9, lng: -87.6 }] },
  };
  assert.equal(isRoundResultState(afterGuess), true);
  assert.equal(getActiveRoundLocation("tok123", afterGuess), null);

  const round = getCurrentRoundResult("tok123", afterGuess);
  assert.equal(round.roundIndex, 0);
  assert.equal(round.panoId, plainPano);
});
