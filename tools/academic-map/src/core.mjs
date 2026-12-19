import { readFile } from "node:fs/promises";

const EARTH_RADIUS_M = 6371008.8;

export function normalizeAnswerline(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .replace(/^[\s"'“”‘’]+|[\s"'“”‘’]+$/g, "")
    .trim();
}

/**
 * Cleans QBReader/quizbowl formatted answerlines for Wikidata/Wikipedia lookup:
 * strips HTML tags, [accept/or/prompt ...] directives, (accept/or/prompt ...) notes,
 * and extra whitespace.
 */
export function cleanQuizbowlAnswerline(value) {
  return normalizeAnswerline(
    String(value ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\((?:accept|or|prompt|do not accept|anti-prompt|also accept)[^)]*\)/gi, " ")
      .replace(/\s+([,.;:!?])/g, "$1")
      .replace(/[\s,;:-]+$/g, "")
  );
}

const COMMON_ABBREV_RE = /\b(?:St|Dr|Mr|Mrs|Ms|Prof|Jr|Sr|Gen|Col|Capt|Lt|Pres|Gov|Sen|Rep|Rev|Mt|Ft|No|Vol|vs|v|ca|c|etc|U\.S|U\.K|A\.D|B\.C|B\.C\.E|C\.E)\.$/i;
const SINGLE_INITIAL_RE = /\b[A-Z]\.$/;

/**
 * Splits a QBReader tossup question into progressive pyramidal sentence clues.
 * Strips HTML tags and (*) power marks while avoiding splits on common abbreviations.
 */
export function splitTossupIntoClues(questionText, maxClues = 15) {
  const cleaned = String(questionText ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\(\*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return [];

  const tokens = cleaned.split(/\s+/);
  const clues = [];
  let current = [];

  for (const token of tokens) {
    current.push(token);
    const endsSentence = /[.!?]["”’')\]]*$/.test(token);
    if (!endsSentence) continue;

    const bare = token.replace(/["”’')\]]+$/, "");
    if (bare.endsWith("...") || bare.endsWith("…")) continue;
    if (COMMON_ABBREV_RE.test(bare) || SINGLE_INITIAL_RE.test(bare)) continue;

    const sentence = current.join(" ").trim();
    if (sentence.length >= 20) {
      clues.push(sentence);
      current = [];
      if (clues.length >= maxClues) break;
    }
  }

  if (current.length && clues.length < maxClues) {
    const tail = current.join(" ").trim();
    if (tail.length >= 15) clues.push(tail);
  }

  return clues;
}

/**
 * Splits text into complete sentences without breaking on decimals (e.g. "3.1"),
 * common abbreviations ("U.S.", "St."), or periods inside parentheses.
 */
export function splitIntoSentences(text) {
  const clean = normalizeAnswerline(text);
  if (!clean) return [];

  const tokens = clean.split(/\s+/);
  const sentences = [];
  let current = [];
  let parenDepth = 0;

  for (const token of tokens) {
    current.push(token);
    for (const ch of token) {
      if (ch === "(") parenDepth++;
      else if (ch === ")" && parenDepth > 0) parenDepth--;
    }

    if (parenDepth > 0) continue;
    const endsSentence = /[.!?]["”’')\]]*$/.test(token);
    if (!endsSentence) continue;

    const bare = token.replace(/["”’')\]]+$/, "");
    if (bare.endsWith("...") || bare.endsWith("…")) continue;
    if (COMMON_ABBREV_RE.test(bare) || SINGLE_INITIAL_RE.test(bare)) continue;

    sentences.push(current.join(" ").trim());
    current = [];
  }

  if (current.length) {
    sentences.push(current.join(" ").trim());
  }

  return sentences;
}

/**
 * Condenses a Wikipedia summary extract into 1–2 complete sentences within maxChars.
 * Stops after the first sentence if it is already substantial (>= 140 chars).
 */
export function summarizeExtract(extract, maxChars = 260) {
  const clean = normalizeAnswerline(extract);
  if (!clean) return "";

  const sentences = splitIntoSentences(clean);
  let out = "";
  for (const sentence of sentences) {
    if (!sentence) continue;
    const next = out ? `${out} ${sentence}` : sentence;
    if (next.length <= maxChars) {
      out = next;
      if (out.length >= 140) break;
    } else {
      break;
    }
  }
  if (out) return out;

  const slice = clean.slice(0, maxChars - 1);
  const lastSpace = slice.lastIndexOf(" ");
  return `${(lastSpace > 40 ? slice.slice(0, lastSpace) : slice).trimEnd()}…`;
}

export function slugify(value) {
  return normalizeAnswerline(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (quoted) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }

  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }

  const [header = [], ...body] = rows.filter((r) => r.some((v) => v.trim()));
  const keys = header.map((h) => h.trim());
  return body.map((values) => {
    const out = {};
    keys.forEach((key, idx) => {
      out[key] = values[idx]?.trim() ?? "";
    });
    return out;
  });
}

export async function readTopicRows(inputPath) {
  const text = await readFile(inputPath, "utf8");
  if (inputPath.endsWith(".jsonl")) {
    return text
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  }
  if (inputPath.endsWith(".json")) {
    const json = JSON.parse(text);
    if (!Array.isArray(json)) throw new Error("JSON topic input must be an array");
    return json;
  }
  return parseCsv(text);
}

function num(value) {
  const n = typeof value === "number" ? value : value === "" || value == null ? NaN : Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export function normalizeTopic(row, index = 0) {
  const rawAnswerline = normalizeAnswerline(row.raw_answerline ?? row.answerline ?? row.answer ?? row.topic ?? row.title);
  const answerline = cleanQuizbowlAnswerline(row.answerline ?? row.answer ?? row.topic ?? row.title);
  if (!answerline) throw new Error(`Topic row ${index + 1} is missing answerline`);

  const frequency = num(row.frequency);
  const frequencySource = row.frequency_source || row.frequencySource || (frequency != null ? "qbreader" : undefined);

  return {
    id: row.id || slugify(answerline),
    ...(row.qb_id ? { qb_id: String(row.qb_id) } : {}),
    answerline,
    ...(rawAnswerline && rawAnswerline !== answerline ? { raw_answerline: rawAnswerline } : {}),
    title: normalizeAnswerline(row.title || answerline),
    category: normalizeAnswerline(row.category),
    subcategory: normalizeAnswerline(row.subcategory),
    ...(num(row.difficulty) != null ? { difficulty: num(row.difficulty) } : {}),
    ...(Array.isArray(row.clues) && row.clues.length ? { clues: row.clues } : {}),
    ...(row.clues_source ? { clues_source: String(row.clues_source) } : {}),
    frequency,
    frequency_source: frequencySource,
    wikidata_qid: normalizeAnswerline(row.wikidata_qid || row.wikidataQid || row.qid),
    wikipedia_title: normalizeAnswerline(row.wikipedia_title || row.wikipediaTitle),
    source_url: normalizeAnswerline(row.source_url || row.sourceUrl),
    blurb: normalizeAnswerline(row.blurb || row.trivia_blurb || row.description),
    location_note: normalizeAnswerline(row.location_note || row.locationNote),
    approximation_level: normalizeAnswerline(row.approximation_level || row.approximationLevel) || undefined,
    exclude: Boolean(row.exclude),
    true_lat: num(row.true_lat ?? row.trueLat),
    true_lng: num(row.true_lng ?? row.trueLng),
    drop_lat: num(row.drop_lat ?? row.dropLat ?? row.lat),
    drop_lng: num(row.drop_lng ?? row.dropLng ?? row.lng),
    panoId: normalizeAnswerline(row.panoId || row.pano_id),
    heading: num(row.heading),
    pitch: num(row.pitch) ?? 0,
    zoom: num(row.zoom) ?? 0,
  };
}

function toRad(degrees) {
  return degrees * Math.PI / 180;
}

export function distanceMeters(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/**
 * Computes initial geodesic compass bearing in degrees [0, 360) from point `from` to point `to`.
 */
export function bearingDegrees(from, to) {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return Number(((deg + 360) % 360).toFixed(1));
}

export function applyTopicOverride(topic, override) {
  if (!override || typeof override !== "object") return topic;
  const merged = { ...topic };
  for (const [key, value] of Object.entries(override)) {
    if (value !== undefined) merged[key] = value;
  }
  return merged;
}

export function approximationLevel(distanceM) {
  if (distanceM == null) return "approximate";
  if (distanceM <= 100) return "exact";
  if (distanceM <= 1000) return "nearby";
  return "approximate";
}

export function scoreCandidate(candidate) {
  const frequency = candidate.frequency_source === "qbreader" && candidate.frequency
    ? Math.min(candidate.frequency / 100, 1)
    : 0;
  const coordinateQuality = candidate.true_lat != null && candidate.true_lng != null ? 1 : 0;
  const playableQuality = candidate.drop_lat != null && candidate.drop_lng != null ? 1 : 0;
  const panoQuality = candidate.panoId ? 1 : 0;
  const reviewPenalty = candidate.manual_review_required ? 0.25 : 0;
  return Number((
    0.45 * frequency +
    0.2 * coordinateQuality +
    0.25 * playableQuality +
    0.1 * panoQuality -
    reviewPenalty
  ).toFixed(4));
}

/**
 * Flags suspicious matches so large 1k+ builds only need manual review on a small subset.
 */
export function collectCandidateWarnings(candidate) {
  const warnings = [];
  const answerSlug = slugify(candidate.answerline);
  const wikiSlug = candidate.wikipedia_title ? slugify(candidate.wikipedia_title) : "";

  if (wikiSlug && answerSlug) {
    const directOverlap = wikiSlug.includes(answerSlug) || answerSlug.includes(wikiSlug);
    const hasUnexpectedCommaQualifier =
      candidate.wikipedia_title.includes(",") && !candidate.answerline.includes(",");
    if (!directOverlap || hasUnexpectedCommaQualifier) {
      warnings.push("title_mismatch");
    }
  }

  if (
    typeof candidate.coordinate_source === "string" &&
    (candidate.coordinate_source.startsWith("wikidata:P276") ||
      candidate.coordinate_source.startsWith("wikidata:P706"))
  ) {
    warnings.push("indirect_coord");
  }

  if (Array.isArray(candidate.clues) && candidate.clues.length > 0 && candidate.clue_answer_matched === false) {
    warnings.push("clue_answer_mismatch");
  }

  return warnings;
}

export function resolveCandidateStatus(candidate) {
  if (candidate.excluded) return "excluded";
  if (candidate.playable) return "playable";
  if (candidate.entity_kind === "person" && candidate.true_lat == null) return "skipped_person";
  if (candidate.entity_kind === "broad_polity" && candidate.true_lat == null) return "skipped_broad_polity";
  if (!candidate.wikidata_qid && candidate.true_lat == null) return "no_wikidata_match";
  if (candidate.wikidata_qid && !candidate.wikipedia_title && candidate.true_lat == null) return "no_wikipedia_link";
  if (candidate.true_lat == null || candidate.true_lng == null) return "no_coordinates";
  return "no_streetview";
}

export function buildCandidate(topic, enrichment = {}) {
  const excluded = Boolean(topic.exclude || enrichment.excluded);
  const trueLat = enrichment.true_lat ?? topic.true_lat;
  const trueLng = enrichment.true_lng ?? topic.true_lng;
  const hasExplicitDrop = topic.drop_lat != null && topic.drop_lng != null;
  const hasResolvedDrop = enrichment.drop_lat != null && enrichment.drop_lng != null;
  const dropLat = enrichment.drop_lat ?? topic.drop_lat;
  const dropLng = enrichment.drop_lng ?? topic.drop_lng;
  const distanceM = trueLat != null && trueLng != null && dropLat != null && dropLng != null
    ? distanceMeters({ lat: trueLat, lng: trueLng }, { lat: dropLat, lng: dropLng })
    : undefined;
  const computedHeading =
    distanceM != null && distanceM >= 10 && dropLat != null && dropLng != null && trueLat != null && trueLng != null
      ? bearingDegrees({ lat: dropLat, lng: dropLng }, { lat: trueLat, lng: trueLng })
      : 0;
  const panoId = enrichment.panoId || topic.panoId || undefined;
  const playable = !excluded && !!panoId && dropLat != null && dropLng != null;
  const wikipediaTitle = enrichment.wikipedia_title || topic.wikipedia_title || undefined;
  const locationNote = topic.location_note || enrichment.location_note || undefined;

  const mergedClues =
    Array.isArray(enrichment.clues) && enrichment.clues.length
      ? enrichment.clues
      : Array.isArray(topic.clues) && topic.clues.length
        ? topic.clues
        : undefined;
  const qbId = enrichment.qb_id || topic.qb_id || undefined;
  const difficulty = enrichment.clue_difficulty ?? topic.difficulty;

  const candidate = {
    id: topic.id,
    ...(qbId ? { qb_id: qbId } : {}),
    answerline: topic.answerline,
    ...(topic.raw_answerline ? { raw_answerline: topic.raw_answerline } : {}),
    title: enrichment.title || topic.title || topic.answerline,
    category: topic.category || undefined,
    subcategory: topic.subcategory || enrichment.clue_subcategory || undefined,
    ...(difficulty != null ? { difficulty } : {}),
    frequency: topic.frequency,
    frequency_source: topic.frequency_source,
    entity_kind: enrichment.entity_kind,
    wikidata_qid: enrichment.wikidata_qid || topic.wikidata_qid || undefined,
    wikipedia_title: wikipediaTitle,
    wikipedia_matched: Boolean(wikipediaTitle),
    source_url: enrichment.source_url || topic.source_url || undefined,
    blurb: enrichment.blurb || topic.blurb || enrichment.wikidata_description || "",
    blurb_source: enrichment.blurb_source || (topic.blurb ? "input" : undefined),
    ...(locationNote ? { location_note: locationNote } : {}),
    ...(excluded ? { excluded: true } : {}),
    ...(mergedClues ? { clues: mergedClues } : {}),
    ...(enrichment.clues_source || topic.clues_source ? { clues_source: enrichment.clues_source || topic.clues_source } : {}),
    ...(enrichment.clue_answer_matched != null ? { clue_answer_matched: enrichment.clue_answer_matched } : {}),
    true_lat: trueLat,
    true_lng: trueLng,
    coordinate_source: enrichment.coordinate_source,
    coordinate_source_qid: enrichment.coordinate_source_qid,
    drop_lat: dropLat,
    drop_lng: dropLng,
    panoId,
    playable,
    drop_source: hasResolvedDrop ? "streetview" : hasExplicitDrop ? "input" : undefined,
    pano_date: enrichment.pano_date,
    pano_copyright: enrichment.pano_copyright,
    pano_official: enrichment.pano_official,
    streetview_official_only: enrichment.streetview_official_only ?? false,
    ...(enrichment.streetview_coverage_mode ? { streetview_coverage_mode: enrichment.streetview_coverage_mode } : {}),
    streetview_query_radius_m: enrichment.streetview_query_radius_m,
    streetview_search_radius_m: enrichment.streetview_search_radius_m,
    heading: enrichment.heading ?? topic.heading ?? computedHeading,
    pitch: enrichment.pitch ?? topic.pitch ?? 0,
    zoom: enrichment.zoom ?? topic.zoom ?? 0,
    distance_m: distanceM == null ? undefined : Math.round(distanceM),
    approximation_level: topic.approximation_level || approximationLevel(distanceM),
    manual_review_required: !playable || !wikipediaTitle || (!topic.blurb && !enrichment.blurb),
  };

  const resolution_status = resolveCandidateStatus(candidate);
  const warnings = collectCandidateWarnings(candidate);

  return {
    ...candidate,
    resolution_status,
    ...(warnings.length ? { warnings } : {}),
    score: scoreCandidate(candidate),
  };
}

export function exportUnresolvedReport(candidates) {
  const counts = {};
  const byStatus = {};
  const flaggedPlayable = [];

  for (const c of candidates) {
    const status = c.resolution_status || resolveCandidateStatus(c);
    counts[status] = (counts[status] ?? 0) + 1;
    if (status === "playable") {
      const warnings = c.warnings ?? collectCandidateWarnings(c);
      if (warnings.length) {
        flaggedPlayable.push({
          id: c.id,
          answerline: c.answerline,
          wikipedia_title: c.wikipedia_title,
          coordinate_source: c.coordinate_source,
          warnings,
        });
      }
      continue;
    }
    if (!byStatus[status]) byStatus[status] = [];
    byStatus[status].push({
      id: c.id,
      answerline: c.answerline,
      ...(c.raw_answerline ? { raw_answerline: c.raw_answerline } : {}),
      frequency: c.frequency,
      category: c.category,
      subcategory: c.subcategory,
      wikidata_qid: c.wikidata_qid,
      wikipedia_title: c.wikipedia_title,
      entity_kind: c.entity_kind,
      true_lat: c.true_lat,
      true_lng: c.true_lng,
    });
  }

  return {
    total: candidates.length,
    counts,
    flagged_playable_count: flaggedPlayable.length,
    flagged_playable: flaggedPlayable,
    unresolved: byStatus,
  };
}

export function exportGeoGuessrLocations(candidates) {
  const seenPanoIds = new Set();
  const locations = [];

  for (const c of candidates) {
    if (!c.playable) continue;
    if (c.panoId) {
      if (seenPanoIds.has(c.panoId)) continue;
      seenPanoIds.add(c.panoId);
    }
    locations.push({
      lat: c.drop_lat,
      lng: c.drop_lng,
      ...(c.panoId ? { panoId: c.panoId } : {}),
      heading: c.heading ?? 0,
      pitch: c.pitch ?? 0,
      zoom: c.zoom ?? 0,
    });
  }

  return locations;
}

export function exportTriviaIndex(candidates) {
  const items = {};
  const byPanoId = {};

  for (const c of candidates) {
    if (!c.playable || !c.blurb) continue;
    if (c.panoId && byPanoId[c.panoId]) continue;
    items[c.id] = {
      id: c.id,
      title: c.title,
      answerline: c.answerline,
      blurb: c.blurb,
      ...(c.source_url ? { sourceUrl: c.source_url } : {}),
      ...(c.category ? { category: c.category } : {}),
      ...(c.subcategory ? { subcategory: c.subcategory } : {}),
      ...(c.difficulty != null ? { difficulty: c.difficulty } : {}),
      ...(c.pano_official === false ? { isPhotosphere: true } : {}),
      ...(c.location_note ? { locationNote: c.location_note } : {}),
      approximationLevel: c.approximation_level,
      dropLat: c.drop_lat,
      dropLng: c.drop_lng,
      ...(c.panoId ? { panoId: c.panoId } : {}),
      ...(Array.isArray(c.clues) && c.clues.length ? { clues: c.clues } : {}),
    };
    if (c.panoId) byPanoId[c.panoId] = c.id;
  }

  return { version: 1, byPanoId, items };
}

/**
 * Exports a normalized 3-table v2 index:
 * - `places`: geographic drop info stored once per unique panoId
 * - `topics`: title/blurb/sourceUrl stored once per unique answerline/topic (prevents cross-topic bleed when two topics share a panoId)
 * - `tossupsByPlace`: compact `[qbId, topicId, difficulty, subcategory, answerline, locationNote?]` tuples
 */
export function exportTriviaIndexV2(candidates) {
  const byPanoId = {};
  const places = {};
  const topics = {};
  const tossupsByPlace = {};
  const seenQbByPlace = new Map();

  for (const c of candidates) {
    if (!c.playable || !c.blurb) continue;
    const basePlaceId = slugify(c.title || c.answerline) || c.id;
    const resolvedPlaceId =
      c.panoId && byPanoId[c.panoId]
        ? byPanoId[c.panoId]
        : places[basePlaceId]
          ? `${basePlaceId}_${c.panoId ? c.panoId.slice(0, 6) : c.id}`
          : basePlaceId;

    if (!places[resolvedPlaceId]) {
      places[resolvedPlaceId] = {
        id: resolvedPlaceId,
        ...(c.pano_official === false ? { isPhotosphere: true } : {}),
        approximationLevel: c.approximation_level,
        dropLat: c.drop_lat,
        dropLng: c.drop_lng,
        ...(c.panoId ? { panoId: c.panoId } : {}),
      };
      if (c.panoId) byPanoId[c.panoId] = resolvedPlaceId;
      tossupsByPlace[resolvedPlaceId] = [];
      seenQbByPlace.set(resolvedPlaceId, new Set());
    }

    const topicId = c.wikidata_qid || slugify(c.answerline) || c.id;
    if (!topics[topicId]) {
      topics[topicId] = {
        title: c.title,
        blurb: c.blurb,
        ...(c.source_url ? { sourceUrl: c.source_url } : {}),
        ...(c.category ? { category: c.category } : {}),
      };
    }

    if (c.qb_id) {
      const seen = seenQbByPlace.get(resolvedPlaceId);
      if (!seen.has(c.qb_id)) {
        seen.add(c.qb_id);
        const tuple = [c.qb_id, topicId, c.difficulty ?? null, c.subcategory ?? null, c.answerline];
        if (c.location_note) tuple.push(c.location_note);
        tossupsByPlace[resolvedPlaceId].push(tuple);
      }
    }
  }

  return { version: 2, byPanoId, places, topics, tossupsByPlace };
}
