import { zoomIdentity } from "d3-zoom";
import { projectEquirect } from "../mapUtils";

const WIDTH = 1000;
const HEIGHT = 520;

export function fitTransform(lnglats: Array<{ lng: number; lat: number }>) {
  if (!lnglats.length) return zoomIdentity;
  const xs = lnglats.map((p) => projectEquirect(p.lng, p.lat, WIDTH, HEIGHT)[0]);
  const ys = lnglats.map((p) => projectEquirect(p.lng, p.lat, WIDTH, HEIGHT)[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = 0.15;
  const scale = Math.min(WIDTH / ((x1 - x0) || 1), HEIGHT / ((y1 - y0) || 1)) * (1 - pad);
  const safeScale = Math.max(0.8, Math.min(scale, 12));
  const tx = WIDTH / 2 - safeScale * (x0 + x1) / 2;
  const ty = HEIGHT / 2 - safeScale * (y0 + y1) / 2;
  return zoomIdentity.translate(tx, ty).scale(safeScale);
}
