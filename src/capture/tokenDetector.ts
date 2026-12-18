import { log } from "../core/logger";

/**
 * Extracts the game token from a classic Geoguessr game URL.
 * @param url The URL to extract the token from. Defaults to the current page URL.
 * @returns The game token if found, or null if the URL does not match the expected pattern.
 */
export function getClassicGameTokenFromUrl(url: string = location.href): string | null {
    try {
        const u = new URL(url);
        // Classic games: /game/<token>
        const m = u.pathname.match(/^\/game\/([A-Za-z0-9_-]+)$/);
        log.debug("Extracted token from URL:", m?.[1] ?? null, "URL:", url);
        return m?.[1] ?? null;
    } catch (e) {
        log.debug("Failed to extract token from URL:", e, "URL:", url);
        return null;
    }
}

/**
 * Listens for changes to the game token in the URL and calls the provided callback with the new token whenever it changes.
 * @param cb A callback function that will be called with the new game token whenever it changes. The token will be null if the URL does not contain a valid game token.
 * @returns A function that can be called to stop listening for changes to the game token.
 */
export function onGameTokenChange(cb: (token: string | null) => void): () => void {
    let last = getClassicGameTokenFromUrl();

    const emitIfChanged = (href?: string) => {
        const cur = getClassicGameTokenFromUrl(href ?? location.href);
        if (cur !== last) {
            last = cur;
            cb(cur);
        }
    };

    const onMessage = (event: MessageEvent) => {
        if (event.source !== window) return;
        const payload = event.data;
        if (payload?.source === "geolens-network" && payload?.type === "url-change") {
            emitIfChanged(typeof payload.href === "string" ? payload.href : undefined);
        }
    };

    const onPopState = () => emitIfChanged();

    window.addEventListener("message", onMessage);
    window.addEventListener("popstate", onPopState);

    cb(last);

    return () => {
        window.removeEventListener("message", onMessage);
        window.removeEventListener("popstate", onPopState);
    };
}
