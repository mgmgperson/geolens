import { getClassicGameTokenFromUrl, onGameTokenChange } from "../capture/tokenDetector";
import { onClassicGamePayload, type ClassicGameNetworkEvent } from "../capture/gameNetworkDetector";
import { ensureDbInitialized, runPostIndexMigrations, recalcAllStats } from "../storage/migrations";
import { importFinishedClassicGame } from "../capture/importFinishedGame";
import { getCurrentRoundResult, isRoundResultState } from "../capture/currentRoundResult";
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

        if (!isRoundResultState(raw)) {
            emitRoundTrivia(null);
            log.debug("Active round payload; cleared trivia:", event.method, token);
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

            emitRoundTrivia(triviaMatch && round ? {
                item: triviaMatch.item,
                roundIndex: round.roundIndex,
                method: triviaMatch.method,
                distanceMeters: triviaMatch.distanceMeters,
            } : null);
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

    // Register network listener immediately so early page-load API responses are never missed
    onClassicGamePayload((event) => {
        void handleClassicGameEvent(event);
    });

    onGameTokenChange((t) => {
        currentToken = t;
        emitRoundTrivia(null);
        log.debug("Token changed:", currentToken);
    });

    await readyPromise;

    mountGeoLensUI();
    log.info("UI mounted");
})();
