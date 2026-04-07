import { CountryIndex } from "../country/countryIndex";
import { getClassicGameTokenFromUrl, onGameTokenChange } from "../capture/tokenDetector";
import { onRoundOrGameResultsShown } from "../capture/finishDetector";
import { ensureDbInitialized, runPostIndexMigrations, recalcAllStats } from "../storage/migrations";
import { importFinishedClassicGame } from "../capture/importFinishedGame";
import { log, setLogLevel } from "../core/logger";
import { mountGeoLensUI } from "./mountUi";
import { onGameStartedUIShown, onPlayAgainButtonDisappeared } from "../capture/startDetector";

(async function main() {
    // "debug" | "info" | "warn" | "error" | "silent"
    setLogLevel("debug");

    log.info("Content script boot");

    let currentToken: string | null = getClassicGameTokenFromUrl();
    log.debug("Initial token:", currentToken);

    onGameTokenChange((t) => {
        currentToken = t;
        log.debug("Token changed:", currentToken);
    });

    await ensureDbInitialized();
    log.info("DB initialized");

    const url = chrome.runtime.getURL("build/assets/admin0_countries_simplified.geojson");
    const countryIndex = new CountryIndex(url);
    await countryIndex.init();
    log.info("CountryIndex loaded");

    await runPostIndexMigrations(countryIndex);
    log.info("Migrations complete");

    mountGeoLensUI(async () => { await recalcAllStats(countryIndex); });
    log.info("UI mounted");

    onGameStartedUIShown(() => {
        const t = getClassicGameTokenFromUrl();
        if (t && t !== currentToken) {
            currentToken = t;
            log.debug("Token changed (via game UI):", currentToken);
        }
    });

    onPlayAgainButtonDisappeared(() => {
        const t = getClassicGameTokenFromUrl();
        log.debug("Play again disappeared; re-check token:", t);
        currentToken = t;
    });

    onRoundOrGameResultsShown(async () => {
        const token = currentToken;
        if (!token) return;

        log.debug("Results overlay detected; attempting import:", token);

        const res = await importFinishedClassicGame(token, countryIndex);

        // importFinishedClassicGame already logs, but this is handy for quick confirmation
        if (res.imported) {
            log.info("Import success:", token);
        } else {
            log.debug("Import skipped:", res.reason, token);
        }
    });
})();
