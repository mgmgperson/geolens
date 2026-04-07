import type { MetaRepo, GameRepo, CountryAggRepo, CountryMetaRepo } from "./repo";
import { getDb } from "./db";
import type { CountryAgg, CountryMeta, DbMeta, GameRecord, CountryCode } from "../core/schema";

export const metaRepo: MetaRepo = {
    async getMeta() {
        const db = await getDb();
        return db.get("meta", "meta");
    },
    async setMeta(meta: DbMeta) {
        const db = await getDb();
        await db.put("meta", meta);
    }
};

export const gameRepo: GameRepo = {
    async hasGame(token: string) {
        const db = await getDb();
        const v = await db.getKey("games", token);
        return v !== undefined;
    },
    async saveGame(game: GameRecord) {
        const db = await getDb();
        await db.put("games", game);
    },
    async getGame(token: string) {
        const db = await getDb();
        return db.get("games", token);
    },
    async getAll() {
        const db = await getDb();
        return db.getAll("games");
    }
};

export const countryAggRepo: CountryAggRepo = {
    async get(country: CountryCode) {
        const db = await getDb();
        return db.get("countryAgg", country);
    },
    async upsert(agg: CountryAgg) {
        const db = await getDb();
        await db.put("countryAgg", agg);
    },
    async getAll() {
        const db = await getDb();
        return db.getAll("countryAgg");
    }
};

export const countryMetaRepo: CountryMetaRepo = {
    async get(code: string) {
        const db = await getDb();
        return db.get("countryMeta", code);
    },
    async getAll() {
        const db = await getDb();
        return db.getAll("countryMeta");
    },
    async upsertAll(metas: CountryMeta[]) {
        const db = await getDb();
        const tx = db.transaction("countryMeta", "readwrite");
        await Promise.all([
            ...metas.map(m => tx.store.put(m)),
            tx.done,
        ]);
    }
};
