import type { CountryFeature } from "../../types/geojson";

export function projectEquirect(
  lon: number,
  lat: number,
  width: number,
  height: number
): readonly [number, number] {
  const x = ((lon + 180) / 360) * width;
  const y = ((90 - lat) / 180) * height;
  return [x, y] as const;
}

function polygonToPath(rings: number[][][], width: number, height: number): string {
  let d = "";
  for (const ring of rings) {
    if (!ring?.length) continue;
    const [x0, y0] = projectEquirect(ring[0][0], ring[0][1], width, height);
    d += `M ${x0} ${y0} `;
    for (let i = 1; i < ring.length; i++) {
      const [x, y] = projectEquirect(ring[i][0], ring[i][1], width, height);
      d += `L ${x} ${y} `;
    }
    d += "Z ";
  }
  return d.trim();
}

export function featureToPath(feature: CountryFeature, width: number, height: number): string {
  const g = feature.geometry;
  if (g.type === "Polygon") return polygonToPath(g.coordinates, width, height);
  return g.coordinates.map((poly) => polygonToPath(poly, width, height)).join(" ");
}

export function getCountryCode(props: Record<string, any>): string | null {
  const c = props.code ?? props.ISO_A2 ?? props.iso_a2 ?? props.POSTAL ?? null;
  return c ? String(c) : null;
}

export function getCountryName(props: Record<string, any>): string {
  return String(props.name ?? props.NAME ?? props.ADMIN ?? "Unknown");
}
