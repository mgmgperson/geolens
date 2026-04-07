import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import type { Feature, FeatureCollection } from "geojson";
import type { CountryCode, CountryMeta } from "../core/schema";
import type { CountryFeature, CountryGeom } from "../types/geojson";
import { distanceToBox, distanceToFeature } from "./geoDistance";

interface CountryEntry {
    code: CountryCode; // lowercase
    feature: CountryFeature;
    // bbox = [minLng, minLat, maxLng, maxLat]
    bbox: [number, number, number, number];
}

export class CountryIndex {
    private entries: CountryEntry[] = [];
    private loaded = false;

    constructor(private readonly geojsonUrl: string) {}

    async init(): Promise<void> {
        if (this.loaded) return;

        const res = await fetch(this.geojsonUrl);
        if (!res.ok) throw new Error(`Failed to load country geojson: ${res.status}`);

        const fc = (await res.json()) as FeatureCollection<CountryGeom, any>;
        const entries: CountryEntry[] = [];

        for (const f of fc.features ?? []) {
        if (!f?.geometry) continue;

        const rawCode = f.properties?.code;
        if (!rawCode || typeof rawCode !== "string") continue;

        const code = rawCode.toLowerCase();
        const feature = f as CountryFeature;
        const bbox = computeBBox(feature);

        entries.push({ code, feature, bbox });
        }

        entries.sort((a, b) => bboxArea(a.bbox) - bboxArea(b.bbox));

        this.entries = entries;
        this.loaded = true;
    }

    /**
     * Returns the country code for the given latitude and longitude, or null if not found.
     * If the point is not within any country polygon, searches for the nearest country within a threshold distance.
     */
    countryOf(lat: number, lng: number): CountryCode | null {
        if (!this.loaded) throw new Error("CountryIndex not initialized. Call init() first.");

        // GeoJSON point is [lng, lat]
        const p: [number, number] = [lng, lat];

        // First pass: exact point-in-polygon check
        for (const e of this.entries) {
            const [minLng, minLat, maxLng, maxLat] = e.bbox;
            if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) continue;

            if (booleanPointInPolygon(p as any, e.feature as any)) return e.code;
        }

        // Second pass: shortlist by bbox, then choose nearest polygon
        const maxDistance = 0.5; // degrees
        const candidates: Array<{ code: CountryCode; distance: number }> = [];

        for (const e of this.entries) {
            const distToBBox = distanceToBox(lng, lat, e.bbox);
            if (distToBBox <= maxDistance) {
                const distToPoly = distanceToFeature(lng, lat, e.feature);
                candidates.push({ code: e.code, distance: distToPoly });
            }
        }

        if (candidates.length === 0) return null;

        candidates.sort((a, b) => a.distance - b.distance);
        return candidates[0].distance <= maxDistance ? candidates[0].code : null;
    }

    /**
     * Returns CountryMeta for all features loaded from the GeoJSON.
     * Call after init().
     */
    getAllMetas(): CountryMeta[] {
        return this.entries.map(e => {
            const p = e.feature.properties as Record<string, any>;
            const nullIfMissing = (v: any) => (v && v !== "-99" ? String(v) : null);
            return {
                code: e.code,
                name: String(p.name ?? p.NAME ?? ""),
                ISO_A2: nullIfMissing(p.ISO_A2),
                ISO_A2_EH: nullIfMissing(p.ISO_A2_EH),
                ISO_A3: nullIfMissing(p.ISO_A3),
                ADM0_A3: String(p.ADM0_A3 ?? ""),
                SOVEREIGNT: nullIfMissing(p.SOVEREIGNT),
                SOV_A3: nullIfMissing(p.SOV_A3),
                POSTAL: nullIfMissing(p.POSTAL),
            } satisfies CountryMeta;
        });
    }
}

/**
 * Computes the bounding box of a GeoJSON feature. The bbox is returned as [minLng, minLat, maxLng, maxLat].
 * @param feature The GeoJSON feature to compute the bounding box for. Must have a geometry of type Polygon or MultiPolygon.
 * @returns The bounding box of the feature as [minLng, minLat, maxLng, maxLat]. If the feature has no valid coordinates, returns the global bbox [-180, -90, 180, 90].
 */

function computeBBox(feature: Feature<CountryGeom>): [number, number, number, number] {
    const coords = feature.geometry.coordinates as any;

    let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;

    const visitPoint = (pt: any) => {
        const lng = pt[0], lat = pt[1];
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
    };

    const walk = (node: any) => {
        if (!Array.isArray(node) || node.length === 0) return;

        if (typeof node[0] === "number" && typeof node[1] === "number") {
        visitPoint(node);
        return;
        }
        for (const child of node) walk(child);
    };

    walk(coords);

    if (!Number.isFinite(minLng)) return [-180, -90, 180, 90];
    return [minLng, minLat, maxLng, maxLat];
}

/**
 * Computes the area of a bounding box defined by [minLng, minLat, maxLng, maxLat].
 * @param b The bounding box as [minLng, minLat, maxLng, maxLat].
 * @returns The area of the bounding box, or 0 if the box is invalid.
 */
function bboxArea(b: [number, number, number, number]): number {
    const [minLng, minLat, maxLng, maxLat] = b;
    return Math.max(0, maxLng - minLng) * Math.max(0, maxLat - minLat);
}