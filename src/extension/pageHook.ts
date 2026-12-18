/**
 * Runs in the page's MAIN world at document_start.
 * Intercepts GeoGuessr classic game API responses (/api/v3/games and /api/v3/games/<token>)
 * and forwards cloned JSON payloads to the isolated content script via window.postMessage.
 * Must stay self-contained (zero imports) so Rollup emits a standalone classic script.
 */
(() => {
  const FLAG = "__geolensFetchHooked";
  if ((window as unknown as Record<string, unknown>)[FLAG]) return;
  (window as unknown as Record<string, unknown>)[FLAG] = true;

  const MESSAGE_SOURCE = "geolens-network";
  const CLASSIC_GAME_PATH_RE = /^\/api\/v3\/games(?:\/([A-Za-z0-9_-]+))?$/;
  const origFetch = window.fetch;

  let lastHref = window.location.href;
  function notifyUrlChange() {
    const href = window.location.href;
    if (href === lastHref) return;
    lastHref = href;
    window.postMessage(
      { source: MESSAGE_SOURCE, type: "url-change", href },
      window.location.origin
    );
  }

  const origPushState = history.pushState;
  const origReplaceState = history.replaceState;
  history.pushState = function (...args: Parameters<History["pushState"]>) {
    const res = origPushState.apply(this, args);
    notifyUrlChange();
    return res;
  };
  history.replaceState = function (...args: Parameters<History["replaceState"]>) {
    const res = origReplaceState.apply(this, args);
    notifyUrlChange();
    return res;
  };
  window.addEventListener("popstate", notifyUrlChange);

  function parseRequestInfo(input: RequestInfo | URL, init?: RequestInit): { url: URL; method: string } | null {
    try {
      const rawUrl =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      const url = new URL(rawUrl, window.location.origin);
      const method = (
        init?.method ||
        (typeof Request !== "undefined" && input instanceof Request ? input.method : "GET")
      ).toUpperCase();
      return { url, method };
    } catch {
      return null;
    }
  }

  window.fetch = async function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const response = await origFetch.apply(this, [input, init]);

    try {
      const info = parseRequestInfo(input, init);
      if (!info || info.url.origin !== window.location.origin) return response;

      const match = info.url.pathname.match(CLASSIC_GAME_PATH_RE);
      if (!match || !response.ok) return response;

      const urlToken = match[1] ?? null;
      const clone = response.clone();
      clone
        .json()
        .then((data) => {
          if (!data || typeof data !== "object") return;
          const token = urlToken || (typeof data.token === "string" ? data.token : null);
          window.postMessage(
            {
              source: MESSAGE_SOURCE,
              type: "classic-game-response",
              method: info.method,
              pathname: info.url.pathname,
              token,
              data,
            },
            window.location.origin
          );
        })
        .catch(() => {
          // Ignore non-JSON or aborted responses
        });
    } catch {
      // Never interfere with GeoGuessr's own fetch calls
    }

    return response;
  };
})();
