import type { CSSProperties } from "react";

const z = 2147483647;

export const ui = {
  // Button
  fab: {
    position: "fixed",
    left: 16,
    bottom: 16,
    zIndex: z,
    padding: "10px 12px",
    borderRadius: 999,
    border: "1px solid rgba(255,255,255,0.18)",
    background: "rgba(20,20,24,0.92)",
    color: "white",
    boxShadow: "0 10px 30px rgba(0,0,0,0.35)",
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 600,
    userSelect: "none",
  } satisfies CSSProperties,

  // Modal
  backdrop: {
    position: "fixed",
    inset: 0,
    zIndex: z,
    background: "rgba(0,0,0,0.45)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  } satisfies CSSProperties,

  modal: {
    width: "min(1100px, 96vw)",
    height: "min(720px, 92vh)",
    borderRadius: 18,
    background: "rgba(18,18,22,0.96)",
    border: "1px solid rgba(255,255,255,0.12)",
    boxShadow: "0 18px 60px rgba(0,0,0,0.55)",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  } satisfies CSSProperties,

  modalHeader: {
    padding: "14px 16px",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottom: "1px solid rgba(255,255,255,0.10)",
  } satisfies CSSProperties,

  modalTitle: {
    color: "white",
    fontWeight: 700,
    fontSize: 15,
  } satisfies CSSProperties,

  modalCloseBtn: {
    border: "1px solid rgba(255,255,255,0.14)",
    background: "rgba(255,255,255,0.06)",
    color: "white",
    borderRadius: 10,
    padding: "6px 10px",
    cursor: "pointer",
    fontWeight: 600,
  } satisfies CSSProperties,

  modalBody: {
    flex: 1,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
  } satisfies CSSProperties,

  // Layout
  overlayBody: {
    display: "flex",
    height: "100%",
  } satisfies CSSProperties,

  // Map
  mapWrap: {
    width: "100%",
    height: "100%",
    padding: 12,
    boxSizing: "border-box",
    position: "relative",
  } satisfies CSSProperties,

  countryPath: (selected: boolean, choroplethColor?: string | null): CSSProperties => ({
    cursor: "pointer",
    fill: selected
      ? "rgba(80,160,255,0.45)"
      : choroplethColor ?? "rgba(255,255,255,0.10)",
    stroke: "rgba(255,255,255,0.22)",
    strokeWidth: 0.6,
  }),

  mapEmptyHint: {
    position: "absolute",
    left: 22,
    bottom: 22,
    padding: "8px 10px",
    borderRadius: 12,
    background: "rgba(0,0,0,0.35)",
    border: "1px solid rgba(255,255,255,0.10)",
    color: "white",
    fontSize: 12,
    opacity: 0.85,
  } satisfies CSSProperties,

  // Panel
  panel: {
    width: 360,
    borderLeft: "1px solid rgba(255,255,255,0.10)",
    padding: 14,
    boxSizing: "border-box",
    color: "white",
    overflow: "auto",
  } satisfies CSSProperties,

  cardRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: 12,
    padding: "8px 10px",
    borderRadius: 12,
    background: "rgba(255,255,255,0.05)",
    border: "1px solid rgba(255,255,255,0.08)",
    marginBottom: 8,
  } satisfies CSSProperties,

  mapControls: {
    position: "absolute",
    right: 22,
    bottom: 22,
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 10px",
    borderRadius: 12,
    background: "rgba(0,0,0,0.35)",
    border: "1px solid rgba(255,255,255,0.10)",
    color: "white",
  } satisfies CSSProperties,

  mapBtn: {
    border: "1px solid rgba(255,255,255,0.14)",
    background: "rgba(255,255,255,0.06)",
    color: "white",
    borderRadius: 10,
    padding: "6px 10px",
    cursor: "pointer",
    fontWeight: 700,
    fontSize: 12,
  } satisfies CSSProperties,

  mapZoomReadout: {
    fontSize: 12,
    opacity: 0.9,
    fontWeight: 700,
  } satisfies CSSProperties,

  mapSvg: {
    width: "100%",
    height: "100%",
    borderRadius: 14,
    background: "rgba(255,255,255,0.03)",
    border: "1px solid rgba(255,255,255,0.08)",
    display: "block",
    cursor: "grab",
    touchAction: "none",
  } satisfies CSSProperties,

  mapZoomHint: {
    position: "absolute",
    left: 22,
    top: 22,
    padding: "8px 10px",
    borderRadius: 12,
    background: "rgba(0,0,0,0.35)",
    border: "1px solid rgba(255,255,255,0.10)",
    color: "white",
    fontSize: 12,
    opacity: 0.85,
    pointerEvents: "none",
  } satisfies CSSProperties,

  mapVizControls: {
    position: "absolute",
    right: 22,
    top: 22,
    display: "flex",
    gap: 8,
    padding: "6px 8px",
    borderRadius: 12,
    background: "rgba(0,0,0,0.35)",
    border: "1px solid rgba(255,255,255,0.10)",
  } satisfies CSSProperties,

  vizBtn: (active: boolean): CSSProperties => ({
    border: active ? "1px solid rgba(80,160,255,0.5)" : "1px solid rgba(255,255,255,0.14)",
    background: active ? "rgba(80,160,255,0.2)" : "rgba(255,255,255,0.06)",
    color: "white",
    borderRadius: 8,
    padding: "5px 10px",
    cursor: "pointer",
    fontWeight: active ? 700 : 600,
    fontSize: 11,
  }),

  // Tabs
  tabBar: {
    display: "flex",
    gap: 4,
    padding: "8px 12px 0",
    borderBottom: "1px solid rgba(255,255,255,0.10)",
    flexShrink: 0,
  } satisfies CSSProperties,

  tabBtn: (active: boolean): CSSProperties => ({
    border: active ? "1px solid rgba(80,160,255,0.4)" : "1px solid transparent",
    background: active ? "rgba(80,160,255,0.15)" : "transparent",
    color: active ? "white" : "rgba(255,255,255,0.55)",
    borderRadius: "8px 8px 0 0",
    padding: "6px 14px",
    cursor: "pointer",
    fontWeight: active ? 700 : 500,
    fontSize: 13,
  }),

  // Tab content area (below tab bar, fills remaining height)
  tabContent: {
    flex: 1,
    minHeight: 0,
    overflow: "hidden",
  } satisfies CSSProperties,

  // Games list
  gamesWrap: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    padding: 14,
    boxSizing: "border-box",
    gap: 10,
  } satisfies CSSProperties,

  gamesFilterRow: {
    display: "flex",
    gap: 8,
    alignItems: "center",
    flexShrink: 0,
  } satisfies CSSProperties,

  gamesFilterInput: {
    background: "rgba(255,255,255,0.07)",
    border: "1px solid rgba(255,255,255,0.14)",
    borderRadius: 8,
    color: "white",
    padding: "6px 10px",
    fontSize: 13,
    outline: "none",
    flex: 1,
    maxWidth: 260,
  } satisfies CSSProperties,

  gamesTable: {
    flex: 1,
    minHeight: 0,
    overflowY: "auto" as const,
    borderRadius: 10,
    border: "1px solid rgba(255,255,255,0.08)",
  } satisfies CSSProperties,

  gamesHeaderRow: {
    display: "grid",
    gridTemplateColumns: "140px 1fr 80px 100px 90px",
    padding: "8px 12px",
    borderBottom: "1px solid rgba(255,255,255,0.10)",
    background: "rgb(20, 20, 26)",
    position: "sticky" as const,
    top: 0,
    zIndex: 1,
  } satisfies CSSProperties,

  gamesHeaderCell: (active: boolean): CSSProperties => ({
    color: active ? "rgba(80,160,255,0.9)" : "rgba(255,255,255,0.55)",
    fontWeight: 700,
    fontSize: 12,
    cursor: "pointer",
    userSelect: "none",
  }),

  gamesRow: (hover: boolean): CSSProperties => ({
    display: "grid",
    gridTemplateColumns: "140px 1fr 80px 100px 90px",
    padding: "9px 12px",
    borderBottom: "1px solid rgba(255,255,255,0.06)",
    cursor: "pointer",
    background: hover ? "rgba(80,160,255,0.08)" : "transparent",
    transition: "background 0.1s",
  }),

  gamesCell: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  } satisfies CSSProperties,

  gamesPager: {
    display: "flex",
    gap: 8,
    alignItems: "center",
    justifyContent: "flex-end",
    flexShrink: 0,
    fontSize: 13,
    color: "rgba(255,255,255,0.6)",
  } satisfies CSSProperties,

  // Round list (game detail)
  roundItem: (selected: boolean): CSSProperties => ({
    borderRadius: 10,
    padding: "9px 11px",
    marginBottom: 6,
    cursor: "pointer",
    background: selected ? "rgba(80,160,255,0.14)" : "rgba(255,255,255,0.05)",
    border: selected ? "1px solid rgba(80,160,255,0.35)" : "1px solid rgba(255,255,255,0.07)",
  }),

  roundItemHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontWeight: 700,
    fontSize: 13,
    color: "white",
  } satisfies CSSProperties,

  roundItemMeta: {
    marginTop: 5,
    fontSize: 12,
    color: "rgba(255,255,255,0.65)",
    display: "flex",
    gap: 10,
  } satisfies CSSProperties,

  roundItemExpanded: {
    marginTop: 6,
    fontSize: 12,
    color: "rgba(255,255,255,0.7)",
    display: "flex",
    flexDirection: "column" as const,
    gap: 3,
  } satisfies CSSProperties,

  // Round trivia popup
  triviaPanel: (collapsed: boolean): CSSProperties => ({
    position: "fixed",
    right: 18,
    top: 96,
    zIndex: z,
    width: collapsed ? 260 : "min(360px, calc(100vw - 36px))",
    maxHeight: "min(460px, calc(100vh - 128px))",
    display: "flex",
    flexDirection: "column",
    borderRadius: 14,
    background: "rgba(18,18,22,0.96)",
    border: "1px solid rgba(255,255,255,0.14)",
    boxShadow: "0 18px 50px rgba(0,0,0,0.45)",
    color: "white",
    overflow: "hidden",
    boxSizing: "border-box",
  }),

  triviaHeader: {
    display: "flex",
    justifyContent: "space-between",
    gap: 10,
    flexShrink: 0,
    padding: "12px 12px 10px",
    borderBottom: "1px solid rgba(255,255,255,0.09)",
  } satisfies CSSProperties,

  triviaEyebrow: {
    color: "rgba(255,255,255,0.58)",
    fontSize: 11,
    fontWeight: 800,
    textTransform: "uppercase" as const,
    letterSpacing: 0,
  } satisfies CSSProperties,

  triviaTitle: {
    marginTop: 4,
    color: "white",
    fontSize: 16,
    fontWeight: 800,
    lineHeight: 1.2,
  } satisfies CSSProperties,

  triviaIconBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    border: "1px solid rgba(255,255,255,0.14)",
    background: "rgba(255,255,255,0.07)",
    color: "white",
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 800,
    lineHeight: 1,
  } satisfies CSSProperties,

  triviaBody: {
    padding: 12,
    flex: 1,
    minHeight: 0,
    overflowY: "auto" as const,
    overscrollBehavior: "contain" as const,
  } satisfies CSSProperties,

  triviaAnswer: {
    display: "inline-flex",
    maxWidth: "100%",
    padding: "5px 8px",
    borderRadius: 8,
    background: "rgba(80,160,255,0.14)",
    border: "1px solid rgba(80,160,255,0.28)",
    color: "rgba(222,238,255,0.98)",
    fontSize: 12,
    fontWeight: 800,
    boxSizing: "border-box",
  } satisfies CSSProperties,

  triviaBlurb: {
    margin: "10px 0 0",
    color: "rgba(255,255,255,0.84)",
    fontSize: 13,
    lineHeight: 1.45,
  } satisfies CSSProperties,

  triviaMetaRow: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: 6,
    marginTop: 12,
  } satisfies CSSProperties,

  triviaPill: {
    padding: "4px 7px",
    borderRadius: 999,
    background: "rgba(255,255,255,0.07)",
    border: "1px solid rgba(255,255,255,0.10)",
    color: "rgba(255,255,255,0.7)",
    fontSize: 11,
    fontWeight: 700,
  } satisfies CSSProperties,

  triviaSource: {
    display: "inline-flex",
    marginTop: 12,
    color: "rgba(130,190,255,0.95)",
    fontSize: 12,
    fontWeight: 800,
    textDecoration: "none",
  } satisfies CSSProperties,

  triviaClueList: {
    margin: "8px 0 0",
    padding: 0,
    listStyle: "none",
    display: "flex",
    flexDirection: "column" as const,
    gap: 8,
  } satisfies CSSProperties,

  triviaClueItem: {
    padding: "8px 10px",
    borderRadius: 10,
    background: "rgba(255,255,255,0.05)",
    border: "1px solid rgba(255,255,255,0.08)",
    color: "rgba(255,255,255,0.88)",
    fontSize: 12.5,
    lineHeight: 1.45,
  } satisfies CSSProperties,

  triviaClueIndex: {
    color: "rgba(130,190,255,0.9)",
    fontSize: 10.5,
    fontWeight: 800,
    textTransform: "uppercase" as const,
    marginBottom: 3,
  } satisfies CSSProperties,

  triviaActionBtn: {
    marginTop: 10,
    padding: "6px 10px",
    borderRadius: 8,
    border: "1px solid rgba(80,160,255,0.35)",
    background: "rgba(80,160,255,0.16)",
    color: "rgba(222,238,255,0.98)",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 800,
  } satisfies CSSProperties,

  triviaSecondaryBtn: {
    marginTop: 10,
    padding: "5px 9px",
    borderRadius: 8,
    border: "1px solid rgba(255,255,255,0.14)",
    background: "rgba(255,255,255,0.06)",
    color: "rgba(255,255,255,0.8)",
    cursor: "pointer",
    fontSize: 11.5,
    fontWeight: 700,
  } satisfies CSSProperties,
};
