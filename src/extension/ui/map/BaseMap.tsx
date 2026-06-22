import type React from "react";
import type { MapPath } from "./hooks/useMapPaths";

interface BaseMapProps {
  svgRef: React.RefObject<SVGSVGElement | null>;
  gRef: React.RefObject<SVGGElement | null>;
  width: number;
  height: number;
  renderContent: (paths: MapPath[]) => React.ReactNode;
  paths: MapPath[];
  renderOverlay?: () => React.ReactNode;
  style?: React.CSSProperties;
  svgStyle?: React.CSSProperties;
}

export function BaseMap({
  svgRef,
  gRef,
  width,
  height,
  paths,
  renderContent,
  renderOverlay,
  style,
  svgStyle,
}: BaseMapProps) {
  return (
    <div style={style}>
      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} style={svgStyle}>
        <g ref={gRef}>
          {renderContent(paths)}
        </g>
      </svg>
      {renderOverlay?.()}
    </div>
  );
}
