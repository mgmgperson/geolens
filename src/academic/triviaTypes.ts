export type ApproximationLevel = "exact" | "nearby" | "approximate";

export interface TriviaItem {
  id: string;
  title: string;
  answerline: string;
  blurb: string;
  sourceUrl?: string;
  category?: string;
  subcategory?: string;
  approximationLevel: ApproximationLevel;
  dropLat: number;
  dropLng: number;
  panoId?: string;
  clues?: string[];
}

export interface TriviaIndex {
  version: number;
  byPanoId: Record<string, string>;
  items: Record<string, TriviaItem>;
}

export interface TriviaRoundLocation {
  lat: number;
  lng: number;
  panoId?: string | null;
}

export type TriviaMatchMethod = "panoId" | "coordinates";

export interface TriviaMatch {
  item: TriviaItem;
  method: TriviaMatchMethod;
  distanceMeters?: number;
}
