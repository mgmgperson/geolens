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

export function buildQbreaderQueryUrl(topic, maxReturnLength = 5) {
  const params = new URLSearchParams({
    queryString: topic.answerline,
    searchType: "answer",
    questionType: "tossup",
    maxReturnLength: String(maxReturnLength),
  });
  if (topic.category) params.set("categories", topic.category);
  return `${QBREADER_QUERY_API}?${params}`;
}

/**
 * Picks the cleanest pyramidal tossup from QBReader /api/query results and splits it into clues.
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

    const ansSlug = slugify(cleanQuizbowlAnswerline(tossup?.answer_sanitized || tossup?.answer || ""));
    const answerMatched = Boolean(
      ansSlug && targetSlug && (ansSlug === targetSlug || ansSlug.includes(targetSlug) || targetSlug.includes(ansSlug))
    );
    let score = 0;
    if (ansSlug === targetSlug) score += 10;
    else if (answerMatched) score += 4;
    if (clues.length >= 3 && clues.length <= 6) score += 3;
    const year = Number(tossup?.set?.year);
    if (Number.isFinite(year)) score += Math.min((year - 2000) * 0.1, 3);

    if (!best || score > best.score) {
      best = {
        score,
        clues,
        answerMatched,
        setName: tossup?.set?.name || undefined,
      };
    }
  }

  return best
    ? {
        clues: best.clues,
        clues_source: best.setName ? `qbreader:${best.setName}` : "qbreader",
        clue_answer_matched: best.answerMatched,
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

function parseArgs(argv) {
  const args = {
    questionType: "tossup",
    limit: 200,
    cacheDir: DEFAULT_CACHE_DIR,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--category") args.category = argv[++i];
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
      "Usage: npm run academic:qbreader -- --category History [--subcategory \"European History\"] [--limit 200] [--out path.json]"
    );
  }

  if (!args.out) {
    const label = slugify([args.category, args.subcategory, args.alternateSubcategory].filter(Boolean).join("-"));
    args.out = join(DEFAULT_INPUT_DIR, `qbreader-${label}.json`);
  }

  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const rateLimiter = createRateLimiter(100);
  const { rawCount, topics } = await fetchQbreaderFrequencyList(args, args.cacheDir, rateLimiter);
  const outPath = resolve(args.out);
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
