import { join } from "node:path";
import { distanceMeters } from "./core.mjs";
import { fetchJson, readJsonIfExists, writeJson } from "./io.mjs";

const STREETVIEW_METADATA = "https://maps.googleapis.com/maps/api/streetview/metadata";
const STREETVIEW_SEARCH_RADII_M = [0, 75, 150, 300, 600, 1000, 1500, 2500, 5000];
const STREETVIEW_SEARCH_BEARINGS = [0, 45, 90, 135, 180, 225, 270, 315];

function toRad(degrees) {
  return degrees * Math.PI / 180;
}

function toDeg(radians) {
  return radians * 180 / Math.PI;
}

export function isOfficialStreetViewMetadata(response) {
  return typeof response?.copyright === "string" && response.copyright.includes("Google");
}

/**
 * Selects the nearest valid photosphere (or any valid pano) from recorded concentric probe results.
 * Allows `--prefer-official` to fall back to photospheres with zero extra API calls.
 */
export function selectBestPhotosphereFromProbes(probes, origin) {
  if (!Array.isArray(probes) || !origin) return null;
  const byPano = new Map();

  for (const probe of probes) {
    if (probe?.status !== "OK" || !probe?.pano_id || !probe?.location) continue;
    const dist = Math.round(distanceMeters(origin, probe.location));
    const existing = byPano.get(probe.pano_id);
    if (!existing || dist < existing.distance_m) {
      byPano.set(probe.pano_id, {
        status: "OK",
        pano_id: probe.pano_id,
        location: probe.location,
        date: probe.date,
        copyright: probe.copyright,
        official: Boolean(probe.official),
        query_radius_m: probe.query?.radius,
        query_bearing: probe.query?.bearing,
        distance_m: dist,
      });
    }
  }

  return [...byPano.values()].sort((a, b) => a.distance_m - b.distance_m)[0] ?? null;
}

export function destinationPoint(origin, distanceM, bearingDeg) {
  if (distanceM === 0) return origin;
  const earthRadiusM = 6371008.8;
  const angularDistance = distanceM / earthRadiusM;
  const bearing = toRad(bearingDeg);
  const lat1 = toRad(origin.lat);
  const lng1 = toRad(origin.lng);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
    Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing)
  );
  const lng2 = lng1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2)
  );

  return {
    lat: toDeg(lat2),
    lng: ((toDeg(lng2) + 540) % 360) - 180,
  };
}

export function buildStreetViewProbeRings(origin) {
  const rings = [];
  for (const radius of STREETVIEW_SEARCH_RADII_M) {
    if (radius === 0) {
      rings.push([{ ...origin, radius, bearing: 0 }]);
      continue;
    }
    const ring = [];
    for (const bearing of STREETVIEW_SEARCH_BEARINGS) {
      ring.push({ ...destinationPoint(origin, radius, bearing), radius, bearing });
    }
    rings.push(ring);
  }
  return rings;
}

async function cachedStreetViewJson(cachePath, origin, fetcher) {
  const cached = await readJsonIfExists(cachePath);
  const staleZeroResult = cached?.status === "ZERO_RESULTS" && !Array.isArray(cached.probes);
  const cachedOrigin = cached?.probes?.[0]?.query;
  const originChanged =
    cachedOrigin != null &&
    Number.isFinite(cachedOrigin.lat) &&
    Number.isFinite(cachedOrigin.lng) &&
    distanceMeters(origin, cachedOrigin) > 500;
  if (cached && cached.status !== "REQUEST_DENIED" && !cached.legacySingleProbe && !staleZeroResult && !originChanged) {
    return cached;
  }
  const value = await fetcher();
  await writeJson(cachePath, value);
  return value;
}

async function fetchStreetViewMetadataAt(point, key, rateLimiter) {
  const params = new URLSearchParams({
    location: `${point.lat},${point.lng}`,
    key,
  });
  return fetchJson(`${STREETVIEW_METADATA}?${params}`, { rateLimiter });
}

