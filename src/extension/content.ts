import { getClassicGameTokenFromUrl, onGameTokenChange } from "../capture/tokenDetector";
import { onClassicGamePayload, type ClassicGameNetworkEvent } from "../capture/gameNetworkDetector";
import { ensureDbInitialized, runPostIndexMigrations, recalcAllStats } from "../storage/migrations";
import { importFinishedClassicGame } from "../capture/importFinishedGame";
import { fetchClassicGame } from "../capture/fetchGame";
import { getActiveRoundLocation, getCurrentRoundResult, isRoundResultState } from "../capture/currentRoundResult";
import { log, setLogLevel } from "../core/logger";
import { mountGeoLensUI } from "./mountUi";
import { countryIndex } from "../country/countryIndexInstance";
import { matchTriviaForRound } from "../academic/triviaMatcher";
import type { TriviaMatch } from "../academic/triviaTypes";
import { emitRoundTrivia } from "./trivia/triviaBus";
import { loadTriviaIndex } from "./trivia/triviaIndexLoader";
import {
  fetchTossupCluesById,
  getSavedDifficultyTier,
  getSeenQbIds,
  markQbIdSeen,
} from "./trivia/qbTossupClient";

(async function main() {
    // "debug" | "info" | "warn" | "error" | "silent"
    setLogLevel("debug");

    log.info("Content script boot");

    let currentToken: string | null = getClassicGameTokenFromUrl();
    let lastNetworkToken: string | null = null;
    // Keep chosen tossup stable between active round and post-guess reveal for a given (token, roundIndex)
    const roundMatchCache = new Map<string, TriviaMatch>();
    log.debug("Initial token:", currentToken);

    async function resolveRoundTrivia(
        token: string,
        roundIndex: number,
        location: { lat: number; lng: number; panoId?: string | null },
        markSeen: boolean
    ): Promise<TriviaMatch | null> {
        const cacheKey = `${token}:${roundIndex}`;
        let match = roundMatchCache.get(cacheKey) ?? null;

        if (!match) {
            const triviaIndex = await loadTriviaIndex();
            match = matchTriviaForRound(triviaIndex, location, {
                difficultyTier: getSavedDifficultyTier(),
                seenQbIds: getSeenQbIds(),
            });
            if (match) {
                roundMatchCache.set(cacheKey, match);
            }
        }

        if (!match) return null;

        if (match.item.qbId && (!match.item.clues || match.item.clues.length === 0)) {
            const clues = await fetchTossupCluesById(match.item.qbId);
            if (clues.length > 0) {
                match = { ...match, item: { ...match.item, clues } };
                roundMatchCache.set(cacheKey, match);
            }
        }

        if (markSeen && match.item.qbId) {
            markQbIdSeen(match.item.qbId);
        }

        return match;
    }

    const readyPromise = (async () => {
        await ensureDbInitialized();
        log.info("DB initialized");

        await countryIndex.init();
        log.info("CountryIndex loaded");

        await runPostIndexMigrations();
        log.info("Migrations complete");

        await recalcAllStats();
        log.info("Initial stats recalc complete");
    })();

    async function handleClassicGameEvent(event: ClassicGameNetworkEvent) {
        const raw = event.data;
        const token = event.token ?? currentToken ?? getClassicGameTokenFromUrl();
        if (!token) return;

        currentToken = token;
        lastNetworkToken = token;

        if (!isRoundResultState(raw)) {
            try {
                const activeRound = getActiveRoundLocation(token, raw);
                const triviaMatch = activeRound
                    ? await resolveRoundTrivia(
                        token,
                        activeRound.roundIndex,
                        {
                            lat: activeRound.actual.lat,
                            lng: activeRound.actual.lng,
                            panoId: activeRound.panoId,
                        },
                        false
                    )
                    : null;

                if (triviaMatch && activeRound && triviaMatch.item.clues?.length) {
                    emitRoundTrivia({
                        item: triviaMatch.item,
                        roundIndex: activeRound.roundIndex,
                        phase: "active",
                        method: triviaMatch.method,
                        distanceMeters: triviaMatch.distanceMeters,
                    });
                    log.debug("Active round clues ready:", triviaMatch.item.id, "clues:", triviaMatch.item.clues.length);
                } else {
                    emitRoundTrivia(null);
                    log.debug("Active round payload (no match/clues):", event.method, token, activeRound?.panoId, activeRound?.actual);
                }
            } catch (e) {
                log.warn("Active round clue lookup failed:", e);
                emitRoundTrivia(null);
            }
            return;
        }

        log.debug("Round/game result payload detected:", event.method, token, "state:", raw?.state);

        try {
            const round = getCurrentRoundResult(token, raw);
            const triviaMatch = round
                ? await resolveRoundTrivia(
                    token,
                    round.roundIndex,
                    {
                        lat: round.actual.lat,
                        lng: round.actual.lng,
                        panoId: round.panoId,
                    },
                    true
                )
                : null;

            if (triviaMatch && round) {
                emitRoundTrivia({
                    item: triviaMatch.item,
                    roundIndex: round.roundIndex,
                    phase: "result",
                    method: triviaMatch.method,
                    distanceMeters: triviaMatch.distanceMeters,
                });
            } else {
                emitRoundTrivia(null);
                log.debug("No trivia match for round result:", round?.roundIndex, round?.panoId, round?.actual);
            }
        } catch (e) {
            log.warn("Trivia lookup failed:", e);
            emitRoundTrivia(null);
        }

        if (raw?.state === "finished") {
            await readyPromise;
            const res = await importFinishedClassicGame(token, countryIndex, raw);
            if (res.imported) {
                log.info("Import success:", token);
            } else {
                log.debug("Import skipped:", res.reason, token);
            }
        }
    }

    async function syncInitialGameState(token: string) {
        try {
            const raw = await fetchClassicGame(token);
            if (currentToken !== token) return;
            await handleClassicGameEvent({
                method: "GET",
                pathname: `/api/v3/games/${token}`,
                token,
                data: raw,
            });
        } catch (e) {
            log.debug("Initial game state sync skipped:", e);
        }
    }

    // Register network listener immediately so early page-load API responses are never missed
    onClassicGamePayload((event) => {
        void handleClassicGameEvent(event);
    });

    onGameTokenChange((t) => {
        currentToken = t;
        emitRoundTrivia(null);
        log.debug("Token changed:", currentToken);
        if (t && t !== lastNetworkToken) {
            void syncInitialGameState(t);
        }
    });

    await readyPromise;

    mountGeoLensUI();
    log.info("UI mounted");

    if (currentToken && currentToken !== lastNetworkToken) {
        void syncInitialGameState(currentToken);
    }
})();
