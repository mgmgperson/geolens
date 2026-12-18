#!/usr/bin/env node
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  buildCandidate,
  distanceMeters,
  exportGeoGuessrLocations,
  exportTriviaIndex,
  normalizeTopic,
  readTopicRows,
  slugify,
} from "./core.mjs";

const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const STREETVIEW_METADATA = "https://maps.googleapis.com/maps/api/streetview/metadata";
const DEFAULT_OUT_DIR = "tools/academic-map/generated";
const EXTENSION_TRIVIA_ASSET = "src/assets/academic-map/trivia-index.min.json";
const STREETVIEW_SEARCH_RADII_M = [0, 75, 150, 300, 600, 1000, 1500, 2500];
const STREETVIEW_SEARCH_BEARINGS = [0, 45, 90, 135, 180, 225, 270, 315];

async function loadDotEnv(path = resolve(".env")) {
  if (!existsSync(path)) return;
  const text = await readFile(path, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] != null) continue;
    process.env[key] = rawValue
      .trim()
      .replace(/^(['"])(.*)\1$/, "$2");
  }
}

function parseArgs(argv) {
  const args = { out: DEFAULT_OUT_DIR, syncAsset: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--input") args.input = argv[++i];
    else if (arg === "--out") args.out = argv[++i];
    else if (arg === "--limit") args.limit = Number(argv[++i]);
    else if (arg === "--offline") args.offline = true;
    else if (arg === "--official-only") args.officialOnly = true;
    else if (arg === "--refresh" || arg === "--refresh-all") args.refresh = true;
    else if (arg === "--sync-asset") args.syncAsset = true;
    else if (arg === "--no-sync-asset") args.syncAsset = false;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!args.input) throw new Error("Usage: npm run academic:build -- --input <topics.csv|json|jsonl> [--out dir]");
  args.syncAsset = args.syncAsset ?? (args.out === DEFAULT_OUT_DIR);
  return args;
}

async function readJsonIfExists(path) {
  if (!existsSync(path)) return null;
  return JSON.parse(await readFile(path, "utf8"));
}

async function writeJson(path, value, pretty = true) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value, null, pretty ? 2 : 0) + "\n");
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
  return true;
}

async function cachedJson(cachePath, fetcher) {
  const cached = await readJsonIfExists(cachePath);
  if (cached) return cached;
  const value = await fetcher();
  await writeJson(cachePath, value);
  return value;
}

async function cachedStreetViewJson(cachePath, fetcher) {
  const cached = await readJsonIfExists(cachePath);
  const staleZeroResult = cached?.status === "ZERO_RESULTS" && !Array.isArray(cached.probes);
  if (cached && cached.status !== "REQUEST_DENIED" && !cached.legacySingleProbe && !staleZeroResult) return cached;
  const value = await fetcher();
  await writeJson(cachePath, value);
  return value;
}

function isOfficialStreetViewMetadata(response) {
  return typeof response?.copyright === "string" && response.copyright.includes("Google");
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      "Accept": "application/json",
      "User-Agent": "GeoLens academic-map MVP (personal project; contact via repository)",
    },
  });
  if (!res.ok) throw new Error(`${url} failed: ${res.status}`);
  return res.json();
}

function toRad(degrees) {
  return degrees * Math.PI / 180;
}

function toDeg(radians) {
  return radians * 180 / Math.PI;
}

function destinationPoint(origin, distanceM, bearingDeg) {
  if (distanceM === 0) return origin;
  const earthRadiusM = 6371008.8;
  const angularDistance = distanceM / earthRadiusM;
  const bearing = toRad(bearingDeg);
  const lat1 = toRad(origin.lat);
  const lng1 = toRad(origin.lng);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
    Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing)
  );
  const lng2 = lng1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2)
  );

  return {
    lat: toDeg(lat2),
    lng: ((toDeg(lng2) + 540) % 360) - 180,
  };
}

function buildStreetViewProbeRings(origin) {
  const rings = [];
  for (const radius of STREETVIEW_SEARCH_RADII_M) {
    if (radius === 0) {
      rings.push([{ ...origin, radius, bearing: 0 }]);
      continue;
    }
    const ring = [];
    for (const bearing of STREETVIEW_SEARCH_BEARINGS) {
      ring.push({ ...destinationPoint(origin, radius, bearing), radius, bearing });
    }
    rings.push(ring);
  }
  return rings;
}

