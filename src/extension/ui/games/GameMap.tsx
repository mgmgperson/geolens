import React, { useEffect } from "react";
import { select } from "d3-selection";
import type { CountryFeatureCollection } from "../../../types/geojson";
import type { RoundEvent } from "../../../core/schema";
import { projectEquirect } from "../mapUtils";
import { ui } from "../styles";
import { BaseMap } from "../map/BaseMap";
import { useD3Zoom } from "../map/hooks/useD3Zoom";
import { useMapPaths } from "../map/hooks/useMapPaths";
import { fitTransform } from "../map/mapFit";

const WIDTH = 1000;
const HEIGHT = 520;

export function GameMap(props: {
  geojson: CountryFeatureCollection;
  rounds: RoundEvent[];
  selectedRoundIndex: number | null;
}) {
  const { svgRef, gRef, zoomRef } = useD3Zoom([0.8, 12]);
  const paths = useMapPaths(props.geojson, WIDTH, HEIGHT);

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
    <BaseMap
      svgRef={svgRef}
      gRef={gRef}
      width={WIDTH}
      height={HEIGHT}
      paths={paths}
      renderContent={(mapPaths) => (
        <>
          {/* Country fill layer */}
          {mapPaths.map((p) => (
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

          {/* Round numbers on actual pins */}
          {props.rounds.map((r, i) => {
            const [x, y] = projectEquirect(r.actual.lng, r.actual.lat, WIDTH, HEIGHT);
            return (
              <text
                key={`num-${i}`}
                x={x} y={y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={3.5}
                fontWeight="bold"
                fill="white"
                stroke="rgba(0,0,0,0.7)"
                strokeWidth={0.5}
                paintOrder="stroke"
                style={{ pointerEvents: "none", userSelect: "none" }}
              >
                {i + 1}
              </text>
            );
          })}
        </>
      )}
      style={ui.mapWrap}
      svgStyle={ui.mapSvg}
    />
  );
}
