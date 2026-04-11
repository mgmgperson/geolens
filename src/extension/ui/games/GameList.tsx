import { useMemo, useState } from "react";
import type { GameRecord } from "../../../core/schema";
import { ui } from "../styles";
import { formatTime } from "../formatUtils";

type SortKey = "date" | "score" | "time" | "rounds";

interface GameRow extends GameRecord {
  totalScore: number;
  totalTime: number;
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    year: "numeric", month: "short", day: "numeric",
  });
}

const PAGE_SIZE = 20;

export function GameList(props: {
  games: GameRecord[];
  onSelect: (game: GameRecord) => void;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [mapFilter, setMapFilter] = useState("");
  const [page, setPage] = useState(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const rows: GameRow[] = useMemo(
    () =>
      props.games.map((g) => ({
        ...g,
        totalScore: g.rounds.reduce((s, r) => s + (r.score ?? 0), 0),
        totalTime: g.rounds.reduce((s, r) => s + (r.timeSeconds ?? 0), 0),
      })),
    [props.games]
  );

  const filtered = useMemo(() => {
    const q = mapFilter.toLowerCase();
    return q ? rows.filter((r) => (r.mapName ?? "").toLowerCase().includes(q)) : rows;
  }, [rows, mapFilter]);

  const sorted = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case "date":    return dir * (a.importedAtMs - b.importedAtMs);
        case "score":   return dir * (a.totalScore - b.totalScore);
        case "time":    return dir * (a.totalTime - b.totalTime);
        case "rounds":  return dir * (a.rounds.length - b.rounds.length);
      }
    });
  }, [filtered, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = sorted.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
    setPage(0);
  }

  function arrow(key: SortKey) {
    if (sortKey !== key) return " ↕";
    return sortDir === "asc" ? " ↑" : " ↓";
  }

  return (
    <div style={ui.gamesWrap}>
      {/* Filter row */}
      <div style={ui.gamesFilterRow}>
        <input
          style={ui.gamesFilterInput}
          placeholder="Filter by map name…"
          value={mapFilter}
          onChange={(e) => { setMapFilter(e.target.value); setPage(0); }}
        />
        <span style={{ color: "rgba(255,255,255,0.45)", fontSize: 12 }}>
          {filtered.length} game{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Table */}
      <div style={ui.gamesTable}>
        <div style={ui.gamesHeaderRow}>
          <div style={ui.gamesHeaderCell(sortKey === "date")} onClick={() => handleSort("date")}>
            Date{arrow("date")}
          </div>
          <div style={ui.gamesHeaderCell(false)}>Map</div>
          <div style={ui.gamesHeaderCell(sortKey === "rounds")} onClick={() => handleSort("rounds")}>
            Rounds{arrow("rounds")}
          </div>
          <div style={ui.gamesHeaderCell(sortKey === "score")} onClick={() => handleSort("score")}>
            Score{arrow("score")}
          </div>
          <div style={ui.gamesHeaderCell(sortKey === "time")} onClick={() => handleSort("time")}>
            Time{arrow("time")}
          </div>
        </div>

        {pageRows.length === 0 ? (
          <div style={{ padding: 16, color: "rgba(255,255,255,0.45)", fontSize: 13 }}>
            No games found.
          </div>
        ) : (
          pageRows.map((row, i) => (
            <div
              key={row.gameToken}
              style={ui.gamesRow(hoverIdx === i)}
              onClick={() => props.onSelect(row)}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              <div style={ui.gamesCell}>{formatDate(row.importedAtMs)}</div>
              <div style={ui.gamesCell}>{row.mapName ?? "—"}</div>
              <div style={ui.gamesCell}>{row.rounds.length}</div>
              <div style={ui.gamesCell}>{row.totalScore.toLocaleString()}</div>
              <div style={ui.gamesCell}>{formatTime(row.totalTime)}</div>
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      <div style={ui.gamesPager}>
        <button
          style={ui.modalCloseBtn}
          disabled={safePage === 0}
          onClick={() => setPage((p) => Math.max(0, p - 1))}
        >
          ←
        </button>
        <span>
          Page {safePage + 1} / {totalPages}
        </span>
        <button
          style={ui.modalCloseBtn}
          disabled={safePage >= totalPages - 1}
          onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
        >
          →
        </button>
      </div>
    </div>
  );
}
