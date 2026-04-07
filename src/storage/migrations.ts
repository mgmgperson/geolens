import { DATA_VERSION, type DbMeta } from "../core/schema";
import { applyRoundToCountryAgg, initCountryAgg } from "../core/analytics";
import type { CountryIndex } from "../country/countryIndex";
import { metaRepo, gameRepo, countryAggRepo, countryMetaRepo } from "./indexedDbRepos";
import { getDb } from "./db";
import { log } from "../core/logger";

export async function ensureDbInitialized(): Promise<void> {
    const now = Date.now();
    const meta = await metaRepo.getMeta();

    if (!meta) {
        const created: DbMeta = {
            id: "meta",
            dataVersion: DATA_VERSION,
            createdAtMs: now,
            updatedAtMs: now
        };
        await metaRepo.setMeta(created);
    }
}

async function reprocessAllGames(countryIndex: CountryIndex): Promise<number> {
    const games = await gameRepo.getAll();

    for (const game of games) {
        let changed = false;
        for (const round of game.rounds) {
            const newActual = countryIndex.countryOf(round.actual.lat, round.actual.lng);
            const newGuess = countryIndex.countryOf(round.guess.lat, round.guess.lng);
            if (newActual !== round.actualCountry || newGuess !== round.guessCountry) {
                round.actualCountry = newActual;
                round.guessCountry = newGuess;
                changed = true;
            }
        }
        if (changed) await gameRepo.saveGame(game);
    }

    const db = await getDb();
    await db.clear("countryAgg");

    const aggMap = new Map<string, ReturnType<typeof initCountryAgg>>();
    for (const game of games) {
        for (const round of game.rounds) {
            const country = round.actualCountry;
            if (!country) continue;
            const agg = aggMap.get(country) ?? initCountryAgg(country);
            aggMap.set(country, applyRoundToCountryAgg(agg, round));
        }
    }

    for (const agg of aggMap.values()) {
        await countryAggRepo.upsert(agg);
    }

    return games.length;
}

/**
 * Re-attributes all stored game rounds using the current CountryIndex and rebuilds countryAgg.
 * Can be called manually (e.g. via the UI refresh button) to update stats after a GeoJSON change.
 * Returns the number of games reprocessed.
 */
export async function recalcAllStats(countryIndex: CountryIndex): Promise<number> {
    log.info("recalcAllStats: starting");
    const count = await reprocessAllGames(countryIndex);
    log.info("recalcAllStats: done,", count, "games reprocessed");
    return count;
}

/**
 * Runs data migrations that require the CountryIndex to be initialized.
 * Always syncs countryMeta from the loaded GeoJSON.
 * Re-processes all stored game rounds when the data version is stale.
 */
export async function runPostIndexMigrations(countryIndex: CountryIndex): Promise<void> {
    await countryMetaRepo.upsertAll(countryIndex.getAllMetas());
    log.info("countryMeta synced");

    const meta = await metaRepo.getMeta();
    if (!meta || meta.dataVersion === DATA_VERSION) return;

    log.info("Running data migration:", meta.dataVersion, "→", DATA_VERSION);

    const count = await reprocessAllGames(countryIndex);
    log.info("Migration complete,", count, "games reprocessed");

    await metaRepo.setMeta({ ...meta, dataVersion: DATA_VERSION, updatedAtMs: Date.now() });
}
