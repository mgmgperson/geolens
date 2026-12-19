#!/usr/bin/env node
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { cleanQuizbowlAnswerline, normalizeAnswerline, slugify, splitTossupIntoClues } from "./core.mjs";
import { cachedJson, createRateLimiter, fetchJson, writeJson } from "./io.mjs";

const QBREADER_FREQUENCY_API = "https://www.qbreader.org/api/frequency-list";
const QBREADER_QUERY_API = "https://www.qbreader.org/api/query";
const DEFAULT_CACHE_DIR = "tools/academic-map/cache";
const DEFAULT_INPUT_DIR = "tools/academic-map/input";

export function buildQbreaderFrequencyUrl(options = {}) {
  const params = new URLSearchParams();
  if (options.category) params.set("category", options.category);
  if (options.subcategory) params.set("subcategory", options.subcategory);
  if (options.alternateSubcategory) params.set("alternateSubcategory", options.alternateSubcategory);
  if (options.difficulties) params.set("difficulties", String(options.difficulties));
  if (options.questionType) params.set("questionType", options.questionType);
  if (options.limit != null) params.set("limit", String(options.limit));
  if (options.minYear != null) params.set("minYear", String(options.minYear));
  if (options.maxYear != null) params.set("maxYear", String(options.maxYear));
  return `${QBREADER_FREQUENCY_API}?${params}`;
}

/**
 * Cleans and deduplicates raw QBReader frequency-list rows into pipeline topic objects.
 * Variants that clean to the same slug have their frequencies summed.
 */
export function normalizeQbreaderRows(rows, meta = {}) {
  const byId = new Map();

  for (const row of rows ?? []) {
    const raw = normalizeAnswerline(row?.answer);
    const cleaned = cleanQuizbowlAnswerline(raw);
    const id = slugify(cleaned);
    if (!cleaned || !id) continue;

    const frequency = Number(row?.count ?? row?.frequency);
    const freqValue = Number.isFinite(frequency) ? frequency : 0;

    const existing = byId.get(id);
    if (existing) {
      existing.frequency += freqValue;
      continue;
    }

    byId.set(id, {
      id,
      answerline: cleaned,
      ...(raw !== cleaned ? { raw_answerline: raw } : {}),
      category: meta.category || undefined,
      subcategory: meta.subcategory || meta.alternateSubcategory || undefined,
      frequency: freqValue,
      frequency_source: "qbreader",
    });
  }

  return [...byId.values()].sort(
    (a, b) => b.frequency - a.frequency || a.answerline.localeCompare(b.answerline)
  );
}

export async function fetchQbreaderFrequencyList(options, cacheDir = DEFAULT_CACHE_DIR, rateLimiter) {
  if (!options.category && !options.subcategory && !options.alternateSubcategory) {
    throw new Error("QBReader requires at least one of --category, --subcategory, or --alternate-subcategory");
  }

  const url = buildQbreaderFrequencyUrl(options);
  const keyParts = [
    options.category,
    options.subcategory,
    options.alternateSubcategory,
    options.questionType || "all",
    options.difficulties ? `d${options.difficulties}` : "",
    options.minYear ? `min${options.minYear}` : "",
    options.maxYear ? `max${options.maxYear}` : "",
    options.limit ? `n${options.limit}` : "",
  ].filter(Boolean);
  const cachePath = join(resolve(cacheDir), "qbreader", `${slugify(keyParts.join("-"))}.json`);

  const rawRows = options.refresh
    ? await (async () => {
        const fresh = await fetchJson(url, { rateLimiter });
        await writeJson(cachePath, fresh);
        return fresh;
      })()
    : await cachedJson(cachePath, () => fetchJson(url, { rateLimiter }));

  const list = Array.isArray(rawRows) ? rawRows : Array.isArray(rawRows?.frequencyList) ? rawRows.frequencyList : [];
  return {
    url,
    rawCount: list.length,
    topics: normalizeQbreaderRows(list, options),
  };
}

export function buildQbreaderQueryUrl(topic, maxReturnLength = 15) {
  const params = new URLSearchParams({
    queryString: topic.answerline,
    searchType: "answer",
    questionType: "tossup",
    exactPhrase: "true",
    maxReturnLength: String(maxReturnLength),
  });
  if (topic.category) params.set("categories", topic.category);
  return `${QBREADER_QUERY_API}?${params}`;
}

function stripAllAnswerNotes(rawAnswer) {
  return cleanQuizbowlAnswerline(
    String(rawAnswer ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\([^)]*\)/g, " ")
  );
}

