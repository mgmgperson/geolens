const QBREADER_TOSSUP_API = "https://www.qbreader.org/api/tossup";

interface FetchQbTossupMessage {
  type: "geolens:fetch-qb-tossup";
  qbId: string;
}

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  const msg = message as Partial<FetchQbTossupMessage> | null;
  if (msg?.type !== "geolens:fetch-qb-tossup" || typeof msg.qbId !== "string" || !msg.qbId.trim()) {
    return false;
  }

  const url = `${QBREADER_TOSSUP_API}?_id=${encodeURIComponent(msg.qbId.trim())}`;
  fetch(url, { headers: { Accept: "application/json" } })
    .then(async (res) => {
      if (!res.ok) {
        sendResponse({ ok: false, status: res.status });
        return;
      }
      const data = await res.json();
      sendResponse({ ok: true, tossup: data?.tossup ?? data });
    })
    .catch((err) => {
      sendResponse({ ok: false, error: String(err) });
    });

  return true;
});
