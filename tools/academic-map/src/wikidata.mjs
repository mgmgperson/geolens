import { existsSync } from "node:fs";
import { join } from "node:path";
import { slugify, summarizeExtract } from "./core.mjs";
import { cachedJson, fetchJson, readJsonIfExists, writeJson } from "./io.mjs";

const WIKIMEDIA_BATCH_SIZE = 50;

const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const WIKIPEDIA_SUMMARY_API = "https://en.wikipedia.org/api/rest_v1/page/summary";
const HUMAN_QID = "Q5";
const DISAMBIGUATION_QID = "Q4167410";
const BROAD_POLITY_QIDS = new Set([
  "Q6256",     // country
  "Q3624078",  // sovereign state
  "Q3024240",  // historical country
  "Q7275",     // state
  "Q1048835",  // political territorial entity
  "Q48349",    // empire
  "Q164950",   // dynasty
  "Q13417114", // royal house
  "Q211503",   // noble family
  "Q131401",   // caliphate
  "Q417175",   // kingdom
  "Q127691",   // sultanate
  "Q171541",   // khanate
  "Q41710",    // ethnic group
  "Q5107",     // continent
  "Q35657",    // U.S. state
  "Q11828004", // province of Canada
  "Q16110",    // region of Italy
  "Q10864048", // first-level administrative division
  "Q82794",    // geographic region
  "Q1620908",  // historical region
]);
const BROAD_POLITY_DESC_RE = /\b(caliphate|dynasty|royal house|noble family|ethnic group|indigenous people|sovereign state|historical country|historical region)\b/i;
const BROAD_EVENT_QIDS = new Set([
  "Q198",      // war
  "Q168247",   // famine
  "Q180684",   // conflict
]);
const CITY_QIDS = new Set([
  "Q515",      // city
  "Q5119",     // capital city
  "Q1549591",  // big city
  "Q3957",     // town
  "Q532",      // village
  "Q1637706",  // million city
]);
const SPECIFIC_EVENT_QIDS = new Set([
  "Q178561",   // battle
  "Q188055",   // siege
  "Q131569",   // treaty
  "Q124757",   // riot / uprising
  "Q3199915",  // massacre
  "Q2022219",  // ecumenical council
  "Q1190554",  // occurrence / event
  "Q13418847", // historical event
  "Q10931",    // revolution
  "Q2022219",  // council
]);

const MODERN_SMALL_TOWN_DESC_RE = /\b(city in north dakota|city in iowa|census-designated place|unincorporated community)\b/i;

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
  const isSpecificEvent = p31.some((id) => SPECIFIC_EVENT_QIDS.has(id));
  const isCity = p31.some((id) => CITY_QIDS.has(id));
  if (p31.includes(HUMAN_QID)) return "person";
  if (isCity) return "other";
  if (p31.some((id) => BROAD_POLITY_QIDS.has(id))) return "broad_polity";
  if (p31.some((id) => BROAD_EVENT_QIDS.has(id)) && !isSpecificEvent) {
    return "broad_polity";
  }
  const desc = entity?.descriptions?.en?.value ?? "";
  if (!isSpecificEvent && BROAD_POLITY_DESC_RE.test(desc)) {
    return "broad_polity";
  }
  return "other";
}

function isEventLikeEntity(entity) {
  const p31 = getClaimEntityIds(entity, "P31");
  if (p31.some((id) => SPECIFIC_EVENT_QIDS.has(id))) return true;
  // Point in time (P585) or start time (P580) without being a polity/family indicates a dated event
  return Boolean(entity?.claims?.P585?.length || entity?.claims?.P580?.length);
}

function rankSearchResults(results) {
  return results
    .map((result, idx) => {
      const desc = result?.description ?? "";
      let score = -idx * 0.1;
      if (MODERN_SMALL_TOWN_DESC_RE.test(desc)) score -= 2;
      if (/disambiguation/i.test(desc)) score -= 10;
      return { result, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.result);
}

/**
 * Resolves a Wikipedia page title (following redirects) directly to its canonical Wikidata QID.
 * Returns null if the page is missing or is a disambiguation page.
 */
async function resolveWikipediaTitleToQid(title, cacheDir, rateLimiter) {
  if (!title) return null;
  const cachePath = join(cacheDir, "wikipedia", "title", `${slugify(title)}.json`);
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    redirects: "1",
    prop: "pageprops",
    ppprop: "wikibase_item|disambiguation",
    titles: title,
  });
  const json = await cachedJson(cachePath, () =>
    fetchJson(`${WIKIPEDIA_API}?${params}`, { rateLimiter })
  );
  const pages = Object.values(json?.query?.pages ?? {});
  for (const page of pages) {
    if (page?.missing != null) continue;
    if (page?.pageprops?.disambiguation != null) continue;
    if (typeof page?.pageprops?.wikibase_item === "string") {
      return page.pageprops.wikibase_item;
    }
  }
  return null;
}

