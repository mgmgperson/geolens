export const GEOLENS_NETWORK_SOURCE = "geolens-network";

export interface ClassicGameNetworkEvent {
  method: string;
  pathname: string;
  token: string | null;
  data: any;
}

/**
 * Listens for classic GeoGuessr API responses forwarded from the MAIN-world fetch hook.
 */
export function onClassicGamePayload(
  cb: (event: ClassicGameNetworkEvent) => void
): () => void {
  const handler = (event: MessageEvent) => {
    if (event.source !== window) return;
    const payload = event.data;
    if (
      !payload ||
      payload.source !== GEOLENS_NETWORK_SOURCE ||
      payload.type !== "classic-game-response" ||
      !payload.data
    ) {
      return;
    }

    cb({
      method: typeof payload.method === "string" ? payload.method : "GET",
      pathname: typeof payload.pathname === "string" ? payload.pathname : "",
      token: typeof payload.token === "string" ? payload.token : null,
      data: payload.data,
    });
  };

  window.addEventListener("message", handler);
  return () => window.removeEventListener("message", handler);
}
