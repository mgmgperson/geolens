import { useMemo } from "react";
import type { CountryFeatureCollection } from "../../../../types/geojson";
import { featureToPath, getCountryCode, getCountryName } from "../../mapUtils";

export interface MapPath {
  idx: number;
  code: string;
  name: string;
  d: string;
}

export function useMapPaths(
  geojson: CountryFeatureCollection,
  width: number,
  height: number
): MapPath[] {
  return useMemo(() => {
    return geojson.features
      .map((f, idx) => {
        const code = getCountryCode(f.properties);
        if (!code) return null;
        const name = getCountryName(f.properties);
        const d = featureToPath(f, width, height);
        if (!d) return null;
        return { idx, code: String(code), name, d };
      })
      .filter(Boolean) as MapPath[];
  }, [geojson, width, height]);
}
