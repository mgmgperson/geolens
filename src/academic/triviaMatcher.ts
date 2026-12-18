import type { TriviaIndex, TriviaMatch, TriviaRoundLocation } from "./triviaTypes";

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

export function matchTriviaForRound(
  index: TriviaIndex,
  location: TriviaRoundLocation,
  maxCoordinateDistanceM = DEFAULT_COORDINATE_MATCH_RADIUS_M
): TriviaMatch | null {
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
