#!/usr/bin/env node
import { join, resolve } from "node:path";
import {
  applyTopicOverride,
  buildCandidate,
  exportGeoGuessrLocations,
  exportTriviaIndex,
  exportTriviaIndexV2,
  exportUnresolvedReport,
  normalizeTopic,
  readTopicRows,
  summarizeExtract,
} from "./core.mjs";
import { resolveClueAnchorsForTopic } from "./clueAnchor.mjs";
import { createRateLimiter, loadDotEnv, readJsonIfExists, writeJson } from "./io.mjs";
import { fetchQbreaderCluesForTopic } from "./qbreader.mjs";
import {
  enrichFromWikidata,
  fetchWikipediaSummary,
  prefetchTopicsMetadata,
  resolveCapitalCoordinateForQid,
} from "./wikidata.mjs";
import { resolveStreetView } from "./streetview.mjs";

const DEFAULT_OUT_DIR = "tools/academic-map/generated";
const DEFAULT_OVERRIDES_PATH = "tools/academic-map/input/overrides.json";
const EXTENSION_TRIVIA_ASSET = "src/assets/academic-map/trivia-index.min.json";
const BUILD_TRIVIA_ASSET = "build/assets/academic-map/trivia-index.min.json";

function parseArgs(argv) {
  const args = { out: DEFAULT_OUT_DIR, overrides: DEFAULT_OVERRIDES_PATH, syncAsset: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--input") args.input = argv[++i];
    else if (arg === "--out") args.out = argv[++i];
    else if (arg === "--overrides") args.overrides = argv[++i];
    else if (arg === "--no-overrides") args.overrides = null;
    else if (arg === "--limit") args.limit = Number(argv[++i]);
    else if (arg === "--offline") args.offline = true;
    else if (arg === "--official-only") args.officialOnly = true;
    else if (arg === "--prefer-official") args.preferOfficial = true;
    else if (arg === "--include-people") args.includePeople = true;
    else if (arg === "--include-broad-polities") args.includeBroadPolities = true;
    else if (arg === "--clue-anchors") args.clueAnchors = true;
    else if (arg === "--index-v2") args.indexV2 = true;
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

function getCoverageMode(options) {
  if (options.preferOfficial) return "prefer_official";
  if (options.officialOnly || process.env.ACADEMIC_MAP_OFFICIAL_ONLY === "1") return "official_only";
  return "any";
}

function canReuseCandidate(candidate, options, hasOverride) {
  if (!candidate || hasOverride) return false;
  const desiredMode = getCoverageMode(options);
  const candidateMode = candidate.streetview_coverage_mode ?? (candidate.streetview_official_only ? "official_only" : "any");
  if (desiredMode === "official_only" && candidateMode !== "official_only") return false;
  if (desiredMode === "prefer_official" && candidateMode !== "prefer_official") {
    // Official playable candidates can be reused; `no_streetview` must be retried for photosphere fallback
    if (!(candidate.playable && candidate.pano_official === true)) return false;
  }
  if (desiredMode === "any" && candidateMode !== "any") return false;
  if (options.includePeople && candidate.resolution_status === "skipped_person") return false;
  if (!options.includePeople && candidate.entity_kind === "person" && candidate.playable) return false;
  if (options.includeBroadPolities && candidate.resolution_status === "skipped_broad_polity") return false;
  if (
    options.clueAnchors &&
    (candidate.resolution_status === "skipped_broad_polity" ||
      candidate.resolution_status === "no_coordinates" ||
      candidate.resolution_status === "no_streetview")
  ) {
    return false;
  }
  if (!options.clueAnchors && candidate.coordinate_source === "qbreader:clue_anchor") return false;
  if (!options.noClues && candidate.playable && !Array.isArray(candidate.clues)) return false;
  return true;
}

async function ensureWikipediaBlurb(wikidata, topic, cacheDir, rateLimiter) {
  if (!topic.blurb && wikidata.blurb_source !== "wikipedia" && wikidata.wikipedia_title) {
    const summary = await fetchWikipediaSummary(wikidata.wikipedia_title, cacheDir, rateLimiter).catch(() => null);
    const condensed = summarizeExtract(summary?.extract);
    if (condensed) {
      wikidata.blurb = condensed;
      wikidata.blurb_source = "wikipedia";
    }
  }
}

function hasPlayableDrop(merged, topic) {
  return Boolean(merged.panoId || topic.panoId) &&
    (merged.drop_lat ?? topic.drop_lat) != null &&
    (merged.drop_lng ?? topic.drop_lng) != null;
}

async function enrichTopic(topic, cacheDir, options = {}) {
  if (topic.exclude) return { excluded: true };
  if (options.offline) return {};
  let wikidata = await enrichFromWikidata(topic, cacheDir, {
    rateLimiter: options.wikiRateLimiter,
    includePeople: options.includePeople,
    includeBroadPolities: options.includeBroadPolities,
  });

  const svOptions = {
    officialOnly: options.officialOnly,
    preferOfficial: options.preferOfficial,
    rateLimiter: options.streetViewRateLimiter,
  };

  let clues = Array.isArray(topic.clues) && topic.clues.length > 0
    ? { clues: topic.clues, clues_source: topic.clues_source }
    : null;

  let streetView = await resolveStreetView(wikidata, topic, cacheDir, svOptions);
  let merged = { ...wikidata, ...streetView };

  // Fallback 1: If primary coord was missing OR had no Street View, walk concrete clue-anchored sites
  const canTryClueAnchors =
    options.clueAnchors &&
    !options.noClues &&
    !hasPlayableDrop(merged, topic) &&
    (wikidata.entity_kind !== "person" || options.includePeople);

  if (canTryClueAnchors) {
    if (!clues) {
      clues = await fetchQbreaderCluesForTopic(topic, cacheDir, options.qbreaderRateLimiter).catch(() => ({}));
    }
    if (Array.isArray(clues.clues) && clues.clues.length > 0) {
      const anchors = await resolveClueAnchorsForTopic(topic, clues.clues, cacheDir, {
        rateLimiter: options.wikiRateLimiter,
        refresh: options.refresh,
      });

      let firstAnchorCandidate = null;
      for (const anchor of anchors.slice(0, 5)) {
        const anchorData = {
          ...wikidata,
          true_lat: anchor.lat,
          true_lng: anchor.lng,
          coordinate_source: "qbreader:clue_anchor",
          coordinate_source_qid: anchor.qid,
          location_note: `Clue site: ${anchor.label}`,
        };
        if (!firstAnchorCandidate) firstAnchorCandidate = anchorData;
        const anchorSv = await resolveStreetView(anchorData, topic, cacheDir, svOptions);
        const anchorMerged = { ...anchorData, ...anchorSv };
        if (hasPlayableDrop(anchorMerged, topic)) {
          wikidata = anchorData;
          streetView = anchorSv;
          merged = anchorMerged;
          await ensureWikipediaBlurb(wikidata, topic, cacheDir, options.wikiRateLimiter);
          merged = { ...wikidata, ...streetView };
          break;
        }
      }

      if (!hasPlayableDrop(merged, topic) && wikidata.true_lat == null && firstAnchorCandidate) {
        wikidata = firstAnchorCandidate;
        merged = { ...wikidata, ...streetView };
      }
    }
  }

  // Fallback 2: For broad polities (e.g. Brazil, Algeria, Achaemenid Empire) still without a playable drop,
  // fall back to their Wikidata capital city (P36 -> P625)
  if (!hasPlayableDrop(merged, topic) && wikidata.wikidata_qid) {
    const capital = await resolveCapitalCoordinateForQid(
      wikidata.wikidata_qid,
      cacheDir,
      options.wikiRateLimiter
    ).catch(() => null);
    if (capital) {
      const capData = { ...wikidata, ...capital };
      const capSv = await resolveStreetView(capData, topic, cacheDir, svOptions);
      const capMerged = { ...capData, ...capSv };
      if (hasPlayableDrop(capMerged, topic)) {
        wikidata = capData;
        streetView = capSv;
        await ensureWikipediaBlurb(wikidata, topic, cacheDir, options.wikiRateLimiter);
        merged = { ...wikidata, ...streetView };
      }
    }
  }

  const isPlayable = hasPlayableDrop(merged, topic);
  if (clues == null) {
    clues = isPlayable && !options.noClues
      ? await fetchQbreaderCluesForTopic(topic, cacheDir, options.qbreaderRateLimiter).catch(() => ({}))
      : {};
  }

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
  const overridesRaw = args.overrides ? await readJsonIfExists(resolve(args.overrides)) : null;
  const overrides = overridesRaw && typeof overridesRaw === "object" ? overridesRaw : {};

  const wikiRateLimiter = createRateLimiter(500);
  const streetViewRateLimiter = createRateLimiter(50);
  const qbreaderRateLimiter = createRateLimiter(120);

  const resolvedTopics = selected.map((baseTopic) => {
    const override = overrides[baseTopic.id];
    return {
      topic: applyTopicOverride(baseTopic, override),
      hasOverride: Boolean(override),
    };
  });

  const topicsNeedingEnrichment = resolvedTopics
    .filter(({ topic, hasOverride }) => !canReuseCandidate(existingCandidates.get(topic.id), args, hasOverride))
    .map(({ topic }) => topic);

  if (!args.offline && topicsNeedingEnrichment.length > 0) {
    console.log(`Preparing ${topicsNeedingEnrichment.length}/${resolvedTopics.length} topics to refresh...`);
    await prefetchTopicsMetadata(topicsNeedingEnrichment, cacheDir, {
      rateLimiter: wikiRateLimiter,
      includePeople: args.includePeople,
      log: (msg) => console.log(msg),
    });
  }

  const candidates = [];
  let reused = 0;
  let refreshed = 0;
  let playableCount = 0;
  let lastProgressAt = Date.now();
  const total = resolvedTopics.length;

  for (let i = 0; i < total; i++) {
    const { topic, hasOverride } = resolvedTopics[i];
    const existing = existingCandidates.get(topic.id);
    if (canReuseCandidate(existing, args, hasOverride)) {
      candidates.push(existing);
      reused++;
      if (existing.playable) playableCount++;
    } else {
      const enrichment = await enrichTopic(topic, cacheDir, {
        offline: args.offline,
        officialOnly: args.officialOnly,
        preferOfficial: args.preferOfficial,
        includePeople: args.includePeople,
        includeBroadPolities: args.includeBroadPolities,
        clueAnchors: args.clueAnchors,
        noClues: args.noClues,
        refresh: args.refresh,
        wikiRateLimiter,
        streetViewRateLimiter,
        qbreaderRateLimiter,
      });
      const built = buildCandidate(topic, enrichment);
      candidates.push(built);
      refreshed++;
      if (built.playable) playableCount++;
    }

    const done = i + 1;
    const now = Date.now();
    if (done === total || done % 25 === 0 || now - lastProgressAt >= 5000) {
      console.log(
        `[${done}/${total}] playable=${playableCount} reused=${reused} refreshed=${refreshed} (last: ${topic.answerline})`
      );
      lastProgressAt = now;
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  const useV2 = Boolean(args.indexV2) || candidates.some((c) => Boolean(c.qb_id));
  const triviaIndex = useV2 ? exportTriviaIndexV2(candidates) : exportTriviaIndex(candidates);
  const unresolvedReport = exportUnresolvedReport(candidates);

  await writeJson(candidatesPath, candidates);
  await writeJson(join(outDir, "geoguessr-locations.json"), exportGeoGuessrLocations(candidates));
  await writeJson(join(outDir, "trivia-index.min.json"), triviaIndex, false);
  await writeJson(join(outDir, "unresolved.json"), unresolvedReport);

  if (args.syncAsset) {
    await writeJson(resolve(EXTENSION_TRIVIA_ASSET), triviaIndex, false);
    await writeJson(resolve(BUILD_TRIVIA_ASSET), triviaIndex, false);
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