/**
 * Searches English Wikipedia with optional category context (handles disambiguation titles like "Jamestown")
 * and returns candidate Wikidata QIDs in Wikipedia's relevance order.
 */
async function searchWikipediaQids(topic, cacheDir, rateLimiter) {
  const query = [topic.answerline, topic.category].filter(Boolean).join(" ").trim();
  if (!query) return [];
  const cachePath = join(cacheDir, "wikipedia", "search", `${topic.id}-${slugify(query)}.json`);
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    list: "search",
    srlimit: "5",
    srsearch: query,
  });
  const json = await cachedJson(cachePath, () =>
    fetchJson(`${WIKIPEDIA_API}?${params}`, { rateLimiter })
  );
  const titles = (json?.query?.search ?? []).map((item) => item?.title).filter(Boolean);
  const qids = [];
  for (const title of titles.slice(0, 3)) {
    const qid = await resolveWikipediaTitleToQid(title, cacheDir, rateLimiter);
    if (qid) qids.push(qid);
  }
  return qids;
}

async function searchWikidataQuery(topic, cacheDir, query, rateLimiter) {
  const params = new URLSearchParams({
    action: "wbsearchentities",
    language: "en",
    format: "json",
    limit: "5",
    search: query,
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

  // 1. Canonical English Wikipedia title/redirect lookup (e.g. "Philadelphia" -> PA, "Mecca" -> Saudi Arabia)
  for (const titleCandidate of [...new Set([topic.wikipedia_title, topic.title, topic.answerline].filter(Boolean))]) {
    const wikiQid = await resolveWikipediaTitleToQid(titleCandidate, cacheDir, rateLimiter);
    if (wikiQid) {
      qids.push(wikiQid);
      break;
    }
  }

  // 2. If no direct Wikipedia article (e.g. disambiguation like "Jamestown"), search Wikipedia with category context
  if (qids.length === 0) {
    const searchQids = await searchWikipediaQids(topic, cacheDir, rateLimiter);
    qids.push(...searchQids);
  }

  // 3. Fallback to Wikidata search
  if (qids.length === 0) {
    const searchResults = rankSearchResults(await searchWikidata(topic, cacheDir, rateLimiter));
    for (const result of searchResults) {
      if (result?.id) qids.push(result.id);
    }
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

const PERSON_LOCATION_PROPERTIES = [
  { property: "P19", label: "Birthplace" },
  { property: "P119", label: "Burial site" },
  { property: "P20", label: "Place of death" },
  { property: "P937", label: "Work location" },
];

async function resolvePersonCoordinate(entity, cacheDir, rateLimiter) {
  for (const { property, label } of PERSON_LOCATION_PROPERTIES) {
    for (const linkedQid of getClaimEntityIds(entity, property)) {
      const linkedEntity = await fetchWikidataEntity(linkedQid, cacheDir, rateLimiter);
      if (!linkedEntity || classifyEntityKind(linkedEntity) === "broad_polity") continue;
      const linkedCoord = getClaimCoordinate(linkedEntity, "P625");
      if (linkedCoord) {
        const placeLabel = linkedEntity?.labels?.en?.value;
        return {
          ...linkedCoord,
          source: `wikidata:${property}->P625`,
          source_qid: linkedQid,
          location_note: placeLabel ? `${label}: ${placeLabel}` : label,
        };
      }
    }
  }
  return null;
}

async function resolveCoordinateFromEntity(entity, entityKind, cacheDir, rateLimiter) {
  if (entityKind === "person") {
    return resolvePersonCoordinate(entity, cacheDir, rateLimiter);
  }

  const direct = getClaimCoordinate(entity, "P625");
  if (direct) return { ...direct, source: "wikidata:P625" };

  // Only follow indirect P276/P706 location links for dated/specific events (not families/organizations)
  if (!isEventLikeEntity(entity)) return null;

  for (const property of ["P276", "P706"]) {
    for (const linkedQid of getClaimEntityIds(entity, property)) {
      const linkedEntity = await fetchWikidataEntity(linkedQid, cacheDir, rateLimiter);
      if (classifyEntityKind(linkedEntity) === "broad_polity") continue;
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

export async function fetchWikipediaSummary(enwikiTitle, cacheDir, rateLimiter) {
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

/**
 * Resolves a broad polity's capital city (P36 -> P625) as a concrete city fallback
 * when no clue-anchored site is available or playable.
 */
export async function resolveCapitalCoordinateForQid(qid, cacheDir, rateLimiter) {
  if (!qid) return null;
  const entity = await fetchWikidataEntity(qid, cacheDir, rateLimiter);
  if (!entity || entity.missing) return null;

  for (const capitalQid of getClaimEntityIds(entity, "P36")) {
    const capitalEntity = await fetchWikidataEntity(capitalQid, cacheDir, rateLimiter);
    if (!capitalEntity || capitalEntity.missing) continue;
    const coord = getClaimCoordinate(capitalEntity, "P625");
    if (coord) {
      const label = capitalEntity?.labels?.en?.value;
      return {
        true_lat: coord.lat,
        true_lng: coord.lng,
        coordinate_source: "wikidata:P36->P625",
        coordinate_source_qid: capitalQid,
        location_note: label ? `Capital: ${label}` : "Capital city",
      };
    }
  }
  return null;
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

  const coord = await resolveCoordinateFromEntity(entity, entityKind, cacheDir, rateLimiter);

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
    location_note: topic.location_note || coord?.location_note,
  };
}

function chunkArray(items, size) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Maps a batched MediaWiki `action=query&redirects=1&prop=pageprops` response
 * back to each originally requested title (following normalizations and redirects).
 */
export function extractPagesByRequestedTitle(requestedTitles, queryResponse) {
  const normalized = new Map();
  for (const item of queryResponse?.query?.normalized ?? []) {
    if (item?.from && item?.to) normalized.set(item.from, item.to);
  }
  const redirects = new Map();
  for (const item of queryResponse?.query?.redirects ?? []) {
    if (item?.from && item?.to) redirects.set(item.from, item.to);
  }
  const pagesByTitle = new Map();
  for (const page of Object.values(queryResponse?.query?.pages ?? {})) {
    if (page?.title) pagesByTitle.set(page.title, page);
  }

  const resolved = new Map();
  for (const rawTitle of requestedTitles) {
    let current = normalized.get(rawTitle) ?? rawTitle;
    const seen = new Set([current]);
    while (redirects.has(current)) {
      const next = redirects.get(current);
      if (!next || seen.has(next)) break;
      seen.add(next);
      current = next;
    }
    const page = pagesByTitle.get(current) ?? { title: current, missing: "" };
    resolved.set(rawTitle, page);
  }
  return resolved;
}

export function extractQidFromTitleCache(cachedResponse) {
  const pages = Object.values(cachedResponse?.query?.pages ?? {});
  for (const page of pages) {
    if (page?.missing != null) continue;
    if (page?.pageprops?.disambiguation != null) continue;
    if (typeof page?.pageprops?.wikibase_item === "string") {
      return page.pageprops.wikibase_item;
    }
  }
  return null;
}

/**
 * Pre-warms `cache/wikipedia/title/<slug>.json` in batches of 50 titles per MediaWiki request.
 */
export async function prefetchWikipediaTitles(titles, cacheDir, rateLimiter, onProgress) {
  const uniqueBySlug = new Map();
  for (const title of titles) {
    if (!title) continue;
    const slug = slugify(title);
    if (!slug || uniqueBySlug.has(slug)) continue;
    const cachePath = join(cacheDir, "wikipedia", "title", `${slug}.json`);
    if (!existsSync(cachePath)) uniqueBySlug.set(slug, { title, cachePath });
  }

  const pending = [...uniqueBySlug.values()];
  if (pending.length === 0) return 0;

  const batches = chunkArray(pending, WIKIMEDIA_BATCH_SIZE);
  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      redirects: "1",
      prop: "pageprops",
      ppprop: "wikibase_item|disambiguation",
      titles: batch.map((item) => item.title).join("|"),
    });
    const json = await fetchJson(`${WIKIPEDIA_API}?${params}`, { rateLimiter });
    const byTitle = extractPagesByRequestedTitle(batch.map((item) => item.title), json);
    for (const item of batch) {
      const page = byTitle.get(item.title) ?? { title: item.title, missing: "" };
      const pageKey = page.pageid != null ? String(page.pageid) : "-1";
      await writeJson(item.cachePath, { query: { pages: { [pageKey]: page } } });
    }
    onProgress?.(i + 1, batches.length, pending.length);
  }
  return pending.length;
}

/**
 * Pre-warms `cache/wikidata/entities/<qid>.json` in batches of 50 QIDs per `wbgetentities` request.
 */
export async function prefetchWikidataEntities(qids, cacheDir, rateLimiter, onProgress) {
  const uncached = [];
  const seen = new Set();
  for (const qid of qids) {
    if (!qid || seen.has(qid)) continue;
    seen.add(qid);
    const cachePath = join(cacheDir, "wikidata", "entities", `${qid}.json`);
    if (!existsSync(cachePath)) uncached.push({ qid, cachePath });
  }

  if (uncached.length === 0) return 0;

  const batches = chunkArray(uncached, WIKIMEDIA_BATCH_SIZE);
  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    const params = new URLSearchParams({
      action: "wbgetentities",
      format: "json",
      ids: batch.map((item) => item.qid).join("|"),
      props: "labels|descriptions|claims|sitelinks",
      languages: "en",
      sitefilter: "enwiki",
    });
    const json = await fetchJson(`${WIKIDATA_API}?${params}`, { rateLimiter });
    for (const item of batch) {
      const entity = json?.entities?.[item.qid] ?? { id: item.qid, missing: "" };
      await writeJson(item.cachePath, { entities: { [item.qid]: entity } });
    }
    onProgress?.(i + 1, batches.length, uncached.length);
  }
  return uncached.length;
}

/**
 * Batch-prefetches Wikipedia titles, Wikidata entities, and linked place entities
 * (50 items per API call) so large cold builds run 5-10x faster while populating the same disk cache.
 */
export async function prefetchTopicsMetadata(topics, cacheDir, options = {}) {
  const { rateLimiter, includePeople = false, log } = options;
  if (!topics.length) return;

  // Stage 1: Batch Wikipedia title -> QID
  const titles = [];
  for (const topic of topics) {
    if (topic.exclude || topic.wikidata_qid) continue;
    const candidate = topic.wikipedia_title || topic.title || topic.answerline;
    if (candidate) titles.push(candidate);
  }
  await prefetchWikipediaTitles(titles, cacheDir, rateLimiter, (done, total, count) => {
    log?.(`[prefetch] Wikipedia titles: batch ${done}/${total} (${count} uncached)`);
  });

  // Stage 2: Collect resolved QIDs from disk cache and batch-fetch Wikidata entities
  const qids = new Set();
  for (const topic of topics) {
    if (topic.exclude) continue;
    if (topic.wikidata_qid) {
      qids.add(topic.wikidata_qid);
      continue;
    }
    const candidate = topic.wikipedia_title || topic.title || topic.answerline;
    if (!candidate) continue;
    const cachePath = join(cacheDir, "wikipedia", "title", `${slugify(candidate)}.json`);
    const cached = await readJsonIfExists(cachePath);
    const qid = extractQidFromTitleCache(cached);
    if (qid) qids.add(qid);
  }

  await prefetchWikidataEntities([...qids], cacheDir, rateLimiter, (done, total, count) => {
    log?.(`[prefetch] Wikidata entities: batch ${done}/${total} (${count} uncached)`);
  });

  // Stage 3: Collect linked place QIDs (P19/P119/P20/P937 for people; P276/P706 for events) and batch-fetch
  const linkedQids = new Set();
  for (const qid of qids) {
    const cachePath = join(cacheDir, "wikidata", "entities", `${qid}.json`);
    const cached = await readJsonIfExists(cachePath);
    const entity = cached?.entities?.[qid];
    if (!entity || entity.missing || isDisambiguationEntity(entity)) continue;

    const kind = classifyEntityKind(entity);
    if (kind === "person" && includePeople) {
      for (const { property } of PERSON_LOCATION_PROPERTIES) {
        const ids = getClaimEntityIds(entity, property);
        if (ids[0]) linkedQids.add(ids[0]);
      }
    } else if (kind === "other" && !getClaimCoordinate(entity, "P625") && isEventLikeEntity(entity)) {
      for (const property of ["P276", "P706"]) {
        for (const linkedId of getClaimEntityIds(entity, property).slice(0, 2)) {
          linkedQids.add(linkedId);
        }
      }
    }
  }

  await prefetchWikidataEntities([...linkedQids], cacheDir, rateLimiter, (done, total, count) => {
    log?.(`[prefetch] Linked place entities: batch ${done}/${total} (${count} uncached)`);
  });
}
