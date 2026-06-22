import { useEffect, useRef, useState } from "react";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomTransform } from "d3-zoom";

export function useD3Zoom(scaleExtent: [number, number] = [0.8, 60]) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gRef = useRef<SVGGElement | null>(null);
  const zoomRef = useRef<ReturnType<typeof zoom<SVGSVGElement, unknown>> | null>(null);
  const [transform, setTransform] = useState<ZoomTransform>(() => zoomIdentity);
  const [minScale, maxScale] = scaleExtent;

  useEffect(() => {
    if (!svgRef.current || !gRef.current) return;
    const svg = select(svgRef.current);
    const g = select(gRef.current);

    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([minScale, maxScale])
      .on("zoom", (event) => {
        const t = event.transform as ZoomTransform;
        g.attr("transform", t.toString());
        setTransform(t);
      });

    zoomRef.current = z;
    svg.call(z as any);
    svg.call(z.transform as any, zoomIdentity);

    return () => { svg.on(".zoom", null); };
  }, [minScale, maxScale]);

  return { svgRef, gRef, zoomRef, transform };
}
