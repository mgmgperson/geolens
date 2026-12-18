import { join } from "node:path";
import { slugify, summarizeExtract } from "./core.mjs";
import { cachedJson, fetchJson } from "./io.mjs";

const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const WIKIPEDIA_SUMMARY_API = "https://en.wikipedia.org/api/rest_v1/page/summary";
const HUMAN_QID = "Q5";
const DISAMBIGUATION_QID = "Q4167410";
const BROAD_POLITY_QIDS = new Set([
  "Q6256",    // country
  "Q3624078", // sovereign state
  "Q3024240", // historical country
  "Q48349",   // empire
  "Q164950",  // dynasty
]);

export function getClaimCoordinate(entity, property) {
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

export function getClaimEntityIds(entity, property) {
  const claims = entity?.claims?.[property];
  if (!Array.isArray(claims)) return [];
  return claims
    .map((claim) => claim?.mainsnak?.datavalue?.value)
    .filter((value) => value?.["entity-type"] === "item" && typeof value.id === "string")
    .map((value) => value.id);
}

export function isDisambiguationEntity(entity) {
  const description = entity?.descriptions?.en?.value?.toLowerCase() ?? "";
  if (description.includes("disambiguation")) return true;
  return getClaimEntityIds(entity, "P31").includes(DISAMBIGUATION_QID);
}

export function classifyEntityKind(entity) {
  const p31 = getClaimEntityIds(entity, "P31");
  if (p31.includes(HUMAN_QID)) return "person";
  if (p31.some((id) => BROAD_POLITY_QIDS.has(id))) return "broad_polity";
  return "other";
}

async function searchWikidataQuery(topic, cacheDir, query, rateLimiter) {
  const params = new URLSearchParams({
    action: "wbsearchentities",
    language: "en",
    format: "json",
    limit: "5",
    search: query,
    origin: "*",
  });
  const cachePath = join(cacheDir, "wikidata", "search", `${topic.id}-${slugify(query)}.json`);
  const json = await cachedJson(cachePath, () =>
    fetchJson(`${WIKIDATA_API}?${params}`, { rateLimiter })
  );
  return json.search ?? [];
}

async function searchWikidata(topic, cacheDir, rateLimiter) {
  const queries = [...new Set([topic.title, topic.answerline].filter(Boolean))];
  const results = [];
  for (const query of queries) {
    results.push(...await searchWikidataQuery(topic, cacheDir, query, rateLimiter));
  }
  return results;
}

export async function fetchWikidataEntity(qid, cacheDir, rateLimiter) {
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
  const json = await cachedJson(cachePath, () =>
    fetchJson(`${WIKIDATA_API}?${params}`, { rateLimiter })
  );
  return json.entities?.[qid];
}

async function getWikidataEntityForTopic(topic, cacheDir, rateLimiter) {
  const attempted = new Set();
  const qids = [];
  if (topic.wikidata_qid) qids.push(topic.wikidata_qid);

  const searchResults = await searchWikidata(topic, cacheDir, rateLimiter);
  for (const result of searchResults) {
    if (result?.id) qids.push(result.id);
  }

  for (const qid of qids) {
    if (!qid || attempted.has(qid)) continue;
    attempted.add(qid);
    const entity = await fetchWikidataEntity(qid, cacheDir, rateLimiter);
    if (entity && !entity.missing && !isDisambiguationEntity(entity)) {
      return { qid, entity };
    }
  }

  return null;
}

async function resolveCoordinateFromEntity(entity, cacheDir, rateLimiter) {
  const direct = getClaimCoordinate(entity, "P625");
  if (direct) return { ...direct, source: "wikidata:P625" };

  for (const property of ["P276", "P706"]) {
    for (const linkedQid of getClaimEntityIds(entity, property)) {
      const linkedEntity = await fetchWikidataEntity(linkedQid, cacheDir, rateLimiter);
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

async function fetchWikipediaSummary(enwikiTitle, cacheDir, rateLimiter) {
  if (!enwikiTitle) return null;
  const cachePath = join(cacheDir, "wikipedia", "summary", `${slugify(enwikiTitle)}.json`);
  const slug = encodeURIComponent(enwikiTitle.replaceAll(" ", "_"));
  const data = await cachedJson(cachePath, async () => {
    const res = await fetchJson(`${WIKIPEDIA_SUMMARY_API}/${slug}`, {
      rateLimiter,
      allowNotFound: true,
    });
    return res ?? { missing: true };
  });
  if (!data || data.missing || data.type === "disambiguation") return null;
  return data;
}

export async function enrichFromWikidata(topic, cacheDir, options = {}) {
  const { rateLimiter, includePeople = false, includeBroadPolities = false } = options;
  const resolved = await getWikidataEntityForTopic(topic, cacheDir, rateLimiter);
  if (!resolved) return {};

  const { qid, entity } = resolved;
  const entityKind = classifyEntityKind(entity);
  const enwiki = entity?.sitelinks?.enwiki?.title;
  const label = entity?.labels?.en?.value;
  const description = entity?.descriptions?.en?.value;
  const sourceUrl =
    topic.source_url ||
    (enwiki ? `https://en.wikipedia.org/wiki/${encodeURIComponent(enwiki.replaceAll(" ", "_"))}` : undefined);

  // Skip humans and whole countries/empires/dynasties for site-focused maps unless explicitly requested
  if ((entityKind === "person" && !includePeople) || (entityKind === "broad_polity" && !includeBroadPolities)) {
    return {
      wikidata_qid: qid,
      entity_kind: entityKind,
      title: topic.title || label,
      wikipedia_title: topic.wikipedia_title || enwiki,
      source_url: sourceUrl,
      blurb: topic.blurb || description,
      blurb_source: topic.blurb ? "input" : description ? "wikidata" : undefined,
    };
  }

  const coord = await resolveCoordinateFromEntity(entity, cacheDir, rateLimiter);

  let blurb = topic.blurb;
  let blurbSource = topic.blurb ? "input" : undefined;

  if (!blurb && enwiki && (coord || topic.true_lat != null)) {
    const summary = await fetchWikipediaSummary(enwiki, cacheDir, rateLimiter);
    const condensed = summarizeExtract(summary?.extract);
    if (condensed) {
      blurb = condensed;
      blurbSource = "wikipedia";
    }
  }

  if (!blurb && description) {
    blurb = description;
    blurbSource = "wikidata";
  }

  return {
    wikidata_qid: qid,
    entity_kind: entityKind,
    title: topic.title || label,
    wikipedia_title: topic.wikipedia_title || enwiki,
    source_url: sourceUrl,
    blurb,
    blurb_source: blurbSource,
    true_lat: topic.true_lat ?? coord?.lat,
    true_lng: topic.true_lng ?? coord?.lng,
    coordinate_source: coord?.source,
    coordinate_source_qid: coord?.source_qid,
  };
}
