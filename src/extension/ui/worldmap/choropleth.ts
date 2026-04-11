import type { CountryAgg } from "../../../core/schema";

export type VisualizationMode = "accuracy" | "score";

function interpolateColor(ratio: number): string {
  const clamped = Math.max(0, Math.min(1, ratio));
  const r = Math.round(255 * (1 - clamped));
  const g = Math.round(255 * clamped);
  return `rgba(${r}, ${g}, 0, 0.6)`;
}

export function getCountryColor(
  code: string,
  allStats: Map<string, CountryAgg>,
  vizMode: VisualizationMode
): string | null {
  const stats = allStats.get(code.toLowerCase());
  if (!stats) return null;

  if (vizMode === "accuracy") {
    if (stats.total === 0) return null;
    return interpolateColor(stats.correct / stats.total);
  }

  if (vizMode === "score") {
    return interpolateColor(Math.min(stats.avgScore / 5000, 1));
  }

  return null;
}
