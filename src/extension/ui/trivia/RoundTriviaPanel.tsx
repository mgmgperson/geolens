import { useEffect, useRef, useState } from "react";
import { subscribeRoundTrivia, type RoundTriviaState } from "../../trivia/triviaBus";
import { ui } from "../styles";

function formatDifficulty(difficulty: number): string {
  const tier =
    difficulty <= 1 ? "MS" :
    difficulty <= 4 ? "HS" :
    difficulty <= 7 ? "College" :
    "Open";
  return `Diff ${difficulty} · ${tier}`;
}

export function RoundTriviaPanel() {
  const [state, setState] = useState<RoundTriviaState | null>(null);
  const [collapsed, setCollapsed] = useState(true);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [revealedClues, setRevealedClues] = useState(1);
  const [showResultClues, setShowResultClues] = useState(false);
  const lastRoundKeyRef = useRef<string | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => subscribeRoundTrivia((next) => {
    setState(next);
    if (!next) {
      lastRoundKeyRef.current = null;
      setDismissedKey(null);
      return;
    }

    const roundKey = `${next.roundIndex}:${next.item.id}`;
    const isNewRound = roundKey !== lastRoundKeyRef.current;
    lastRoundKeyRef.current = roundKey;

    if (isNewRound) {
      setRevealedClues(1);
      setShowResultClues(false);
      setDismissedKey(null);
    }

    // Active rounds start collapsed (spoiler-free opt-in); post-guess results auto-expand
    setCollapsed(next.phase === "active");
  }), []);

  if (!state) return null;

  const stateKey = `${state.phase}:${state.roundIndex}:${state.item.id}`;
  if (dismissedKey === stateKey) return null;

  const clues = state.item.clues ?? [];
  const isActive = state.phase === "active";

  if (isActive) {
    if (clues.length === 0) return null;
    const shownCount = Math.min(revealedClues, clues.length);
    const hasMore = shownCount < clues.length;

    return (
      <aside
        style={ui.triviaPanel(collapsed)}
        aria-live="polite"
        onWheel={(e) => e.stopPropagation()}
      >
        <div style={ui.triviaHeader}>
          <div>
            <div style={ui.triviaEyebrow}>
              Round {state.roundIndex + 1} · Quizbowl Clue {shownCount}/{clues.length}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              style={ui.triviaIconBtn}
              onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? "Show clue" : "Hide clue"}
            >
              {collapsed ? "+" : "-"}
            </button>
            <button
              type="button"
              style={ui.triviaIconBtn}
              onClick={() => setDismissedKey(stateKey)}
              title="Dismiss clues for this round"
            >
              ×
            </button>
          </div>
        </div>

        {!collapsed && (
          <div ref={bodyRef} style={ui.triviaBody}>
            <ol style={ui.triviaClueList}>
              {clues.slice(0, shownCount).map((clue, idx) => (
                <li key={idx} style={ui.triviaClueItem}>
                  <div style={ui.triviaClueIndex}>Clue {idx + 1}</div>
                  <div>{clue}</div>
                </li>
              ))}
            </ol>
            {hasMore && (
              <button
                type="button"
                style={ui.triviaActionBtn}
                onClick={() => {
                  setRevealedClues((c) => Math.min(c + 1, clues.length));
                  requestAnimationFrame(() => {
                    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
                  });
                }}
              >
                Next Clue ({shownCount + 1}/{clues.length})
              </button>
            )}
          </div>
        )}
      </aside>
    );
  }

  const hasTags = Boolean(
    state.item.category || state.item.subcategory || state.item.difficulty != null || state.item.isPhotosphere
  );

  return (
    <aside
      style={ui.triviaPanel(collapsed)}
      aria-live="polite"
      onWheel={(e) => e.stopPropagation()}
    >
      <div style={ui.triviaHeader}>
        <div>
          <div style={ui.triviaEyebrow}>Round {state.roundIndex + 1} context</div>
          {!collapsed && <div style={ui.triviaTitle}>{state.item.title}</div>}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            style={ui.triviaIconBtn}
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? "Expand trivia" : "Collapse trivia"}
          >
            {collapsed ? "+" : "-"}
          </button>
          <button
            type="button"
            style={ui.triviaIconBtn}
            onClick={() => setDismissedKey(stateKey)}
            title="Close trivia"
          >
            ×
          </button>
        </div>
      </div>

      {!collapsed && (
        <div style={ui.triviaBody}>
          <div style={ui.triviaAnswer}>{state.item.answerline}</div>
          {state.item.locationNote && (
            <div style={ui.triviaEyebrow}>{state.item.locationNote}</div>
          )}
          <p style={ui.triviaBlurb}>{state.item.blurb}</p>
          {hasTags && (
            <div style={ui.triviaMetaRow}>
              {state.item.category && <span style={ui.triviaPill}>{state.item.category}</span>}
              {state.item.subcategory && <span style={ui.triviaPill}>{state.item.subcategory}</span>}
              {state.item.difficulty != null && (
                <span style={ui.triviaPill}>{formatDifficulty(state.item.difficulty)}</span>
              )}
              {state.item.isPhotosphere && <span style={ui.triviaPill}>Photosphere</span>}
            </div>
          )}
          {clues.length > 0 && (
            <div>
              <button
                type="button"
                style={ui.triviaSecondaryBtn}
                onClick={() => setShowResultClues((v) => !v)}
              >
                {showResultClues ? "Hide Quizbowl Clues" : `Show Quizbowl Clues (${clues.length})`}
              </button>
              {showResultClues && (
                <ol style={ui.triviaClueList}>
                  {clues.map((clue, idx) => (
                    <li key={idx} style={ui.triviaClueItem}>
                      <div style={ui.triviaClueIndex}>Clue {idx + 1}</div>
                      <div>{clue}</div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {state.item.sourceUrl && (
              <a href={state.item.sourceUrl} target="_blank" rel="noreferrer" style={ui.triviaSource}>
                Wikipedia
              </a>
            )}
            <a
              href={`https://www.qbreader.org/db?queryString=${encodeURIComponent(state.item.answerline)}&searchType=answer`}
              target="_blank"
              rel="noreferrer"
              style={ui.triviaSource}
            >
              QBReader
            </a>
          </div>
        </div>
      )}
    </aside>
  );
}
