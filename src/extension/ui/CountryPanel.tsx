import type { CountryAgg } from "../../core/schema";
import { ui } from "./styles";
import { formatDistance, formatTime } from "./formatUtils";

function formatValue(key: string, value: unknown): string {
  if (value == null) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "number") {
    if (key === "avgDistanceMeters") return formatDistance(value);
    if (key === "avgTimeSeconds") return formatTime(value);
    return value % 1 === 0 ? String(value) : value.toFixed(2);
  }
  return String(value);
}

const LABELS: Record<string, string> = {
  country: "Country",
  total: "Total",
  correct: "Correct",
  avgScore: "Avg Score",
  avgDistanceMeters: "Avg Distance",
  avgTimeSeconds: "Avg Time",
};

export function CountryPanel(props: {
  selected: { code: string; name: string } | null;
  loading: boolean;
  stats: CountryAgg | null;
}) {
  return (
    <div style={ui.panel}>
      {!props.selected ? (
        <div style={{ opacity: 0.85, lineHeight: 1.4 }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>Country</div>
          <div style={{ marginTop: 8, opacity: 0.75 }}>
            Click a country on the map to view stats.
          </div>
        </div>
      ) : (
        <>
          <div style={{ fontWeight: 900, fontSize: 18 }}>{props.selected.name}</div>
          <div style={{ marginTop: 4, opacity: 0.8 }}>
            Code: <span style={{ fontWeight: 700 }}>{props.selected.code}</span>
          </div>

          <div style={{ marginTop: 14, fontWeight: 800 }}>Stats</div>

          {props.loading ? (
            <div style={{ marginTop: 10, opacity: 0.75 }}>Loading…</div>
          ) : !props.stats ? (
            <div style={{ marginTop: 10, opacity: 0.75 }}>No data yet.</div>
          ) : (
            <div style={{ marginTop: 10 }}>
              {(Object.entries(props.stats) as [string, unknown][])
                .filter(([k]) => k !== "country")
                .map(([k, v]) => (
                  <div key={k} style={ui.cardRow}>
                    <div style={{ opacity: 0.85 }}>{LABELS[k] ?? k}</div>
                    <div style={{ fontWeight: 800, textAlign: "right" }}>
                      {formatValue(k, v)}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
