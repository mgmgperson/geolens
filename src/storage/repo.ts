import type { CountryAgg, CountryMeta, GameRecord, CountryCode, DbMeta } from "../core/schema";

export interface MetaRepo {
    getMeta(): Promise<DbMeta | undefined>;
    setMeta(meta: DbMeta): Promise<void>;
}

export interface GameRepo {
    hasGame(token: string): Promise<boolean>;
    saveGame(game: GameRecord): Promise<void>;
    getGame(token: string): Promise<GameRecord | undefined>;
    getAll(): Promise<GameRecord[]>;
}

export interface CountryAggRepo {
    get(country: CountryCode): Promise<CountryAgg | undefined>;
    upsert(agg: CountryAgg): Promise<void>;
    getAll(): Promise<CountryAgg[]>;
}

export interface CountryMetaRepo {
    get(code: string): Promise<CountryMeta | undefined>;
    getAll(): Promise<CountryMeta[]>;
    upsertAll(metas: CountryMeta[]): Promise<void>;
}