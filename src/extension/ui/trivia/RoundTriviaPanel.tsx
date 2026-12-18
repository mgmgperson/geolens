import { useEffect, useState } from "react";
import { subscribeRoundTrivia, type RoundTriviaState } from "../../trivia/triviaBus";
import { ui } from "../styles";

export function RoundTriviaPanel() {
  const [state, setState] = useState<RoundTriviaState | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [dismissedId, setDismissedId] = useState<string | null>(null);

  useEffect(() => subscribeRoundTrivia((next) => {
    setState(next);
    setCollapsed(false);
    if (!next || next.item.id !== dismissedId) setDismissedId(null);
  }), [dismissedId]);

  if (!state || dismissedId === state.item.id) return null;

  const hasTags = Boolean(state.item.category || state.item.subcategory);

  return (
    <aside style={ui.triviaPanel(collapsed)} aria-live="polite">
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
            onClick={() => setDismissedId(state.item.id)}
            title="Close trivia"
          >
            ×
          </button>
        </div>
      </div>

      {!collapsed && (
        <div style={ui.triviaBody}>
          <div style={ui.triviaAnswer}>{state.item.answerline}</div>
          <p style={ui.triviaBlurb}>{state.item.blurb}</p>
          {hasTags && (
            <div style={ui.triviaMetaRow}>
              {state.item.category && <span style={ui.triviaPill}>{state.item.category}</span>}
              {state.item.subcategory && <span style={ui.triviaPill}>{state.item.subcategory}</span>}
            </div>
          )}
          {state.item.sourceUrl && (
            <a href={state.item.sourceUrl} target="_blank" rel="noreferrer" style={ui.triviaSource}>
              Source
            </a>
          )}
        </div>
      )}
    </aside>
  );
}