export async function resolveStreetView(enrichment, topic, cacheDir, options = {}) {
  if (topic.drop_lat != null && topic.drop_lng != null) return {};
  if (topic.panoId) return {};
  if (enrichment.true_lat == null || enrichment.true_lng == null) return {};

  const key = process.env.GOOGLE_STREET_VIEW_API_KEY;
  if (!key) return {};

  const preferOfficial = Boolean(options.preferOfficial);
  const officialOnly = !preferOfficial && (options.officialOnly || process.env.ACADEMIC_MAP_OFFICIAL_ONLY === "1");
  const coverageMode = preferOfficial ? "prefer_official" : officialOnly ? "official_only" : "any";
  // Both official_only and prefer_official share the `.official.json` cache (which records all probes)
  const useOfficialCache = officialOnly || preferOfficial;
  // Share Street View cache across topics/tossups that resolve to the same Wikidata site QID
  const cacheKey = enrichment.coordinate_source_qid
    ? enrichment.coordinate_source_qid
    : topic.qb_id
      ? (enrichment.wikidata_qid || topic.id)
      : topic.id;
  const cachePath = join(cacheDir, "streetview", `${cacheKey}${useOfficialCache ? ".official" : ""}.json`);
  const origin = { lat: enrichment.true_lat, lng: enrichment.true_lng };

  const json = await cachedStreetViewJson(cachePath, origin, async () => {
    const byPano = new Map();
    const probes = [];
    for (const ring of buildStreetViewProbeRings(origin)) {
      let acceptedInRing = false;
      for (const point of ring) {
        const response = await fetchStreetViewMetadataAt(point, key, options.rateLimiter);
        probes.push({
          query: point,
          status: response.status,
          pano_id: response.pano_id,
          location: response.location,
          copyright: response.copyright,
          date: response.date,
          official: isOfficialStreetViewMetadata(response),
        });

        if (response.status !== "OK" || !response.pano_id || !response.location) continue;
        if (useOfficialCache && !isOfficialStreetViewMetadata(response)) continue;
        acceptedInRing = true;
        const candidate = {
          status: response.status,
          pano_id: response.pano_id,
          location: response.location,
          date: response.date,
          copyright: response.copyright,
          official: isOfficialStreetViewMetadata(response),
          query_radius_m: point.radius,
          query_bearing: point.bearing,
          distance_m: Math.round(distanceMeters(origin, response.location)),
        };

        const existing = byPano.get(response.pano_id);
        if (!existing || candidate.distance_m < existing.distance_m) {
          byPano.set(response.pano_id, candidate);
        }
      }
      if (acceptedInRing) break;
    }

    const best = [...byPano.values()].sort((a, b) => a.distance_m - b.distance_m)[0];
    if (!best) {
      return {
        status: "ZERO_RESULTS",
        official_only: useOfficialCache,
        search_radius_m: Math.max(...STREETVIEW_SEARCH_RADII_M),
        probes,
      };
    }

    return {
      ...best,
      official_only: useOfficialCache,
      search_radius_m: Math.max(...STREETVIEW_SEARCH_RADII_M),
      probes,
    };
  });

  const resolved =
    json.status === "OK"
      ? json
      : preferOfficial
        ? selectBestPhotosphereFromProbes(json.probes, origin)
        : null;

  if (!resolved) {
    return {
      streetview_official_only: officialOnly,
      streetview_coverage_mode: coverageMode,
    };
  }

  return {
    drop_lat: resolved.location?.lat,
    drop_lng: resolved.location?.lng,
    panoId: resolved.pano_id,
    pano_date: resolved.date,
    pano_copyright: resolved.copyright,
    pano_official: resolved.official,
    streetview_official_only: officialOnly,
    streetview_coverage_mode: coverageMode,
    streetview_query_radius_m: resolved.query_radius_m,
    streetview_search_radius_m: json.search_radius_m,
  };
}