function isAnswerSlugMatch(ansSlug, targetSlug) {
  if (!ansSlug || !targetSlug) return false;
  if (ansSlug === targetSlug) return true;
  const ansTokens = ansSlug.split("_").filter(Boolean);
  const targetTokens = targetSlug.split("_").filter(Boolean);
  // Single-word targets (e.g. "george", "gaul") must match exactly so they don't grab "george_washington"
  if (targetTokens.length === 1 || ansTokens.length === 1) return false;
  // Require whole-token containment and similar length
  if (Math.abs(ansTokens.length - targetTokens.length) > 2) return false;
  const ansSet = new Set(ansTokens);
  const targetSet = new Set(targetTokens);
  return targetTokens.every((t) => ansSet.has(t)) || ansTokens.every((t) => targetSet.has(t));
}

/**
 * Picks the cleanest pyramidal tossup from QBReader /api/query results and splits it into clues.
 * Rejects tossups whose base answerline does not match the target topic (e.g. parenthetical notes).
 */
export function selectBestTossupClues(queryResponse, topic) {
  const tossups = queryResponse?.tossups?.questionArray ?? [];
  if (!Array.isArray(tossups) || tossups.length === 0) return null;

  const targetSlug = slugify(topic.answerline);
  let best = null;

  for (const tossup of tossups) {
    const rawText = tossup?.question_sanitized || tossup?.question || "";
    const clues = splitTossupIntoClues(rawText);
    if (clues.length < 2) continue;

    const ansSlug = slugify(stripAllAnswerNotes(tossup?.answer_sanitized || tossup?.answer || ""));
    const answerMatched = isAnswerSlugMatch(ansSlug, targetSlug);
    if (!answerMatched) continue;

    let score = ansSlug === targetSlug ? 10 : 4;
    if (clues.length >= 3 && clues.length <= 6) score += 3;
    const year = Number(tossup?.set?.year);
    if (Number.isFinite(year)) score += Math.min((year - 2000) * 0.1, 3);

    if (!best || score > best.score) {
      best = {
        score,
        clues,
        answerMatched,
        setName: tossup?.set?.name || undefined,
        subcategory: tossup?.subcategory || undefined,
        difficulty: Number.isFinite(Number(tossup?.difficulty)) ? Number(tossup.difficulty) : undefined,
      };
    }
  }

  return best
    ? {
        clues: best.clues,
        clues_source: best.setName ? `qbreader:${best.setName}` : "qbreader",
        clue_answer_matched: best.answerMatched,
        ...(best.subcategory ? { clue_subcategory: best.subcategory } : {}),
        ...(best.difficulty != null ? { clue_difficulty: best.difficulty } : {}),
      }
    : null;
}

export async function fetchQbreaderCluesForTopic(topic, cacheDir = DEFAULT_CACHE_DIR, rateLimiter) {
  const cachePath = join(resolve(cacheDir), "qbreader", "clues", `${topic.id}.json`);
  const url = buildQbreaderQueryUrl(topic);
  const response = await cachedJson(cachePath, () =>
    fetchJson(url, { rateLimiter, allowNotFound: true }).then((res) => res ?? { missing: true })
  );
  return selectBestTossupClues(response, topic) ?? {};
}

export function normalizeQbreaderTossup(tossup, meta = {}) {
  const qbId = String(tossup?._id ?? "").trim();
  const rawAnswer = normalizeAnswerline(tossup?.answer_sanitized || tossup?.answer || "");
  const cleaned = cleanQuizbowlAnswerline(
    rawAnswer
      .replace(/<[^>]+>/g, " ")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\([^)]*\)/g, " ")
  );
  const clues = splitTossupIntoClues(tossup?.question_sanitized || tossup?.question || "");
  if (!qbId || !cleaned || clues.length < 2) return null;

  const difficulty = Number(tossup?.difficulty);
  const year = Number(tossup?.set?.year);
  return {
    id: `qb_${qbId}`,
    qb_id: qbId,
    answerline: cleaned,
    ...(rawAnswer !== cleaned ? { raw_answerline: rawAnswer } : {}),
    category: tossup?.category || meta.category || undefined,
    subcategory: tossup?.subcategory || meta.subcategory || undefined,
    ...(Number.isFinite(difficulty) ? { difficulty } : {}),
    ...(tossup?.set?.name ? { clues_source: `qbreader:${tossup.set.name}` } : {}),
    ...(Number.isFinite(year) ? { year } : {}),
    clues,
  };
}

