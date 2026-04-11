import React, { useEffect, useMemo, useRef } from "react";
import { select } from "d3-selection";
import { zoom, zoomIdentity } from "d3-zoom";
import type { CountryFeatureCollection } from "../../../types/geojson";
import type { RoundEvent } from "../../../core/schema";
import { featureToPath, getCountryCode, projectEquirect } from "../mapUtils";
import { ui } from "../styles";

const WIDTH = 1000;
const HEIGHT = 520;

function fitTransform(lnglats: Array<{ lng: number; lat: number }>) {
  if (!lnglats.length) return zoomIdentity;
  const xs = lnglats.map((p) => projectEquirect(p.lng, p.lat, WIDTH, HEIGHT)[0]);
  const ys = lnglats.map((p) => projectEquirect(p.lng, p.lat, WIDTH, HEIGHT)[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = 0.15;
  const scale = Math.min(WIDTH / ((x1 - x0) || 1), HEIGHT / ((y1 - y0) || 1)) * (1 - pad);
  const safescale = Math.max(0.8, Math.min(scale, 12));
  const tx = WIDTH / 2 - safescale * (x0 + x1) / 2;
  const ty = HEIGHT / 2 - safescale * (y0 + y1) / 2;
  return zoomIdentity.translate(tx, ty).scale(safescale);
}

export function GameMap(props: {
  geojson: CountryFeatureCollection;
  rounds: RoundEvent[];
  selectedRoundIndex: number | null;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gRef = useRef<SVGGElement | null>(null);
  const zoomRef = useRef<ReturnType<typeof zoom> | null>(null);

  const paths = useMemo(() => {
    return props.geojson.features
      .map((f, idx) => {
        const code = getCountryCode(f.properties);
        if (!code) return null;
        const d = featureToPath(f, WIDTH, HEIGHT);
        if (!d) return null;
        return { idx, d };
      })
      .filter(Boolean) as Array<{ idx: number; d: string }>;
  }, [props.geojson]);

  // Set up D3 zoom once
  useEffect(() => {
    if (!svgRef.current || !gRef.current) return;
    const svg = select(svgRef.current);
    const g = select(gRef.current);
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.8, 12])
      .on("zoom", (event) => {
        g.attr("transform", event.transform.toString());
      });
    zoomRef.current = z as any;
    svg.call(z as any);
    return () => { svg.on(".zoom", null); };
  }, []);

  // Fit to all round points when rounds change
  useEffect(() => {
    if (!svgRef.current || !zoomRef.current || !props.rounds.length) return;
    const points = props.rounds.flatMap((r) => [
      { lng: r.actual.lng, lat: r.actual.lat },
      { lng: r.guess.lng, lat: r.guess.lat },
    ]);
    select(svgRef.current).call(
      (zoomRef.current as any).transform,
      fitTransform(points)
    );
  }, [props.rounds]);

  // Fit to selected round when selection changes
  useEffect(() => {
    if (!svgRef.current || !zoomRef.current) return;
    if (props.selectedRoundIndex === null) {
      // Reset to all rounds
      const points = props.rounds.flatMap((r) => [
        { lng: r.actual.lng, lat: r.actual.lat },
        { lng: r.guess.lng, lat: r.guess.lat },
      ]);
      select(svgRef.current).call(
        (zoomRef.current as any).transform,
        fitTransform(points)
      );
    } else {
      const r = props.rounds[props.selectedRoundIndex];
      if (!r) return;
      select(svgRef.current).call(
        (zoomRef.current as any).transform,
        fitTransform([
          { lng: r.actual.lng, lat: r.actual.lat },
          { lng: r.guess.lng, lat: r.guess.lat },
        ])
      );
    }
  }, [props.selectedRoundIndex, props.rounds]);

  const sel = props.selectedRoundIndex;

  return (
    <div style={ui.mapWrap}>
      <svg ref={svgRef} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} style={ui.mapSvg}>
        <g ref={gRef}>
          {/* Country fill layer */}
          {paths.map((p) => (
            <path
              key={p.idx}
              d={p.d}
              style={{ fill: "rgba(255,255,255,0.10)", stroke: "rgba(255,255,255,0.18)", strokeWidth: 0.5 }}
            />
          ))}

          {/* Lines: actual → guess */}
          {props.rounds.map((r, i) => {
            const [ax, ay] = projectEquirect(r.actual.lng, r.actual.lat, WIDTH, HEIGHT);
            const [gx, gy] = projectEquirect(r.guess.lng, r.guess.lat, WIDTH, HEIGHT);
            const isSel = sel === i;
            return (
              <line
                key={`line-${i}`}
                x1={ax} y1={ay} x2={gx} y2={gy}
                stroke={isSel ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.25)"}
                strokeWidth={isSel ? 1.5 : 0.8}
                strokeDasharray={isSel ? undefined : "3 3"}
              />
            );
          })}

          {/* Guess pins (red) */}
          {props.rounds.map((r, i) => {
            const [x, y] = projectEquirect(r.guess.lng, r.guess.lat, WIDTH, HEIGHT);
            const isSel = sel === i;
            return (
              <circle
                key={`guess-${i}`}
                cx={x} cy={y}
                r={isSel ? 3.5 : 2.5}
                fill={isSel ? "rgba(255,60,60,1)" : "rgba(220,60,60,0.75)"}
                stroke="rgba(0,0,0,0.5)"
                strokeWidth={0.6}
              />
            );
          })}

          {/* Actual pins (green) */}
          {props.rounds.map((r, i) => {
            const [x, y] = projectEquirect(r.actual.lng, r.actual.lat, WIDTH, HEIGHT);
            const isSel = sel === i;
            return (
              <circle
                key={`actual-${i}`}
                cx={x} cy={y}
                r={isSel ? 3.5 : 2.5}
                fill={isSel ? "rgba(60,220,60,1)" : "rgba(60,180,60,0.75)"}
                stroke="rgba(0,0,0,0.5)"
                strokeWidth={0.6}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
}
