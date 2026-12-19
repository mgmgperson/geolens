import type { DifficultyTier } from "../../academic/triviaTypes";
import { log } from "../../core/logger";

const COMMON_ABBREV_RE =
  /\b(?:St|Dr|Mr|Mrs|Ms|Prof|Jr|Sr|Gen|Col|Capt|Lt|Pres|Gov|Sen|Rep|Rev|Mt|Ft|No|Vol|vs|v|ca|c|etc|U\.S|U\.K|A\.D|B\.C|B\.C\.E|C\.E)\.$/i;
const SINGLE_INITIAL_RE = /\b[A-Z]\.$/;

const SEEN_STORAGE_KEY = "geolens_seen_qb_ids_v1";
const DIFF_STORAGE_KEY = "geolens_qb_difficulty_tier_v1";
const MAX_SEEN_IDS = 5000;

// In-memory session cache: zero IndexedDB bloat for tossup text
const sessionClueCache = new Map<string, string[]>();

export function splitTossupIntoClues(questionText: string, maxClues = 15): string[] {
  const cleaned = String(questionText ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\(\*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return [];

  const tokens = cleaned.split(/\s+/);
  const clues: string[] = [];
  let current: string[] = [];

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

export function getSavedDifficultyTier(): DifficultyTier {
  try {
    const raw = localStorage.getItem(DIFF_STORAGE_KEY);
    if (raw === "hs" || raw === "college" || raw === "open" || raw === "all") return raw;
  } catch {
    // ignore storage errors
  }
  return "all";
}

export function setSavedDifficultyTier(tier: DifficultyTier): void {
  try {
    localStorage.setItem(DIFF_STORAGE_KEY, tier);
  } catch {
    // ignore storage errors
  }
}

export function getSeenQbIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function markQbIdSeen(qbId: string): void {
  if (!qbId) return;
  try {
    const seen = [...getSeenQbIds()];
    if (seen.includes(qbId)) return;
    seen.push(qbId);
    if (seen.length > MAX_SEEN_IDS) {
      seen.splice(0, seen.length - MAX_SEEN_IDS);
    }
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(seen));
  } catch {
    // ignore storage errors
  }
}

export function clearSeenQbIds(): void {
  try {
    localStorage.removeItem(SEEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function fetchTossupCluesById(qbId: string): Promise<string[]> {
  if (!qbId) return [];
  const cached = sessionClueCache.get(qbId);
  if (cached) return cached;

  try {
    const response = await chrome.runtime.sendMessage({
      type: "geolens:fetch-qb-tossup",
      qbId,
    });
    const rawText = response?.tossup?.question_sanitized || response?.tossup?.question || "";
    const clues = splitTossupIntoClues(rawText);
    if (clues.length > 0) {
      sessionClueCache.set(qbId, clues);
    }
    return clues;
  } catch (e) {
    log.warn("On-demand QBReader tossup fetch failed:", qbId, e);
    return [];
  }
}
