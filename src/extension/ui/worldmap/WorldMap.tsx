import { useEffect, useMemo, useRef, useState } from "react";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomTransform } from "d3-zoom";
import type { CountryFeatureCollection } from "../../../types/geojson";
import type { CountryAgg } from "../../../core/schema";
import { ui } from "../styles";
import { featureToPath, getCountryCode, getCountryName } from "../mapUtils";
import { getCountryColor, type VisualizationMode } from "./choropleth";

export type { VisualizationMode };

export function WorldMap(props: {
  geojson: CountryFeatureCollection;
  selectedCode: string | null;
  onSelect: (country: { code: string; name: string }) => void;
  allStats: Map<string, CountryAgg>;
  vizMode: VisualizationMode;
  onVizModeChange: (mode: VisualizationMode) => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gRef = useRef<SVGGElement | null>(null);
  const [transform, setTransform] = useState<ZoomTransform>(() => zoomIdentity);

  const width = 1000;
  const height = 520;

  const paths = useMemo(() => {
    return props.geojson.features
      .map((f, idx) => {
        const code = getCountryCode(f.properties);
        if (!code) return null;
        const name = getCountryName(f.properties);
        const d = featureToPath(f, width, height);
        if (!d) return null;
        return { idx, code: String(code), name, d };
      })
      .filter(Boolean) as Array<{ idx: number; code: string; name: string; d: string }>;
  }, [props.geojson]);

  useEffect(() => {
    if (!svgRef.current || !gRef.current) return;

    const svg = select(svgRef.current);
    const g = select(gRef.current);

    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.8, 60])
      .on("zoom", (event) => {
        const t = event.transform as ZoomTransform;
        g.attr("transform", t.toString());
        setTransform(t);
      });

    svg.call(z as any);
    svg.call(z.transform as any, zoomIdentity);

    return () => { svg.on(".zoom", null); };
  }, []);

  const selectedLower = props.selectedCode?.toLowerCase() ?? null;

  return (
    <div style={ui.mapWrap}>
      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} style={ui.mapSvg}>
        <g ref={gRef}>
          {paths.map((p) => {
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
        </g>
      </svg>

      <div style={ui.mapZoomHint}>Zoom: {transform.k.toFixed(2)}x</div>

      <div style={ui.mapVizControls}>
        <button style={ui.vizBtn(props.vizMode === "accuracy")} onClick={() => props.onVizModeChange("accuracy")}>
          Accuracy
        </button>
        <button style={ui.vizBtn(props.vizMode === "score")} onClick={() => props.onVizModeChange("score")}>
          Avg Score
        </button>
      </div>
    </div>
  );
}
