import { join } from "node:path";
import { slugify } from "./core.mjs";
import { readJsonIfExists, writeJson } from "./io.mjs";
import {
  classifyEntityKind,
  extractQidFromTitleCache,
  getClaimCoordinate,
  isDisambiguationEntity,
  prefetchWikidataEntities,
  prefetchWikipediaTitles,
} from "./wikidata.mjs";

const MAX_CANDIDATES_PER_TOPIC = 20;
const ANCHOR_CACHE_VERSION = 2;

const STOP_PHRASES = new Set([
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "this", "these", "that", "those", "the", "for", "during", "after", "before",
  "under", "following", "instead", "however", "although", "while", "later",
  "earlier", "because", "despite", "within", "between", "through", "across",
  "world_war_i", "world_war_ii", "first_world_war", "second_world_war",
  "cold_war", "middle_ages", "renaissance", "enlightenment", "reformation",
  "congress", "senate", "parliament", "house", "court", "supreme_court",
  "united_nations", "european_union", "nato", "allies", "axis",
]);

const PROPER_PHRASE = "[A-Z][A-Za-z'’-]+(?:\\s+(?:of|de|del|da|di|la|le|von|van|al-|the|[A-Z][A-Za-z'’-]+)){0,3}";

const LANDMARK_PATTERNS = [
  new RegExp(
    `\\b((?:Battle|Siege|Treaty|Peace|Congress|Council|Massacre|Uprising|Palace|Cathedral|Abbey|Castle|Fort|Mount|University|Bridge|Square|Wall|Temple|Mosque|Basilica|Port|Harbor|Canal|Dam|Strait|Bay|Island|Peninsula|Valley|Pass)\\s+of\\s+(?:the\\s+)?${PROPER_PHRASE})`,
    "g"
  ),
  new RegExp(
    `\\b((?:Fort|Mount|Lake|Cape|Port|Saint|St\\.)\\s+[A-Z][A-Za-z'’-]+(?:\\s+[A-Z][A-Za-z'’-]+){0,2})`,
    "g"
  ),
  new RegExp(
    `\\b([A-Z][A-Za-z'’-]+(?:\\s+[A-Z][A-Za-z'’-]+){0,2}\\s+(?:Palace|Cathedral|Abbey|Castle|University|Bridge|Square|Museum|Memorial|Monument|Library|Hall|Tower|Basilica|Mosque|Temple|Church|Synagogue|Capitol|Prison|Station|Harbor|Port|Dam|Canal|Battlefield|Cemetery|Arch|Gate|Park|Plaza|Theatre|Theater|Opera|Stadium|Mill))\\b`,
    "g"
  ),
];

const SPATIAL_PATTERN = new RegExp(
  `\\b(?:at|in|near|outside|from|captured|besieged|marched on|signed at|held at|held in|born in|died in|buried at|located in)\\s+(?:the\\s+)?(${PROPER_PHRASE})`,
  "g"
);

// Tier-3 fallback: general capitalized proper-noun phrases (strictly verified on Wikidata as non-person, non-polity P625 sites)
const GENERAL_PROPER_PATTERN = new RegExp(`\\b(${PROPER_PHRASE})`, "g");

