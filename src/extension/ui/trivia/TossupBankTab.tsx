import { useEffect, useMemo, useState } from "react";
import { matchesDifficultyTier } from "../../../academic/triviaMatcher";
import type { AnyTriviaIndex, DifficultyTier } from "../../../academic/triviaTypes";
import { loadTriviaIndex } from "../../trivia/triviaIndexLoader";
import {
  clearSeenQbIds,
  fetchTossupCluesById,
  getSavedDifficultyTier,
  getSeenQbIds,
  setSavedDifficultyTier,
} from "../../trivia/qbTossupClient";
import { ui } from "../styles";

interface BankRow {
  key: string;
  qbId?: string;
  answerline: string;
  placeTitle: string;
  blurb: string;
  sourceUrl?: string;
  subcategory?: string;
  difficulty?: number;
  locationNote?: string;
  isPhotosphere?: boolean;
  bundledClues?: string[];
}

const DIFFICULTY_TIERS: Array<{ id: DifficultyTier; label: string }> = [
  { id: "all", label: "All" },
  { id: "hs", label: "HS (1–4)" },
  { id: "college", label: "College (5–7)" },
  { id: "open", label: "Open (8–10)" },
];

function flattenIndex(index: AnyTriviaIndex): { placeCount: number; rows: BankRow[] } {
  if (index.version === 2) {
    const rows: BankRow[] = [];
    for (const [placeId, place] of Object.entries(index.places)) {
      const pool = index.tossupsByPlace[placeId] ?? [];
      if (pool.length === 0) {
        rows.push({
          key: placeId,
          answerline: place.title ?? placeId,
          placeTitle: place.title ?? placeId,
          blurb: place.blurb ?? "",
          sourceUrl: place.sourceUrl,
          isPhotosphere: place.isPhotosphere,
        });
        continue;
      }
      for (const [qbId, topicId, difficulty, subcategory, answerline, locationNote] of pool) {
        const topic = index.topics?.[topicId];
        rows.push({
          key: `${placeId}::${qbId}`,
          qbId,
          answerline,
          placeTitle: topic?.title ?? place.title ?? answerline,
          blurb: topic?.blurb ?? place.blurb ?? "",
          sourceUrl: topic?.sourceUrl ?? place.sourceUrl,
          subcategory: subcategory ?? undefined,
          difficulty: difficulty ?? undefined,
          locationNote: locationNote || undefined,
          isPhotosphere: place.isPhotosphere,
        });
      }
    }
    return { placeCount: Object.keys(index.places).length, rows };
  }

  const items = Object.values(index.items);
  return {
    placeCount: items.length,
    rows: items.map((item) => ({
      key: item.id,
      qbId: item.qbId,
      answerline: item.answerline,
      placeTitle: item.title,
      blurb: item.blurb,
      sourceUrl: item.sourceUrl,
      subcategory: item.subcategory,
      difficulty: item.difficulty,
      locationNote: item.locationNote,
      isPhotosphere: item.isPhotosphere,
      bundledClues: item.clues,
    })),
  };
}

