import type { LatLng } from "../core/schema";

export interface CurrentRoundResult {
  token: string;
  roundIndex: number;
  actual: LatLng;
  panoId?: string | null;
}

function num(x: unknown): number | undefined {
  const n = typeof x === "number" ? x : typeof x === "string" ? Number(x) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

function hasGuessCoordinates(guess: any): boolean {
  return num(guess?.lat) != null && num(guess?.lng) != null;
}

/**
 * GeoGuessr's v3 games API often returns Street View panoIds hex-encoded as ASCII
 * (e.g. 44 hex chars for a 22-char Street View panoId). Decode when it looks like
 * an even-length hex string (>= 32 chars) whose decoded bytes are printable ASCII.
 */
export function decodePanoId(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 32 && trimmed.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(trimmed)) {
    let decoded = "";
    for (let i = 0; i < trimmed.length; i += 2) {
      const code = parseInt(trimmed.slice(i, i + 2), 16);
      if (code < 0x20 || code > 0x7e) return trimmed;
      decoded += String.fromCharCode(code);
    }
    return decoded;
  }
  return trimmed;
}

function getRoundPanoId(round: any): string | null {
  const candidates = [
    round?.panoId,
    round?.pano_id,
    round?.panoramaId,
    round?.panorama?.id,
    round?.streetView?.panoId,
    round?.streetView?.pano_id,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return decodePanoId(candidate);
    }
  }

  return null;
}

/**
 * Returns true when a classic v3 game payload represents a post-guess state
 * (either the game is finished or the player has submitted a guess for the latest round).
 */
export function isRoundResultState(raw: any): boolean {
  if (raw?.state === "finished") return true;
  const rounds = Array.isArray(raw?.rounds) ? raw.rounds : [];
  const guesses = Array.isArray(raw?.player?.guesses) ? raw.player.guesses : [];
  if (rounds.length === 0) return false;
  const completedGuesses = guesses.filter(hasGuessCoordinates).length;
  return completedGuesses >= rounds.length;
}

export function getCurrentRoundResult(token: string, raw: any): CurrentRoundResult | null {
  const rounds = Array.isArray(raw?.rounds) ? raw.rounds : [];
  const guesses = Array.isArray(raw?.player?.guesses) ? raw.player.guesses : [];

  let roundIndex = -1;
  for (let i = guesses.length - 1; i >= 0; i--) {
    if (hasGuessCoordinates(guesses[i])) {
      roundIndex = i;
      break;
    }
  }

  if (roundIndex < 0) return null;
  const round = rounds[roundIndex];
  const lat = num(round?.lat);
  const lng = num(round?.lng);
  if (lat == null || lng == null) return null;

  return {
    token,
    roundIndex,
    actual: { lat, lng },
    panoId: getRoundPanoId(round),
  };
}

/**
 * Returns the currently active (unguessed) round location for an in-progress classic game,
 * used to power spoiler-free in-round quizbowl clues.
 */
export function getActiveRoundLocation(token: string, raw: any): CurrentRoundResult | null {
  if (isRoundResultState(raw)) return null;
  const rounds = Array.isArray(raw?.rounds) ? raw.rounds : [];
  if (rounds.length === 0) return null;

  const roundIndex = rounds.length - 1;
  const round = rounds[roundIndex];
  const lat = num(round?.lat);
  const lng = num(round?.lng);
  if (lat == null || lng == null) return null;

  return {
    token,
    roundIndex,
    actual: { lat, lng },
    panoId: getRoundPanoId(round),
  };
}