export function buildQbreaderTossupsPageUrl(options = {}, page = 1, pageSize = 200) {
  const params = new URLSearchParams({
    queryString: "",
    questionType: "tossup",
    maxReturnLength: String(pageSize),
    tossupPagination: String(page),
  });
  if (options.category) params.set("categories", options.category);
  if (options.subcategory) params.set("subcategories", options.subcategory);
  if (options.difficulties) params.set("difficulties", String(options.difficulties));
  if (options.minYear != null) params.set("minYear", String(options.minYear));
  if (options.maxYear != null) params.set("maxYear", String(options.maxYear));
  return `${QBREADER_QUERY_API}?${params}`;
}

export async function fetchQbreaderTossups(options, cacheDir = DEFAULT_CACHE_DIR, rateLimiter) {
  if (!options.category && !options.subcategory) {
    throw new Error("QBReader tossups mode requires --category or --subcategory");
  }

  const limit = Number.isFinite(options.limit) && options.limit > 0 ? options.limit : 200;
  const pageSize = Math.min(200, limit);
  const maxPages = Math.ceil(limit / pageSize);
  const keyParts = [
    options.category,
    options.subcategory,
    options.difficulties ? `d${options.difficulties}` : "",
    options.minYear ? `min${options.minYear}` : "",
    options.maxYear ? `max${options.maxYear}` : "",
  ].filter(Boolean);
  const keyPrefix = slugify(keyParts.join("-"));

  const seenIds = new Set();
  const topics = [];
  let rawCount = 0;

  for (let page = 1; page <= maxPages && topics.length < limit; page++) {
    const url = buildQbreaderTossupsPageUrl(options, page, pageSize);
    const cachePath = join(resolve(cacheDir), "qbreader", "tossups", `${keyPrefix}-p${page}-s${pageSize}.json`);
    const response = options.refresh
      ? await (async () => {
          const fresh = await fetchJson(url, { rateLimiter });
          await writeJson(cachePath, fresh);
          return fresh;
        })()
      : await cachedJson(cachePath, () => fetchJson(url, { rateLimiter }));

    const arr = response?.tossups?.questionArray ?? [];
    if (!Array.isArray(arr) || arr.length === 0) break;
    rawCount += arr.length;

    for (const tossup of arr) {
      const normalized = normalizeQbreaderTossup(tossup, options);
      if (!normalized || seenIds.has(normalized.qb_id)) continue;
      seenIds.add(normalized.qb_id);
      topics.push(normalized);
      if (topics.length >= limit) break;
    }

    if (arr.length < pageSize) break;
  }

  return { rawCount, topics };
}

function parseArgs(argv) {
  const args = {
    mode: "frequency",
    questionType: "tossup",
    limit: 200,
    cacheDir: DEFAULT_CACHE_DIR,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--mode") args.mode = argv[++i];
    else if (arg === "--category") args.category = argv[++i];
    else if (arg === "--subcategory") args.subcategory = argv[++i];
    else if (arg === "--alternate-subcategory") args.alternateSubcategory = argv[++i];
    else if (arg === "--difficulties") args.difficulties = argv[++i];
    else if (arg === "--question-type") args.questionType = argv[++i];
    else if (arg === "--limit") args.limit = Number(argv[++i]);
    else if (arg === "--min-year") args.minYear = Number(argv[++i]);
    else if (arg === "--max-year") args.maxYear = Number(argv[++i]);
    else if (arg === "--out") args.out = argv[++i];
    else if (arg === "--refresh") args.refresh = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (!args.category && !args.subcategory && !args.alternateSubcategory) {
    throw new Error(
      "Usage: npm run academic:qbreader -- --category History [--mode frequency|tossups] [--limit 200] [--out path.json]"
    );
  }

  if (!args.out) {
    const label = slugify([args.category, args.subcategory, args.alternateSubcategory].filter(Boolean).join("-"));
    const prefix = args.mode === "tossups" ? "qbreader-tossups" : "qbreader";
    args.out = join(DEFAULT_INPUT_DIR, `${prefix}-${label}.json`);
  }

  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const rateLimiter = createRateLimiter(100);
  const outPath = resolve(args.out);

  if (args.mode === "tossups") {
    const { rawCount, topics } = await fetchQbreaderTossups(args, args.cacheDir, rateLimiter);
    await writeJson(outPath, topics);
    console.log(`Fetched ${rawCount} QBReader tossups -> wrote ${topics.length} tossup rows to ${outPath}`);
    return;
  }

  const { rawCount, topics } = await fetchQbreaderFrequencyList(args, args.cacheDir, rateLimiter);
  await writeJson(outPath, topics);
  console.log(`Fetched ${rawCount} QBReader rows -> wrote ${topics.length} deduplicated topics to ${outPath}`);
}

const isCliEntry = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isCliEntry) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
