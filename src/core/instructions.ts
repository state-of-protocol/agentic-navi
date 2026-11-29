import { angleDiff, bearingXY } from './geo';
import { KIND } from '../workers/protocol';
import type { Route } from './snap';

export interface Maneuver {
  along: number;
  kind: typeof KIND.LEFT | typeof KIND.RIGHT | typeof KIND.ARRIVE;
  angle: number;
}

/** Jana manuver dari geometri: bandingkan arah 30 m sebelum vs 30 m selepas, setiap 10 m. */
export function buildManeuvers(route: Route, minAngle = 35, probe = 30, step = 10): Maneuver[] {
  const out: Maneuver[] = [];
  const L = route.length;
  let run: { along: number; delta: number } | null = null;

  const flush = () => {
    if (run) {
      out.push({ along: run.along, kind: run.delta > 0 ? KIND.RIGHT : KIND.LEFT, angle: Math.abs(run.delta) });
      run = null;
    }
  };

  for (let a = probe; a <= L - probe; a += step) {
    const p0 = route.pointAt(a - probe);
    const p1 = route.pointAt(a);
    const p2 = route.pointAt(a + probe);
    const delta = angleDiff(bearingXY(p1.x - p0.x, p1.y - p0.y), bearingXY(p2.x - p1.x, p2.y - p1.y));
    if (Math.abs(delta) >= minAngle) {
      if (!run || Math.abs(delta) > Math.abs(run.delta)) run = { along: a, delta };
    } else {
      flush();
    }
  }
  flush();
  out.push({ along: L, kind: KIND.ARRIVE, angle: 0 });
  return out;
}