async function fetchStreetViewMetadataAt(point, key) {
  const params = new URLSearchParams({
    location: `${point.lat},${point.lng}`,
    key,
  });
  return fetchJson(`${STREETVIEW_METADATA}?${params}`);
}

async function searchWikidataQuery(topic, cacheDir, query) {
  const params = new URLSearchParams({
    action: "wbsearchentities",
    language: "en",
    format: "json",
    limit: "5",
    search: query,
    origin: "*",
  });
  const cachePath = join(cacheDir, "wikidata", "search", `${topic.id}-${slugify(query)}.json`);
  const json = await cachedJson(cachePath, () => fetchJson(`${WIKIDATA_API}?${params}`));
  return json.search ?? [];
}

async function searchWikidata(topic, cacheDir) {
  const queries = [...new Set([topic.title, topic.answerline].filter(Boolean))];
  const results = [];
  for (const query of queries) {
    results.push(...await searchWikidataQuery(topic, cacheDir, query));
  }
  return results;
}

function getClaimCoordinate(entity, property) {
  const claims = entity?.claims?.[property];
  if (!Array.isArray(claims)) return null;
  for (const claim of claims) {
    const value = claim?.mainsnak?.datavalue?.value;
    if (typeof value?.latitude === "number" && typeof value?.longitude === "number") {
      return { lat: value.latitude, lng: value.longitude };
    }
  }
  return null;
}

function getClaimEntityIds(entity, property) {
  const claims = entity?.claims?.[property];
  if (!Array.isArray(claims)) return [];
  return claims
    .map((claim) => claim?.mainsnak?.datavalue?.value)
    .filter((value) => value?.["entity-type"] === "item" && typeof value.id === "string")
    .map((value) => value.id);
}

function isDisambiguationEntity(entity) {
  const description = entity?.descriptions?.en?.value?.toLowerCase() ?? "";
  if (description.includes("disambiguation")) return true;
  return getClaimEntityIds(entity, "P31").includes("Q4167410");
}

async function fetchWikidataEntity(qid, cacheDir) {
  const cachePath = join(cacheDir, "wikidata", "entities", `${qid}.json`);
  const params = new URLSearchParams({
    action: "wbgetentities",
    format: "json",
    ids: qid,
    props: "labels|descriptions|claims|sitelinks",
    languages: "en",
    sitefilter: "enwiki",
    origin: "*",
  });
  const json = await cachedJson(cachePath, () => fetchJson(`${WIKIDATA_API}?${params}`));
  return json.entities?.[qid];
}

async function getWikidataEntityForTopic(topic, cacheDir) {
  const attempted = new Set();
  const qids = [];
  if (topic.wikidata_qid) qids.push(topic.wikidata_qid);

  const searchResults = await searchWikidata(topic, cacheDir);
  for (const result of searchResults) {
    if (result?.id) qids.push(result.id);
  }

  for (const qid of qids) {
    if (!qid || attempted.has(qid)) continue;
    attempted.add(qid);
    const entity = await fetchWikidataEntity(qid, cacheDir);
    if (entity && !entity.missing && !isDisambiguationEntity(entity)) return { qid, entity };
    console.warn(`Wikidata entity ${qid} is missing or unusable for "${topic.answerline}"; trying next candidate`);
  }

  return null;
}

async function resolveCoordinateFromEntity(entity, cacheDir) {
  const direct = getClaimCoordinate(entity, "P625");
  if (direct) return { ...direct, source: "wikidata:P625" };

  const locationProperties = ["P276", "P706"];
  for (const property of locationProperties) {
    for (const linkedQid of getClaimEntityIds(entity, property)) {
      const linkedEntity = await fetchWikidataEntity(linkedQid, cacheDir);
      const linkedCoord = getClaimCoordinate(linkedEntity, "P625");
      if (linkedCoord) {
        return {
          ...linkedCoord,
          source: `wikidata:${property}->P625`,
          source_qid: linkedQid,
        };
      }
    }
  }

  return null;
}

async function enrichFromWikidata(topic, cacheDir) {
  const resolved = await getWikidataEntityForTopic(topic, cacheDir);
  if (!resolved) return {};

  const { qid, entity } = resolved;
  const coord = await resolveCoordinateFromEntity(entity, cacheDir);
  const enwiki = entity?.sitelinks?.enwiki?.title;
  const label = entity?.labels?.en?.value;
  const description = entity?.descriptions?.en?.value;

  return {
    wikidata_qid: qid,
    title: topic.title || label,
    wikipedia_title: topic.wikipedia_title || enwiki,
    source_url: topic.source_url || (enwiki ? `https://en.wikipedia.org/wiki/${encodeURIComponent(enwiki.replaceAll(" ", "_"))}` : undefined),
    blurb: topic.blurb || description,
    true_lat: topic.true_lat ?? coord?.lat,
    true_lng: topic.true_lng ?? coord?.lng,
    coordinate_source: coord?.source,
    coordinate_source_qid: coord?.source_qid,
  };
}

