import type { Feature } from "geojson";
import type { CountryGeom } from "../types/geojson";

/**
 * Computes the minimum distance from a point to a bounding box.
 * Returns 0 if the point is inside the box.
 * @param lng The longitude of the point.
 * @param lat The latitude of the point.
 * @param bbox The bounding box as [minLng, minLat, maxLng, maxLat].
 * @returns The minimum distance in degrees from the point to the box edge.
 */
export function distanceToBox(lng: number, lat: number, bbox: [number, number, number, number]): number {
    const [minLng, minLat, maxLng, maxLat] = bbox;

    // If point is inside the box, distance is 0
    if (lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat) return 0;

    // Compute closest point on box
    const closestLng = Math.max(minLng, Math.min(maxLng, lng));
    const closestLat = Math.max(minLat, Math.min(maxLat, lat));

    // Euclidean distance in degrees
    const dLng = lng - closestLng;
    const dLat = lat - closestLat;
    return Math.sqrt(dLng * dLng + dLat * dLat);
}

/**
 * Computes the minimum distance from a point to a GeoJSON feature (Polygon or MultiPolygon).
 * @param lng The longitude of the point.
 * @param lat The latitude of the point.
 * @param feature The GeoJSON feature to compute the distance to. Must have a geometry of type Polygon or MultiPolygon.
 * @returns The minimum distance in degrees from the point to the feature's geometry.
 */
export function distanceToFeature(lng: number, lat: number, feature: Feature<CountryGeom>): number {
    const g = feature.geometry;

    if (g.type === "Polygon") {
        return distanceToPolygon(lng, lat, g.coordinates);
    }

    let best = Infinity;
    for (const poly of g.coordinates) {
        const d = distanceToPolygon(lng, lat, poly);
        if (d < best) best = d;
    }
    return best;
}

/**
 * Computes the minimum distance from a point to a polygon defined by its rings.
 * @param lng The longitude of the point.
 * @param lat The latitude of the point.
 * @param rings The coordinates of the polygon's rings, where the first ring is the outer boundary and subsequent rings are holes. Each ring is an array of [lng, lat] points.
 * @returns The minimum distance in degrees from the point to the polygon's edges. If the point is inside the polygon, returns 0.
 */
function distanceToPolygon(lng: number, lat: number, rings: number[][][]): number {
    let best = Infinity;

    for (const ring of rings) {
        if (!ring || ring.length < 2) continue;

        for (let i = 0; i < ring.length - 1; i++) {
            const a = ring[i];
            const b = ring[i + 1];
            const d = distancePointToSegment(lng, lat, a[0], a[1], b[0], b[1]);
            if (d < best) best = d;
        }

        // close ring if needed
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
            const d = distancePointToSegment(lng, lat, last[0], last[1], first[0], first[1]);
            if (d < best) best = d;
        }
    }

    return best;
}

/**
 * Computes the minimum distance from a point to a line segment defined by two points.
 * @param px The longitude of the point.
 * @param py The latitude of the point.
 * @param x1 The longitude of the first endpoint of the segment.
 * @param y1 The latitude of the first endpoint of the segment.
 * @param x2 The longitude of the second endpoint of the segment.
 * @param y2 The latitude of the second endpoint of the segment.
 * @returns The minimum distance in degrees from the point to the line segment.
 */
function distancePointToSegment(
    px: number,
    py: number,
    ax: number,
    ay: number,
    bx: number,
    by: number
): number {
    const abx = bx - ax;
    const aby = by - ay;
    const apx = px - ax;
    const apy = py - ay;

    const abLen2 = abx * abx + aby * aby;
    if (abLen2 === 0) {
        const dx = px - ax;
        const dy = py - ay;
        return Math.sqrt(dx * dx + dy * dy);
    }

    let t = (apx * abx + apy * aby) / abLen2;
    t = Math.max(0, Math.min(1, t));

    const closestX = ax + t * abx;
    const closestY = ay + t * aby;

    const dx = px - closestX;
    const dy = py - closestY;
    return Math.sqrt(dx * dx + dy * dy);
}
