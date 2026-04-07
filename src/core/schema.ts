export const DATA_VERSION = "0.2.0" as const;

export type CountryCode = string;

export interface LatLng {
    lat: number;
    lng: number;
}

export interface RoundEvent {
    gameToken: string;
    roundIndex: number;
    endedAtMs: number;

    actual: LatLng;
    guess: LatLng;

    actualCountry?: CountryCode | null;
    guessCountry?: CountryCode | null;

    // from API
    score?: number;         // roundScoreInPoints
    distanceMeters?: number;// distanceInMeters
    timeSeconds?: number;   // guess.time
}

export interface GameRecord {
    gameToken: string;
    importedAtMs: number;

    type?: string;
    mode?: string;
    state?: string;

    mapName?: string;
    roundCount?: number;

    raw?: unknown;

    rounds: RoundEvent[];
}

export interface CountryAgg {
    country: CountryCode;
    total: number;
    correct: number;
    avgScore: number;
    avgDistanceMeters: number;
    avgTimeSeconds: number;
}

export interface CountryMeta {
    code: string;
    name: string;
    ISO_A2: string | null;
    ISO_A2_EH: string | null;
    ISO_A3: string | null;
    ADM0_A3: string;
    SOVEREIGNT: string | null;
    SOV_A3: string | null;
    POSTAL: string | null;
}

export interface DbMeta {
    id: "meta";
    dataVersion: string;
    createdAtMs: number;
    updatedAtMs: number;
}