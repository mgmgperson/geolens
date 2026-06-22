import { useCallback, useEffect, useState } from "react";
import type { CountryAgg } from "../../../core/schema";
import { log } from "../../../core/logger";
import { countryAggRepo } from "../../../storage/indexedDbRepos";
import type { CountryFeatureCollection } from "../../../types/geojson";
import { CountryPanel } from "../CountryPanel";
import { ui } from "../styles";
import { useRecalc, type RecalcState } from "../hooks/useRecalc";
import { WorldMap } from "./WorldMap";
import type { VisualizationMode } from "./choropleth";

export interface WorldMapRecalcControls {
  recalcState: RecalcState;
  handleRecalc: () => Promise<void>;
}

export function WorldMapTab(props: {
  geojson: CountryFeatureCollection;
  onRecalcControlsChange?: (controls: WorldMapRecalcControls | null) => void;
}) {
  const [selected, setSelected] = useState<{ code: string; name: string } | null>(null);
  const [stats, setStats] = useState<CountryAgg | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [vizMode, setVizMode] = useState<VisualizationMode>("accuracy");
  const [allStats, setAllStats] = useState<Map<string, CountryAgg>>(new Map());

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

  const { recalcState, handleRecalc } = useRecalc(loadAllStats);

  useEffect(() => {
    props.onRecalcControlsChange?.({ recalcState, handleRecalc });
    return () => props.onRecalcControlsChange?.(null);
  }, [props.onRecalcControlsChange, recalcState, handleRecalc]);

  useEffect(() => {
    loadAllStats();
  }, [loadAllStats]);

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
    <div style={{ ...ui.overlayBody, height: "100%" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <WorldMap
          geojson={props.geojson}
          selectedCode={selected?.code ?? null}
          onSelect={(c) => setSelected(c)}
          allStats={allStats}
          vizMode={vizMode}
          onVizModeChange={setVizMode}
        />
      </div>
      <CountryPanel selected={selected} loading={loadingStats} stats={stats} />
    </div>
  );
}
