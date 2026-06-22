import type { CountryFeatureCollection } from "../../../types/geojson";
import type { CountryAgg } from "../../../core/schema";
import { ui } from "../styles";
import { getCountryColor, type VisualizationMode } from "./choropleth";
import { BaseMap } from "../map/BaseMap";
import { useD3Zoom } from "../map/hooks/useD3Zoom";
import { useMapPaths } from "../map/hooks/useMapPaths";

export type { VisualizationMode };

export function WorldMap(props: {
  geojson: CountryFeatureCollection;
  selectedCode: string | null;
  onSelect: (country: { code: string; name: string }) => void;
  allStats: Map<string, CountryAgg>;
  vizMode: VisualizationMode;
  onVizModeChange: (mode: VisualizationMode) => void;
}) {
  const width = 1000;
  const height = 520;
  const paths = useMapPaths(props.geojson, width, height);
  const { svgRef, gRef, transform } = useD3Zoom([0.8, 60]);

  const selectedLower = props.selectedCode?.toLowerCase() ?? null;

  return (
    <BaseMap
      svgRef={svgRef}
      gRef={gRef}
      width={width}
      height={height}
      paths={paths}
      renderContent={(mapPaths) => (
        <>
          {mapPaths.map((p) => {
            const isSelected = selectedLower === p.code.toLowerCase();
            const choroplethColor = getCountryColor(p.code, props.allStats, props.vizMode);
            return (
              <path
                key={p.idx}
                d={p.d}
                onClick={() => props.onSelect({ code: p.code, name: p.name })}
                style={ui.countryPath(isSelected, choroplethColor)}
              >
                <title>{p.name} ({p.code})</title>
              </path>
            );
          })}
        </>
      )}
      renderOverlay={() => (
        <>
          <div style={ui.mapZoomHint}>Zoom: {transform.k.toFixed(2)}x</div>

          <div style={ui.mapVizControls}>
            <button style={ui.vizBtn(props.vizMode === "accuracy")} onClick={() => props.onVizModeChange("accuracy")}>
              Accuracy
            </button>
            <button style={ui.vizBtn(props.vizMode === "score")} onClick={() => props.onVizModeChange("score")}>
              Avg Score
            </button>
          </div>
        </>
      )}
      style={ui.mapWrap}
      svgStyle={ui.mapSvg}
    />
  );
}
