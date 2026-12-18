import type { TriviaIndex } from "../../academic/triviaTypes";
import { log } from "../../core/logger";

let triviaIndexPromise: Promise<TriviaIndex> | null = null;

const EMPTY_TRIVIA_INDEX: TriviaIndex = {
  version: 1,
  byPanoId: {},
  items: {},
};

function isTriviaIndex(value: unknown): value is TriviaIndex {
  const v = value as TriviaIndex;
  return !!v && typeof v.version === "number" && !!v.byPanoId && !!v.items;
}

export function loadTriviaIndex(): Promise<TriviaIndex> {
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
        log.info("Trivia index loaded:", Object.keys(json.items).length, "items");
        return json;
      } catch (e) {
        log.warn("Failed to load trivia index:", e);
        return EMPTY_TRIVIA_INDEX;
      }
    })();
  }

  return triviaIndexPromise;
}
