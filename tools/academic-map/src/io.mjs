import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

export const USER_AGENT = "GeoLensAcademicMap/0.2 (https://github.com/mgmgperson/geostats)";

export async function loadDotEnv(path = resolve(".env")) {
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

export async function readJsonIfExists(path) {
  if (!existsSync(path)) return null;
  return JSON.parse(await readFile(path, "utf8"));
}

export async function writeJson(path, value, pretty = true) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value, null, pretty ? 2 : 0) + "\n");
}

export async function cachedJson(cachePath, fetcher) {
  const cached = await readJsonIfExists(cachePath);
  if (cached != null) return cached;
  const value = await fetcher();
  await writeJson(cachePath, value);
  return value;
}

/**
 * Simple sequential rate limiter ensuring at least `minIntervalMs` between calls.
 */
export function createRateLimiter(minIntervalMs = 0) {
  let nextAllowedAt = 0;
  return async function waitTurn() {
    if (minIntervalMs <= 0) return;
    const now = Date.now();
    const waitMs = nextAllowedAt - now;
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    nextAllowedAt = Date.now() + minIntervalMs;
  };
}

function parseRetryAfterMs(headerValue, fallbackMs) {
  if (!headerValue) return fallbackMs;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;
  const dateMs = Date.parse(headerValue);
  if (Number.isFinite(dateMs)) return Math.max(dateMs - Date.now(), fallbackMs);
  return fallbackMs;
}

export async function fetchJson(url, options = {}) {
  const { rateLimiter, allowNotFound = false, maxRetries = 4 } = options;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (rateLimiter) await rateLimiter();
    const res = await fetch(url, {
      headers: {
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
      },
    });
    if (allowNotFound && res.status === 404) return null;

    if ((res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxRetries) {
      const backoffMs = parseRetryAfterMs(res.headers.get("retry-after"), 2000 * (2 ** attempt));
      console.warn(`HTTP ${res.status} for ${url}; retrying in ${Math.round(backoffMs / 1000)}s (attempt ${attempt + 1}/${maxRetries})`);
      await new Promise((r) => setTimeout(r, backoffMs));
      continue;
    }

    if (!res.ok) throw new Error(`${url} failed: ${res.status}`);
    return res.json();
  }
}
