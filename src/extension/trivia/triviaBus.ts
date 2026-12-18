import type { TriviaItem, TriviaMatchMethod } from "../../academic/triviaTypes";

export type RoundTriviaPhase = "active" | "result";

export interface RoundTriviaState {
  item: TriviaItem;
  roundIndex: number;
  phase: RoundTriviaPhase;
  method: TriviaMatchMethod;
  distanceMeters?: number;
}

type TriviaListener = (state: RoundTriviaState | null) => void;

const eventTarget = new EventTarget();
const EVENT_NAME = "geolens:round-trivia";

let currentState: RoundTriviaState | null = null;

export function emitRoundTrivia(state: RoundTriviaState | null) {
  currentState = state;
  eventTarget.dispatchEvent(new CustomEvent<RoundTriviaState | null>(EVENT_NAME, { detail: state }));
}

export function subscribeRoundTrivia(listener: TriviaListener): () => void {
  listener(currentState);
  const handler = (event: Event) => {
    listener((event as CustomEvent<RoundTriviaState | null>).detail);
  };
  eventTarget.addEventListener(EVENT_NAME, handler);
  return () => eventTarget.removeEventListener(EVENT_NAME, handler);
}
