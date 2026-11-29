import { LocalFrame } from './geo';

/** Laluan DEMO sintetik (BUKAN jalan sebenar) — untuk menguji kamera, snap & manuver tanpa data peta. */
export const DEMO_ORIGIN = { lon: 101.4455, lat: 3.0449 };

const WAYPOINTS_M: [number, number][] = [
  [0, 0], [1800, 0], [1800, 1500], [3600, 1500], [3600, 300], [6000, 300], [6000, 2400], [8000, 2400],
];

export function demoRoute(stepM = 25): [number, number][] {
  const f = new LocalFrame(DEMO_ORIGIN.lon, DEMO_ORIGIN.lat);
  const out: [number, number][] = [];
  for (let i = 0; i < WAYPOINTS_M.length - 1; i++) {
    const [x1, y1] = WAYPOINTS_M[i];
    const [x2, y2] = WAYPOINTS_M[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / stepM));
    for (let k = 0; k < n; k++) out.push(f.toLonLat(x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n));
  }
  const [lx, ly] = WAYPOINTS_M[WAYPOINTS_M.length - 1];
  out.push(f.toLonLat(lx, ly));
  return out;
}
