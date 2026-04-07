import { useCallback, useEffect, useState } from "react";
import type { CountryFeatureCollection } from "../../types/geojson";
import type { CountryAgg } from "../../core/schema";
import { GeoLensButton } from "./GeoLensButton";
import { GeoLensModal } from "./GeoLensModal";
import { WorldMap } from "./WorldMap";
import { CountryPanel } from "./CountryPanel";
import { countryAggRepo } from "../../storage/indexedDbRepos";
import { log } from "../../core/logger";
import { ui } from "./styles";

export type VisualizationMode = "accuracy" | "score";

export function GeoLensOverlay({ onRecalc }: { onRecalc: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [geojson, setGeojson] = useState<CountryFeatureCollection | null>(null);
  const [allStats, setAllStats] = useState<Map<string, CountryAgg>>(new Map());
  const [vizMode, setVizMode] = useState<VisualizationMode>("accuracy");
  const [recalcState, setRecalcState] = useState<"idle" | "running" | "done">("idle");

  const [selected, setSelected] = useState<{ code: string; name: string } | null>(null);
  const [stats, setStats] = useState<any | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  const loadAllStats = useCallback(async () => {
    try {
      const allAggs = await countryAggRepo.getAll();
      const statsMap = new Map<string, CountryAgg>();
      for (const agg of allAggs) {
        statsMap.set(agg.country.toLowerCase(), agg);
      }
      setAllStats(statsMap);
      log.info(`GeoLens loaded stats for ${allAggs.length} countries`);
    } catch (e) {
      log.error("Failed to load GeoLens stats:", e);
    }
  }, []);

  const handleRecalc = useCallback(async () => {
    if (recalcState === "running") return;
    setRecalcState("running");
    try {
      await onRecalc();
      await loadAllStats();
      setRecalcState("done");
      setTimeout(() => setRecalcState("idle"), 2000);
    } catch (e) {
      log.error("Recalc failed:", e);
      setRecalcState("idle");
    }
  }, [recalcState, onRecalc, loadAllStats]);

  useEffect(() => {
    // load geojson once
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

  useEffect(() => {
    if (!open) return;
    loadAllStats();
  }, [open, loadAllStats]);

  useEffect(() => {
    if (!selected) {
      setStats(null);
      return;
    }

    (async () => {
      setLoadingStats(true);
      try {
        const agg = await countryAggRepo.get(selected.code.toLowerCase());
        setStats(agg ?? null);
      } catch (e) {
        log.error("Failed to load country stats:", e);
        setStats(null);
      } finally {
        setLoadingStats(false);
      }
    })();
  }, [selected]);

  return (
    <>
      <GeoLensButton onClick={() => setOpen(true)} />

      <GeoLensModal
        open={open}
        onClose={() => setOpen(false)}
        title="GeoLens"
        headerAction={
          <button
            onClick={handleRecalc}
            disabled={recalcState === "running"}
            style={ui.modalCloseBtn}
            title="Recalculate country stats from stored games"
          >
            {recalcState === "running" ? "Recalculating…" : recalcState === "done" ? "Done ✓" : "↻ Recalc"}
          </button>
        }
      >
        <div style={ui.overlayBody}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {!geojson ? (
              <div style={{ padding: 16, color: "white", opacity: 0.8 }}>Loading map…</div>
            ) : (
              <WorldMap
                geojson={geojson}
                selectedCode={selected?.code ?? null}
                onSelect={(c) => setSelected(c)}
                allStats={allStats}
                vizMode={vizMode}
                onVizModeChange={setVizMode}
              />
            )}
          </div>

          <CountryPanel selected={selected} loading={loadingStats} stats={stats} />
        </div>
      </GeoLensModal>
    </>
  );
}