async function resolveStreetView(enrichment, topic, cacheDir, options = {}) {
  if (topic.drop_lat != null && topic.drop_lng != null) return {};
  if (topic.panoId) return {};
  if (enrichment.true_lat == null || enrichment.true_lng == null) return {};

  const key = process.env.GOOGLE_STREET_VIEW_API_KEY;
  if (!key) return {};

  const officialOnly = options.officialOnly || process.env.ACADEMIC_MAP_OFFICIAL_ONLY === "1";
  const cachePath = join(cacheDir, "streetview", `${topic.id}${officialOnly ? ".official" : ""}.json`);
  const origin = { lat: enrichment.true_lat, lng: enrichment.true_lng };
  const json = await cachedStreetViewJson(cachePath, async () => {
    const byPano = new Map();
    const probes = [];
    for (const ring of buildStreetViewProbeRings(origin)) {
      let acceptedInRing = false;
      for (const point of ring) {
        const response = await fetchStreetViewMetadataAt(point, key);
        probes.push({
          query: point,
          status: response.status,
          pano_id: response.pano_id,
          location: response.location,
          copyright: response.copyright,
          date: response.date,
          official: isOfficialStreetViewMetadata(response),
        });

        if (response.status !== "OK" || !response.pano_id || !response.location) continue;
        if (officialOnly && !isOfficialStreetViewMetadata(response)) continue;
        acceptedInRing = true;
        const candidate = {
          status: response.status,
          pano_id: response.pano_id,
          location: response.location,
          date: response.date,
          copyright: response.copyright,
          official: isOfficialStreetViewMetadata(response),
          query_radius_m: point.radius,
          query_bearing: point.bearing,
          distance_m: Math.round(distanceMeters(origin, response.location)),
        };

        const existing = byPano.get(response.pano_id);
        if (!existing || candidate.distance_m < existing.distance_m) {
          byPano.set(response.pano_id, candidate);
        }
      }
      if (acceptedInRing) break;
    }

    const best = [...byPano.values()].sort((a, b) => a.distance_m - b.distance_m)[0];
    if (!best) {
      return {
        status: "ZERO_RESULTS",
        official_only: officialOnly,
        search_radius_m: Math.max(...STREETVIEW_SEARCH_RADII_M),
        probes,
      };
    }

    return {
      ...best,
      official_only: officialOnly,
      search_radius_m: Math.max(...STREETVIEW_SEARCH_RADII_M),
      probes,
    };
  });

  if (json.status !== "OK") return {};
  return {
    drop_lat: json.location?.lat,
    drop_lng: json.location?.lng,
    panoId: json.pano_id,
    pano_date: json.date,
    pano_copyright: json.copyright,
    pano_official: json.official,
    streetview_official_only: officialOnly,
    streetview_query_radius_m: json.query_radius_m,
    streetview_search_radius_m: json.search_radius_m,
  };
}

async function enrichTopic(topic, cacheDir, options = {}) {
  if (options.offline) return {};
  const wikidata = await enrichFromWikidata(topic, cacheDir);
  const streetView = await resolveStreetView(wikidata, topic, cacheDir, options);
  return { ...wikidata, ...streetView };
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
    });
    candidates.push(buildCandidate(topic, enrichment));
    refreshed++;
  }

  candidates.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  const triviaIndex = exportTriviaIndex(candidates);
  await writeJson(candidatesPath, candidates);
  await writeJson(join(outDir, "geoguessr-locations.json"), exportGeoGuessrLocations(candidates));
  await writeJson(join(outDir, "trivia-index.min.json"), triviaIndex, false);

  if (args.syncAsset) {
    await writeJson(resolve(EXTENSION_TRIVIA_ASSET), triviaIndex, false);
  }

  console.log(
    `Wrote ${candidates.length} candidates to ${outDir} (${reused} reused, ${refreshed} refreshed)` +
    (args.syncAsset ? `; synced ${EXTENSION_TRIVIA_ASSET}` : "")
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
