#!/usr/bin/env node
import { join, resolve } from "node:path";
import {
  buildCandidate,
  exportGeoGuessrLocations,
  exportTriviaIndex,
  exportUnresolvedReport,
  normalizeTopic,
  readTopicRows,
} from "./core.mjs";
import { createRateLimiter, loadDotEnv, readJsonIfExists, writeJson } from "./io.mjs";
import { fetchQbreaderCluesForTopic } from "./qbreader.mjs";
import { enrichFromWikidata } from "./wikidata.mjs";
import { resolveStreetView } from "./streetview.mjs";

const DEFAULT_OUT_DIR = "tools/academic-map/generated";
const EXTENSION_TRIVIA_ASSET = "src/assets/academic-map/trivia-index.min.json";

function parseArgs(argv) {
  const args = { out: DEFAULT_OUT_DIR, syncAsset: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--input") args.input = argv[++i];
    else if (arg === "--out") args.out = argv[++i];
    else if (arg === "--limit") args.limit = Number(argv[++i]);
    else if (arg === "--offline") args.offline = true;
    else if (arg === "--official-only") args.officialOnly = true;
    else if (arg === "--include-people") args.includePeople = true;
    else if (arg === "--include-broad-polities") args.includeBroadPolities = true;
    else if (arg === "--no-clues") args.noClues = true;
    else if (arg === "--refresh" || arg === "--refresh-all") args.refresh = true;
    else if (arg === "--sync-asset") args.syncAsset = true;
    else if (arg === "--no-sync-asset") args.syncAsset = false;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!args.input) {
    throw new Error("Usage: npm run academic:build -- --input <topics.csv|json|jsonl> [--out dir]");
  }
  args.syncAsset = args.syncAsset ?? (args.out === DEFAULT_OUT_DIR);
  return args;
}

async function readExistingCandidates(path) {
  const existing = await readJsonIfExists(path);
  if (!Array.isArray(existing)) return new Map();
  return new Map(existing.filter((candidate) => candidate?.id).map((candidate) => [candidate.id, candidate]));
}

function canReuseCandidate(candidate, options) {
  if (!candidate) return false;
  const officialOnly = options.officialOnly || process.env.ACADEMIC_MAP_OFFICIAL_ONLY === "1";
  if (officialOnly && candidate.streetview_official_only !== true) return false;
  if (!officialOnly && candidate.streetview_official_only === true) return false;
  if (options.includePeople && candidate.resolution_status === "skipped_person") return false;
  if (options.includeBroadPolities && candidate.resolution_status === "skipped_broad_polity") return false;
  if (!options.noClues && candidate.playable && !Array.isArray(candidate.clues)) return false;
  return true;
}

async function enrichTopic(topic, cacheDir, options = {}) {
  if (options.offline) return {};
  const wikidata = await enrichFromWikidata(topic, cacheDir, {
    rateLimiter: options.wikiRateLimiter,
    includePeople: options.includePeople,
    includeBroadPolities: options.includeBroadPolities,
  });
  const streetView = await resolveStreetView(wikidata, topic, cacheDir, {
    officialOnly: options.officialOnly,
    rateLimiter: options.streetViewRateLimiter,
  });
  const merged = { ...wikidata, ...streetView };
  const isPlayable = Boolean(merged.panoId || topic.panoId) &&
    (merged.drop_lat ?? topic.drop_lat) != null &&
    (merged.drop_lng ?? topic.drop_lng) != null;

  const clues = isPlayable && !options.noClues
    ? await fetchQbreaderCluesForTopic(topic, cacheDir, options.qbreaderRateLimiter).catch(() => ({}))
    : {};

  return { ...merged, ...clues };
}

async function main() {
  await loadDotEnv();
  const args = parseArgs(process.argv.slice(2));
  const outDir = resolve(args.out);
  const candidatesPath = join(outDir, "candidates.json");
  const cacheDir = join(outDir, "..", "cache");
  const rows = await readTopicRows(resolve(args.input));
  const topics = rows.map((row, idx) => normalizeTopic(row, idx));
  const selected = Number.isFinite(args.limit) ? topics.slice(0, args.limit) : topics;
  const existingCandidates = args.refresh ? new Map() : await readExistingCandidates(candidatesPath);

  const wikiRateLimiter = createRateLimiter(500);
  const streetViewRateLimiter = createRateLimiter(50);
  const qbreaderRateLimiter = createRateLimiter(120);

  const candidates = [];
  let reused = 0;
  let refreshed = 0;
  for (const topic of selected) {
    const existing = existingCandidates.get(topic.id);
    if (canReuseCandidate(existing, args)) {
      candidates.push(existing);
      reused++;
      continue;
    }

    const enrichment = await enrichTopic(topic, cacheDir, {
      offline: args.offline,
      officialOnly: args.officialOnly,
      includePeople: args.includePeople,
      includeBroadPolities: args.includeBroadPolities,
      noClues: args.noClues,
      wikiRateLimiter,
      streetViewRateLimiter,
      qbreaderRateLimiter,
    });
    candidates.push(buildCandidate(topic, enrichment));
    refreshed++;
  }

  candidates.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  const triviaIndex = exportTriviaIndex(candidates);
  const unresolvedReport = exportUnresolvedReport(candidates);

  await writeJson(candidatesPath, candidates);
  await writeJson(join(outDir, "geoguessr-locations.json"), exportGeoGuessrLocations(candidates));
  await writeJson(join(outDir, "trivia-index.min.json"), triviaIndex, false);
  await writeJson(join(outDir, "unresolved.json"), unresolvedReport);

  if (args.syncAsset) {
    await writeJson(resolve(EXTENSION_TRIVIA_ASSET), triviaIndex, false);
  }

  const statusSummary = Object.entries(unresolvedReport.counts)
    .map(([status, count]) => `${status}=${count}`)
    .join(", ");

  console.log(
    `Wrote ${candidates.length} candidates to ${outDir} (${reused} reused, ${refreshed} refreshed; ${statusSummary})` +
    (args.syncAsset ? `; synced ${EXTENSION_TRIVIA_ASSET}` : "")
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
