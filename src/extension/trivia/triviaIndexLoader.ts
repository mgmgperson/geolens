import type { AnyTriviaIndex } from "../../academic/triviaTypes";
import { log } from "../../core/logger";

let triviaIndexPromise: Promise<AnyTriviaIndex> | null = null;

const EMPTY_TRIVIA_INDEX: AnyTriviaIndex = {
  version: 1,
  byPanoId: {},
  items: {},
};

function isTriviaIndex(value: unknown): value is AnyTriviaIndex {
  const v = value as Partial<AnyTriviaIndex> | null;
  if (!v || typeof v.version !== "number" || !v.byPanoId) return false;
  if (v.version === 2) return !!v.places && !!v.tossupsByPlace;
  return v.version === 1 && !!v.items;
}

export function loadTriviaIndex(): Promise<AnyTriviaIndex> {
  if (!triviaIndexPromise) {
    triviaIndexPromise = (async () => {
      try {
        const url = chrome.runtime.getURL("build/assets/academic-map/trivia-index.min.json");
        const res = await fetch(url);
        if (!res.ok) {
          log.warn("Trivia index unavailable:", res.status);
          return EMPTY_TRIVIA_INDEX;
        }
        const json = await res.json();
        if (!isTriviaIndex(json)) {
          log.warn("Trivia index has unexpected shape");
          return EMPTY_TRIVIA_INDEX;
        }
        if (json.version === 2) {
          const placeCount = Object.keys(json.places).length;
          const tossupCount = Object.values(json.tossupsByPlace).reduce((sum, list) => sum + list.length, 0);
          log.info(`Trivia index v2 loaded: ${placeCount} places, ${tossupCount} tossups`);
        } else {
          log.info("Trivia index loaded:", Object.keys(json.items).length, "items");
        }
        return json;
      } catch (e) {
        log.warn("Failed to load trivia index:", e);
        return EMPTY_TRIVIA_INDEX;
      }
    })();
  }

  return triviaIndexPromise;
}