function cleanCandidatePhrase(raw) {
  return String(raw ?? "")
    .replace(/['’]s\b/g, "")
    .replace(/\s+(?:of|de|del|da|di|la|le|von|van|the)$/i, "")
    .replace(/^[\s,.;:!?'"“”‘’()]+|[\s,.;:!?'"“”‘’()]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts concrete place/landmark candidate phrases from QBReader pyramidal clues.
 * Ranks explicit landmarks/events ahead of general spatial-preposition phrases.
 */
export function extractPlaceCandidatesFromClues(clues, answerline = "") {
  if (!Array.isArray(clues) || clues.length === 0) return [];
  const answerSlug = slugify(answerline);
  const landmarks = [];
  const spatials = [];
  const generals = [];
  const seen = new Set();

  function addCandidate(rawPhrase, clueIndex, specificity) {
    const phrase = cleanCandidatePhrase(rawPhrase);
    const slug = slugify(phrase);
    if (!phrase || phrase.length < 3 || !slug) return;
    if (STOP_PHRASES.has(slug)) return;
    if (answerSlug && slug === answerSlug) return;
    if (seen.has(slug)) return;
    seen.add(slug);
    const entry = { phrase, slug, clueIndex, specificity };
    if (specificity === "landmark") landmarks.push(entry);
    else if (specificity === "spatial") spatials.push(entry);
    else generals.push(entry);
  }

  clues.forEach((clue, clueIndex) => {
    const text = String(clue ?? "");
    for (const pattern of LANDMARK_PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(text)) !== null) {
        addCandidate(match[1], clueIndex, "landmark");
      }
    }
    SPATIAL_PATTERN.lastIndex = 0;
    let match;
    while ((match = SPATIAL_PATTERN.exec(text)) !== null) {
      addCandidate(match[1], clueIndex, "spatial");
    }
    GENERAL_PROPER_PATTERN.lastIndex = 0;
    while ((match = GENERAL_PROPER_PATTERN.exec(text)) !== null) {
      // Skip sentence-initial single words (often capitalized non-proper words like "During", "After")
      if (match.index === 0 && !match[1].includes(" ")) continue;
      addCandidate(match[1], clueIndex, "general");
    }
  });

  return [...landmarks, ...spatials, ...generals].slice(0, MAX_CANDIDATES_PER_TOPIC);
}

/**
 * Resolves all concrete physical sites (non-person, non-broad-polity with direct P625 coords)
 * from a topic's QBReader clues, in priority order.
 */
export async function resolveClueAnchorsForTopic(topic, clues, cacheDir, options = {}) {
  const { rateLimiter, refresh = false } = options;
  if (!Array.isArray(clues) || clues.length === 0) return [];

  const cachePath = join(cacheDir, "clue-anchors", `${topic.id}.json`);
  let record = refresh ? null : await readJsonIfExists(cachePath);
  if (record && record.v !== ANCHOR_CACHE_VERSION && !record.anchor) {
    record = null;
  }

  if (!record) {
    const candidates = extractPlaceCandidatesFromClues(clues, topic.answerline);
    const phrases = candidates.map((c) => c.phrase);

    // Batch-warm shared Wikipedia title cache for all candidates in 1 API call
    if (phrases.length > 0) {
      await prefetchWikipediaTitles(phrases, cacheDir, rateLimiter);
    }

    const candidateQids = [];
    const qidBySlug = new Map();
    for (const c of candidates) {
      const titleCache = await readJsonIfExists(join(cacheDir, "wikipedia", "title", `${c.slug}.json`));
      const qid = extractQidFromTitleCache(titleCache);
      if (qid) {
        qidBySlug.set(c.slug, qid);
        candidateQids.push(qid);
      }
    }

    // Batch-warm shared Wikidata entity cache for all resolved QIDs in 1 API call
    if (candidateQids.length > 0) {
      await prefetchWikidataEntities(candidateQids, cacheDir, rateLimiter);
    }

    const anchors = [];
    const seenQids = new Set();
    for (const c of candidates) {
      const qid = qidBySlug.get(c.slug);
      if (!qid || seenQids.has(qid)) continue;
      seenQids.add(qid);

      const entityCache = await readJsonIfExists(join(cacheDir, "wikidata", "entities", `${qid}.json`));
      const entity = entityCache?.entities?.[qid];
      if (!entity || entity.missing || isDisambiguationEntity(entity)) continue;

      const kind = classifyEntityKind(entity);
      if (kind === "person" || kind === "broad_polity") continue;

      const coord = getClaimCoordinate(entity, "P625");
      if (!coord) continue;

      const label = entity?.labels?.en?.value || c.phrase;
      const enwiki = entity?.sitelinks?.enwiki?.title;
      anchors.push({
        qid,
        label,
        ...(enwiki ? { wikipedia_title: enwiki } : {}),
        phrase: c.phrase,
        clueIndex: c.clueIndex,
        specificity: c.specificity,
        lat: coord.lat,
        lng: coord.lng,
      });
    }

    record = {
      v: ANCHOR_CACHE_VERSION,
      topic_id: topic.id,
      candidates: candidates.map((c) => c.phrase),
      anchor: anchors[0] ?? null,
      anchors,
    };
    await writeJson(cachePath, record);
  }

  return Array.isArray(record?.anchors) ? record.anchors : record?.anchor ? [record.anchor] : [];
}

export async function resolveClueAnchorForTopic(topic, clues, cacheDir, options = {}) {
  const anchors = await resolveClueAnchorsForTopic(topic, clues, cacheDir, options);
  const first = anchors[0];
  if (!first) return {};
  return {
    true_lat: first.lat,
    true_lng: first.lng,
    coordinate_source: "qbreader:clue_anchor",
    coordinate_source_qid: first.qid,
    location_note: `Clue site: ${first.label}`,
  };
}
