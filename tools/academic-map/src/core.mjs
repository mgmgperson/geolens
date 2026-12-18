import { readFile } from "node:fs/promises";

const EARTH_RADIUS_M = 6371008.8;

export function normalizeAnswerline(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .replace(/^[\s"'“”‘’]+|[\s"'“”‘’]+$/g, "")
    .trim();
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
  const answerline = normalizeAnswerline(row.answerline ?? row.answer ?? row.topic ?? row.title);
  if (!answerline) throw new Error(`Topic row ${index + 1} is missing answerline`);

  const frequency = num(row.frequency);
  const frequencySource = row.frequency_source || row.frequencySource || (frequency != null ? "qbreader" : undefined);

  return {
    id: row.id || slugify(answerline),
    answerline,
    title: normalizeAnswerline(row.title || answerline),
    category: normalizeAnswerline(row.category),
    subcategory: normalizeAnswerline(row.subcategory),
    frequency,
    frequency_source: frequencySource,
    wikidata_qid: normalizeAnswerline(row.wikidata_qid || row.wikidataQid || row.qid),
    wikipedia_title: normalizeAnswerline(row.wikipedia_title || row.wikipediaTitle),
    source_url: normalizeAnswerline(row.source_url || row.sourceUrl),
    blurb: normalizeAnswerline(row.blurb || row.trivia_blurb || row.description),
    true_lat: num(row.true_lat ?? row.trueLat),
    true_lng: num(row.true_lng ?? row.trueLng),
    drop_lat: num(row.drop_lat ?? row.dropLat ?? row.lat),
    drop_lng: num(row.drop_lng ?? row.dropLng ?? row.lng),
    panoId: normalizeAnswerline(row.panoId || row.pano_id),
    heading: num(row.heading) ?? 0,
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

export function buildCandidate(topic, enrichment = {}) {
  const trueLat = enrichment.true_lat ?? topic.true_lat;
  const trueLng = enrichment.true_lng ?? topic.true_lng;
  const hasExplicitDrop = topic.drop_lat != null && topic.drop_lng != null;
  const hasResolvedDrop = enrichment.drop_lat != null && enrichment.drop_lng != null;
  const dropLat = enrichment.drop_lat ?? topic.drop_lat;
  const dropLng = enrichment.drop_lng ?? topic.drop_lng;
  const distanceM = trueLat != null && trueLng != null && dropLat != null && dropLng != null
    ? distanceMeters({ lat: trueLat, lng: trueLng }, { lat: dropLat, lng: dropLng })
    : undefined;
  const panoId = enrichment.panoId || topic.panoId || undefined;
  const playable = !!panoId && dropLat != null && dropLng != null;

  const candidate = {
    id: topic.id,
    answerline: topic.answerline,
    title: enrichment.title || topic.title || topic.answerline,
    category: topic.category || undefined,
    subcategory: topic.subcategory || undefined,
    frequency: topic.frequency,
    frequency_source: topic.frequency_source,
    wikidata_qid: enrichment.wikidata_qid || topic.wikidata_qid || undefined,
    wikipedia_title: enrichment.wikipedia_title || topic.wikipedia_title || undefined,
    source_url: enrichment.source_url || topic.source_url || undefined,
    blurb: enrichment.blurb || topic.blurb || enrichment.wikidata_description || "",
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
    streetview_query_radius_m: enrichment.streetview_query_radius_m,
    streetview_search_radius_m: enrichment.streetview_search_radius_m,
    heading: enrichment.heading ?? topic.heading ?? 0,
    pitch: enrichment.pitch ?? topic.pitch ?? 0,
    zoom: enrichment.zoom ?? topic.zoom ?? 0,
    distance_m: distanceM == null ? undefined : Math.round(distanceM),
    approximation_level: approximationLevel(distanceM),
    manual_review_required: !playable || !topic.blurb && !enrichment.blurb,
  };

  return {
    ...candidate,
    score: scoreCandidate(candidate),
  };
}

export function exportGeoGuessrLocations(candidates) {
  return candidates
    .filter((c) => c.playable)
    .map((c) => ({
      lat: c.drop_lat,
      lng: c.drop_lng,
      ...(c.panoId ? { panoId: c.panoId } : {}),
      heading: c.heading ?? 0,
      pitch: c.pitch ?? 0,
      zoom: c.zoom ?? 0,
      ...(c.title ? { description: c.title } : {}),
    }));
}

export function exportTriviaIndex(candidates) {
  const items = {};
  const byPanoId = {};

  for (const c of candidates) {
    if (!c.playable || !c.blurb) continue;
    items[c.id] = {
      id: c.id,
      title: c.title,
      answerline: c.answerline,
      blurb: c.blurb,
      ...(c.source_url ? { sourceUrl: c.source_url } : {}),
      ...(c.category ? { category: c.category } : {}),
      ...(c.subcategory ? { subcategory: c.subcategory } : {}),
      approximationLevel: c.approximation_level,
      dropLat: c.drop_lat,
      dropLng: c.drop_lng,
      ...(c.panoId ? { panoId: c.panoId } : {}),
    };
    if (c.panoId) byPanoId[c.panoId] = c.id;
  }

  return { version: 1, byPanoId, items };
}
