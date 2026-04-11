import { useState } from "react";
import type { GameRecord } from "../../../core/schema";
import type { CountryFeatureCollection } from "../../../types/geojson";
import { ui } from "../styles";
import { formatTime } from "../formatUtils";
import { GameMap } from "./GameMap";
import { RoundList } from "./RoundList";

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    year: "numeric", month: "short", day: "numeric",
  });
}

export function GameDetail(props: {
  game: GameRecord;
  geojson: CountryFeatureCollection;
  onBack: () => void;
}) {
  const [selectedRoundIndex, setSelectedRoundIndex] = useState<number | null>(null);

  const { game } = props;
  const totalScore = game.rounds.reduce((s, r) => s + (r.score ?? 0), 0);
  const totalTime = game.rounds.reduce((s, r) => s + (r.timeSeconds ?? 0), 0);

  return (
    <div style={ui.overlayBody}>
      {/* Map */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <GameMap
          geojson={props.geojson}
          rounds={game.rounds}
          selectedRoundIndex={selectedRoundIndex}
        />
      </div>

      {/* Right panel */}
      <div style={{ ...ui.panel, display: "flex", flexDirection: "column" }}>
        <button onClick={props.onBack} style={{ ...ui.modalCloseBtn, alignSelf: "flex-start", marginBottom: 10 }}>
          ← Back
        </button>

        <div style={{ fontWeight: 900, fontSize: 16, color: "white" }}>
          {game.mapName ?? "Unknown Map"}
        </div>
        <div style={{ marginTop: 4, fontSize: 12, opacity: 0.6 }}>
          {formatDate(game.importedAtMs)}
        </div>

        <div style={{ ...ui.cardRow, marginTop: 10 }}>
          <span style={{ opacity: 0.75, fontSize: 13 }}>Score</span>
          <span style={{ fontWeight: 800, color: "rgba(80,160,255,0.9)" }}>
            {totalScore.toLocaleString()}
          </span>
        </div>
        <div style={ui.cardRow}>
          <span style={{ opacity: 0.75, fontSize: 13 }}>Time</span>
          <span style={{ fontWeight: 800 }}>{formatTime(totalTime)}</span>
        </div>
        <div style={ui.cardRow}>
          <span style={{ opacity: 0.75, fontSize: 13 }}>Rounds</span>
          <span style={{ fontWeight: 800 }}>{game.rounds.length}</span>
        </div>

        <div style={{ marginTop: 10, fontWeight: 700, fontSize: 13, color: "white", opacity: 0.7 }}>
          Rounds
        </div>

        <RoundList
          rounds={game.rounds}
          selectedIndex={selectedRoundIndex}
          onSelect={setSelectedRoundIndex}
        />
      </div>
    </div>
  );
}
