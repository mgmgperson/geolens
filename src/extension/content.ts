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
import { emitRoundTrivia } from "./trivia/triviaBus";
import { loadTriviaIndex } from "./trivia/triviaIndexLoader";

(async function main() {
    // "debug" | "info" | "warn" | "error" | "silent"
    setLogLevel("debug");

    log.info("Content script boot");

    let currentToken: string | null = getClassicGameTokenFromUrl();
    let lastNetworkToken: string | null = null;
    log.debug("Initial token:", currentToken);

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
                const triviaIndex = await loadTriviaIndex();
                const activeRound = getActiveRoundLocation(token, raw);
                const triviaMatch = activeRound
                    ? matchTriviaForRound(triviaIndex, {
                        lat: activeRound.actual.lat,
                        lng: activeRound.actual.lng,
                        panoId: activeRound.panoId,
                    })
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
            const triviaIndex = await loadTriviaIndex();
            const round = getCurrentRoundResult(token, raw);
            const triviaMatch = round
                ? matchTriviaForRound(triviaIndex, {
                    lat: round.actual.lat,
                    lng: round.actual.lng,
                    panoId: round.panoId,
                })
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
