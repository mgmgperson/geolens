import { useEffect, useState } from "react";
import type { CountryFeatureCollection } from "../../types/geojson";
import { GeoLensButton } from "./GeoLensButton";
import { GeoLensModal } from "./GeoLensModal";
import { GamesTab } from "./games/GamesTab";
import { Tabs } from "./tabs/Tabs";
import { WorldMapTab, type WorldMapRecalcControls } from "./worldmap/WorldMapTab";
import { RoundTriviaPanel } from "./trivia/RoundTriviaPanel";
import { TossupBankTab } from "./trivia/TossupBankTab";
import { log } from "../../core/logger";
import { ui } from "./styles";

export function GeoLensOverlay() {
  const [open, setOpen] = useState(false);
  const [geojson, setGeojson] = useState<CountryFeatureCollection | null>(null);
  const [worldMapRecalcControls, setWorldMapRecalcControls] = useState<WorldMapRecalcControls | null>(null);
  const loadingContent = <div style={{ padding: 16, color: "white", opacity: 0.8 }}>Loading map…</div>;

  useEffect(() => {
    (async () => {
      try {
        const url = chrome.runtime.getURL("build/assets/admin0_countries_simplified.geojson");
        const res = await fetch(url);
        const json = await res.json();
        setGeojson(json);
        log.info("GeoLens geojson loaded");
      } catch (e) {
        log.error("Failed to load GeoLens geojson:", e);
      }
    })();
  }, []);

  return (
    <>
      <GeoLensButton onClick={() => setOpen(true)} />
      <RoundTriviaPanel />

      <Tabs defaultValue="worldmap">
        <GeoLensModal
          open={open}
          onClose={() => setOpen(false)}
          title="GeoLens"
          headerAction={<Tabs.HeaderAction />}
        >
          <Tabs.List>
            <Tabs.Trigger value="worldmap">World Map</Tabs.Trigger>
            <Tabs.Trigger value="games">Games</Tabs.Trigger>
            <Tabs.Trigger value="quizbowl">Quizbowl</Tabs.Trigger>
          </Tabs.List>

          <Tabs.Content>
            <Tabs.Page
              value="worldmap"
              headerAction={
                worldMapRecalcControls ? (
                  <button
                    onClick={worldMapRecalcControls.handleRecalc}
                    disabled={worldMapRecalcControls.recalcState === "running"}
                    style={ui.modalCloseBtn}
                    title="Recalculate country stats from stored games"
                    type="button"
                  >
                    {worldMapRecalcControls.recalcState === "running"
                      ? "Recalculating…"
                      : worldMapRecalcControls.recalcState === "done"
                        ? "Done ✓"
                        : "↻ Recalc"}
                  </button>
                ) : undefined
              }
            >
              {!geojson ? (
                loadingContent
              ) : (
                <WorldMapTab geojson={geojson} onRecalcControlsChange={setWorldMapRecalcControls} />
              )}
            </Tabs.Page>

            <Tabs.Page value="games">
              {!geojson ? (
                loadingContent
              ) : (
                <GamesTab geojson={geojson} />
              )}
            </Tabs.Page>

            <Tabs.Page value="quizbowl">
              <TossupBankTab />
            </Tabs.Page>
          </Tabs.Content>
        </GeoLensModal>
      </Tabs>
    </>
  );
}
