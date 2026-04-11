import { useState } from "react";
import type { RoundEvent } from "../../../core/schema";
import { ui } from "../styles";
import { formatDistance, formatTime } from "../formatUtils";

function fmt(label: string, value: string | number | null | undefined) {
  if (value == null) return null;
  return (
    <div>
      <span style={{ opacity: 0.6 }}>{label}: </span>
      <span style={{ fontWeight: 700 }}>{value}</span>
    </div>
  );
}

export function RoundList(props: {
  rounds: RoundEvent[];
  selectedIndex: number | null;
  onSelect: (idx: number | null) => void;
}) {
  return (
    <div style={{ marginTop: 10, overflowY: "auto", flex: 1, minHeight: 0 }}>
      {props.rounds.map((r, i) => {
        const isSel = props.selectedIndex === i;
        return (
          <div
            key={i}
            style={ui.roundItem(isSel)}
            onClick={() => props.onSelect(isSel ? null : i)}
          >
            <div style={ui.roundItemHeader}>
              <span>Round {i + 1}</span>
              <span style={{ color: "rgba(80,160,255,0.9)" }}>
                {r.score != null ? `${r.score.toLocaleString()} pts` : "—"}
              </span>
            </div>

            <div style={ui.roundItemMeta}>
              {r.distanceMeters != null && (
                <span>{formatDistance(r.distanceMeters)}</span>
              )}
              {r.timeSeconds != null && (
                <span>{formatTime(r.timeSeconds)}</span>
              )}
            </div>

            {isSel && (
              <div style={ui.roundItemExpanded}>
                {fmt("Actual", r.actualCountry ?? "Unknown")}
                {fmt("Guessed", r.guessCountry ?? "Unknown")}
                {fmt("Actual coords", `${r.actual.lat.toFixed(4)}, ${r.actual.lng.toFixed(4)}`)}
                {fmt("Guess coords", `${r.guess.lat.toFixed(4)}, ${r.guess.lng.toFixed(4)}`)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
