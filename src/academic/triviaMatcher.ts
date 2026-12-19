import type {
  AnyTriviaIndex,
  DifficultyTier,
  TriviaIndexV2,
  TriviaItem,
  TriviaMatch,
  TriviaMatchOptions,
  TriviaPlace,
  TriviaRoundLocation,
  TriviaTossupTuple,
} from "./triviaTypes";

const EARTH_RADIUS_M = 6371008.8;
export const DEFAULT_COORDINATE_MATCH_RADIUS_M = 75;

function toRad(degrees: number): number {
  return degrees * Math.PI / 180;
}

export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

function finiteLatLng(value: TriviaRoundLocation): boolean {
  return Number.isFinite(value.lat) && Number.isFinite(value.lng);
}

export function matchesDifficultyTier(difficulty: number | null | undefined, tier: DifficultyTier): boolean {
  if (tier === "all" || difficulty == null) return true;
  if (tier === "hs") return difficulty <= 4;
  if (tier === "college") return difficulty >= 5 && difficulty <= 7;
  return difficulty >= 8;
}

export function selectTossupFromPool(
  pool: TriviaTossupTuple[],
  options: { difficultyTier?: DifficultyTier; seenQbIds?: ReadonlySet<string>; random?: () => number } = {}
): TriviaTossupTuple | null {
  if (!Array.isArray(pool) || pool.length === 0) return null;
  const tier = options.difficultyTier ?? "all";
  const seen = options.seenQbIds;

  const tierFiltered = tier === "all" ? pool : pool.filter((t) => matchesDifficultyTier(t[2], tier));
  const candidates = tierFiltered.length > 0 ? tierFiltered : pool;
  const unseen = seen && seen.size > 0 ? candidates.filter((t) => !seen.has(t[0])) : candidates;
  const active = unseen.length > 0 ? unseen : candidates;
  if (active.length === 1) return active[0];
  const rand = options.random ? options.random() : Math.random();
  const idx = Math.min(active.length - 1, Math.max(0, Math.floor(rand * active.length)));
  return active[idx] ?? active[0] ?? null;
}

function hydratePlaceToItem(
  index: TriviaIndexV2,
  place: TriviaPlace,
  pool: TriviaTossupTuple[],
  options: TriviaMatchOptions
): TriviaItem {
  const chosen = selectTossupFromPool(pool, options);
  if (!chosen) {
    return {
      id: place.id,
      title: place.title ?? place.id,
      answerline: place.title ?? place.id,
      blurb: place.blurb ?? "",
      sourceUrl: place.sourceUrl,
      category: place.category,
      isPhotosphere: place.isPhotosphere,
      approximationLevel: place.approximationLevel,
      dropLat: place.dropLat,
      dropLng: place.dropLng,
      panoId: place.panoId,
    };
  }

  const [qbId, topicId, difficulty, subcategory, answerline, locationNote] = chosen;
  const topic = index.topics?.[topicId];
  return {
    id: `${place.id}::${qbId}`,
    qbId,
    title: topic?.title ?? place.title ?? answerline,
    answerline,
    blurb: topic?.blurb ?? place.blurb ?? "",
    sourceUrl: topic?.sourceUrl ?? place.sourceUrl,
    category: topic?.category ?? place.category,
    subcategory: subcategory ?? undefined,
    difficulty: difficulty ?? undefined,
    isPhotosphere: place.isPhotosphere,
    locationNote: locationNote || undefined,
    approximationLevel: place.approximationLevel,
    dropLat: place.dropLat,
    dropLng: place.dropLng,
    panoId: place.panoId,
    poolSize: pool.length,
  };
}

function matchV2(
  index: TriviaIndexV2,
  location: TriviaRoundLocation,
  options: TriviaMatchOptions
): TriviaMatch | null {
  const maxCoordinateDistanceM = options.maxCoordinateDistanceM ?? DEFAULT_COORDINATE_MATCH_RADIUS_M;
  const panoId = location.panoId?.trim();
  if (panoId) {
    const placeId = index.byPanoId[panoId];
    const place = placeId ? index.places[placeId] : undefined;
    if (place) {
      const pool = index.tossupsByPlace[place.id] ?? [];
      return { item: hydratePlaceToItem(index, place, pool, options), method: "panoId" };
    }
  }

  if (!finiteLatLng(location)) return null;

  let bestPlace: TriviaPlace | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const place of Object.values(index.places)) {
    const d = distanceMeters(location, { lat: place.dropLat, lng: place.dropLng });
    if (d <= maxCoordinateDistanceM && d < bestDist) {
      bestDist = d;
      bestPlace = place;
    }
  }

  if (!bestPlace) return null;
  const pool = index.tossupsByPlace[bestPlace.id] ?? [];
  return {
    item: hydratePlaceToItem(index, bestPlace, pool, options),
    method: "coordinates",
    distanceMeters: bestDist,
  };
}

export function matchTriviaForRound(
  index: AnyTriviaIndex,
  location: TriviaRoundLocation,
  maxDistOrOptions: number | TriviaMatchOptions = DEFAULT_COORDINATE_MATCH_RADIUS_M
): TriviaMatch | null {
  const options: TriviaMatchOptions =
    typeof maxDistOrOptions === "number"
      ? { maxCoordinateDistanceM: maxDistOrOptions }
      : maxDistOrOptions;

  if (index.version === 2) {
    return matchV2(index, location, options);
  }

  const maxCoordinateDistanceM = options.maxCoordinateDistanceM ?? DEFAULT_COORDINATE_MATCH_RADIUS_M;
  const panoId = location.panoId?.trim();
  if (panoId) {
    const itemId = index.byPanoId[panoId];
    const item = itemId ? index.items[itemId] : undefined;
    if (item) return { item, method: "panoId" };
  }

  if (!finiteLatLng(location)) return null;

  let best: TriviaMatch | null = null;
  for (const item of Object.values(index.items)) {
    const d = distanceMeters(location, { lat: item.dropLat, lng: item.dropLng });
    if (d > maxCoordinateDistanceM) continue;
    if (!best || d < (best.distanceMeters ?? Number.POSITIVE_INFINITY)) {
      best = { item, method: "coordinates", distanceMeters: d };
    }
  }

  return best;
}
