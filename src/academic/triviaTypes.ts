export type ApproximationLevel = "exact" | "nearby" | "approximate";
export type DifficultyTier = "all" | "hs" | "college" | "open";

export interface TriviaItem {
  id: string;
  qbId?: string;
  title: string;
  answerline: string;
  blurb: string;
  sourceUrl?: string;
  category?: string;
  subcategory?: string;
  difficulty?: number;
  isPhotosphere?: boolean;
  locationNote?: string;
  approximationLevel: ApproximationLevel;
  dropLat: number;
  dropLng: number;
  panoId?: string;
  clues?: string[];
  poolSize?: number;
}

export interface TriviaIndex {
  version: 1;
  byPanoId: Record<string, string>;
  items: Record<string, TriviaItem>;
}

/**
 * Compact v2 tossup pointer tuple stored per place:
 * [qbId, topicId, difficulty, subcategory, answerline, locationNote?]
 */
export type TriviaTossupTuple = [
  qbId: string,
  topicId: string,
  difficulty: number | null,
  subcategory: string | null,
  answerline: string,
  locationNote?: string,
];

export interface TriviaTopic {
  title: string;
  blurb: string;
  sourceUrl?: string;
  category?: string;
}

export interface TriviaPlace {
  id: string;
  title?: string;
  blurb?: string;
  sourceUrl?: string;
  category?: string;
  isPhotosphere?: boolean;
  approximationLevel: ApproximationLevel;
  dropLat: number;
  dropLng: number;
  panoId?: string;
}

export interface TriviaIndexV2 {
  version: 2;
  byPanoId: Record<string, string>;
  places: Record<string, TriviaPlace>;
  topics?: Record<string, TriviaTopic>;
  tossupsByPlace: Record<string, TriviaTossupTuple[]>;
}

export type AnyTriviaIndex = TriviaIndex | TriviaIndexV2;

export interface TriviaRoundLocation {
  lat: number;
  lng: number;
  panoId?: string | null;
}

export interface TriviaMatchOptions {
  maxCoordinateDistanceM?: number;
  difficultyTier?: DifficultyTier;
  seenQbIds?: ReadonlySet<string>;
  random?: () => number;
}

export type TriviaMatchMethod = "panoId" | "coordinates";

export interface TriviaMatch {
  item: TriviaItem;
  method: TriviaMatchMethod;
  distanceMeters?: number;
}