export function TossupBankTab() {
  const [index, setIndex] = useState<AnyTriviaIndex | null>(null);
  const [tier, setTier] = useState<DifficultyTier>(() => getSavedDifficultyTier());
  const [seenIds, setSeenIds] = useState<Set<string>>(() => getSeenQbIds());
  const [query, setQuery] = useState("");
  const [onlySeen, setOnlySeen] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [loadedClues, setLoadedClues] = useState<Record<string, string[]>>({});
  const [loadingKey, setLoadingKey] = useState<string | null>(null);

  useEffect(() => {
    void loadTriviaIndex().then(setIndex);
  }, []);

  const { placeCount, rows } = useMemo(
    () => (index ? flattenIndex(index) : { placeCount: 0, rows: [] }),
    [index]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (!matchesDifficultyTier(row.difficulty, tier)) return false;
      if (onlySeen && (!row.qbId || !seenIds.has(row.qbId))) return false;
      if (!q) return true;
      return (
        row.answerline.toLowerCase().includes(q) ||
        row.placeTitle.toLowerCase().includes(q) ||
        (row.locationNote?.toLowerCase().includes(q) ?? false) ||
        (row.subcategory?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [rows, tier, onlySeen, seenIds, query]);

  async function toggleRow(row: BankRow) {
    if (expandedKey === row.key) {
      setExpandedKey(null);
      return;
    }
    setExpandedKey(row.key);
    if (row.bundledClues?.length || loadedClues[row.key] || !row.qbId) return;

    setLoadingKey(row.key);
    const clues = await fetchTossupCluesById(row.qbId);
    setLoadedClues((prev) => ({ ...prev, [row.key]: clues }));
    setLoadingKey((cur) => (cur === row.key ? null : cur));
  }

  if (!index) {
    return <div style={{ padding: 16, color: "white", opacity: 0.8 }}>Loading tossup bank…</div>;
  }

  const seenCount = rows.filter((r) => r.qbId && seenIds.has(r.qbId)).length;
  const visibleRows = filtered.slice(0, 100);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: 16, gap: 12, color: "white" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 12, opacity: 0.75, marginRight: 4 }}>Round Difficulty:</span>
          {DIFFICULTY_TIERS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              style={{
                ...ui.triviaPill,
                cursor: "pointer",
                borderColor: tier === opt.id ? "rgba(147, 197, 253, 0.85)" : undefined,
                background: tier === opt.id ? "rgba(59, 130, 246, 0.25)" : undefined,
                color: tier === opt.id ? "#ffffff" : undefined,
              }}
              onClick={() => {
                setTier(opt.id);
                setSavedDifficultyTier(opt.id);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12, opacity: 0.85 }}>
          <span>
            {placeCount} places · {rows.length} tossups · {seenCount} seen
          </span>
          {seenCount > 0 && (
            <button
              type="button"
              style={{ ...ui.triviaPill, cursor: "pointer" }}
              onClick={() => {
                clearSeenQbIds();
                setSeenIds(new Set());
              }}
            >
              Reset Seen
            </button>
          )}
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by answerline, site, or subcategory…"
          style={{
            flex: 1,
            padding: "8px 12px",
            borderRadius: 10,
            border: "1px solid rgba(255,255,255,0.16)",
            background: "rgba(255,255,255,0.06)",
            color: "white",
            fontSize: 13,
            outline: "none",
          }}
        />
        <button
          type="button"
          style={{
            ...ui.triviaPill,
            cursor: "pointer",
            borderColor: onlySeen ? "rgba(147, 197, 253, 0.85)" : undefined,
            color: onlySeen ? "#ffffff" : undefined,
          }}
          onClick={() => setOnlySeen((v) => !v)}
        >
          {onlySeen ? "Seen Only ✓" : "Seen Only"}
        </button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
        {visibleRows.length === 0 ? (
          <div style={{ padding: 20, opacity: 0.7, fontSize: 13 }}>No matching tossups.</div>
        ) : (
          visibleRows.map((row) => {
            const isExpanded = expandedKey === row.key;
            const isSeen = Boolean(row.qbId && seenIds.has(row.qbId));
            const clues = row.bundledClues ?? loadedClues[row.key];

            return (
              <div
                key={row.key}
                style={{
                  borderRadius: 12,
                  border: "1px solid rgba(255,255,255,0.12)",
                  background: "rgba(255,255,255,0.04)",
                  padding: "10px 12px",
                }}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => void toggleRow(row)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") void toggleRow(row);
                  }}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    cursor: "pointer",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {row.answerline}{" "}
                      {isSeen && <span style={{ fontSize: 11, color: "#93c5fd", fontWeight: 600 }}>✓ seen</span>}
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.72, marginTop: 2 }}>
                      {row.locationNote || row.placeTitle}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {row.subcategory && <span style={ui.triviaPill}>{row.subcategory}</span>}
                    {row.difficulty != null && <span style={ui.triviaPill}>Diff {row.difficulty}</span>}
                    {row.isPhotosphere && <span style={ui.triviaPill}>Photosphere</span>}
                  </div>
                </div>

                {isExpanded && (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.1)", display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontSize: 12.5, lineHeight: 1.45, opacity: 0.9 }}>{row.blurb}</div>
                    {loadingKey === row.key ? (
                      <div style={{ fontSize: 12, opacity: 0.7 }}>Fetching clues from QBReader…</div>
                    ) : clues && clues.length > 0 ? (
                      <ol style={ui.triviaClueList}>
                        {clues.map((clue, idx) => (
                          <li key={idx} style={ui.triviaClueItem}>
                            <div style={ui.triviaClueIndex}>Clue {idx + 1}</div>
                            <div>{clue}</div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <div style={{ fontSize: 12, opacity: 0.65 }}>No clues available for this item.</div>
                    )}
                    <div style={{ display: "flex", gap: 12 }}>
                      {row.sourceUrl && (
                        <a href={row.sourceUrl} target="_blank" rel="noreferrer" style={ui.triviaSource}>
                          Wikipedia
                        </a>
                      )}
                      <a
                        href={`https://www.qbreader.org/db?queryString=${encodeURIComponent(row.answerline)}&searchType=answer`}
                        target="_blank"
                        rel="noreferrer"
                        style={ui.triviaSource}
                      >
                        QBReader
                      </a>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
        {filtered.length > 100 && (
          <div style={{ padding: 8, textAlign: "center", fontSize: 12, opacity: 0.65 }}>
            Showing first 100 of {filtered.length} matching tossups — use search to narrow down.
          </div>
        )}
      </div>
    </div>
  );
}
