import { bearingXY, haversine } from '../core/geo';
import type { NavState } from '../core/navigator';

/** Satu sampel enjin, sepadan dengan satu fix atau DR tick. */
export interface Sample {
  i: number;
  /** Masa trace (ts fix atau jam maya DR). */
  t: number;
  /** Jarak silang fix mentah ke route (m): ralat GPS + peta. NaN untuk DR. */
  inputCte: number;
  /** Jarak silang state enjin ke route (m): baki selepas snap. */
  stateCte: number;
  /** Jarak state enjin ke kebenaran (m) jika trace membawa `truth`. */
  truthErr: number;
  /** Ralat along-track berbanding kebenaran (m). NaN tanpa `along`. */
  ateUS: number;
  /** bearing enjin berbanding bearing segmen terdekat (darjah, 0..180). */
  headingErr: number;
  /** Berapa jauh enjin mengalihkan fix mentah (m): bias snap. */
  dist: number;
  state: NavState;
}

export interface Dist {
  p50: number;
  p95: number;
  p99: number;
  max: number;
  mean: number;
}

export interface Metrics {
  n: number;
  /** Semua sampel dengan inputCte sah. */
  cte: Dist;
  stateCte: Dist;
  snap: Dist;
  /** Sampel dengan truthErr sah sahaja. */
  truth: Dist;
  /** Sampel dengan ateUS sah sahaja. */
  ateUS: Dist;
  headingRmse: number;
  within: Record<string, number>;
}

export function meterDistance(aLon: number, aLat: number, bLon: number, bLat: number): number {
  return haversine(aLon, aLat, bLon, bLat);
}

/** Kuantil dengan interpolasi linear (0..1). */
export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return Number.NaN;
  if (q <= 0) return sorted[0];
  if (q >= 1) return sorted[sorted.length - 1];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export interface RouteRef {
  /** Jarak silang ke polyline (m). */
  cte: number;
  /** Jarak sepanjang polyline ke titik unjuran (m). */
  along: number;
  /** Bearing segmen terdekat (darjah). */
  bearing: number;
  /** Jumlah panjang polyline (m). */
  total: number;
}

/**
 * Unjuran ke polyline [lon, lat] dalam meter.
 * Bingkai planar tempatan: tepat untuk koridor < 100 km, O(n) satu pas.
 */
export function distanceToRoute(state: { lon: number; lat: number }, route: [number, number][]): RouteRef {
  const lat0 = state.lat;
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110_540;
  const px = state.lon * kx;
  const py = state.lat * ky;

  let best = Number.POSITIVE_INFINITY;
  let bestAlong = 0;
  let bestBearing = Number.NaN;
  let cum = 0;

  for (let i = 0; i < route.length - 1; i++) {
    const [lon1, lat1] = route[i];
    const [lon2, lat2] = route[i + 1];
    const x1 = lon1 * kx;
    const y1 = lat1 * ky;
    const x2 = lon2 * kx;
    const y2 = lat2 * ky;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const seg = Math.hypot(dx, dy);
    const l2 = dx * dx + dy * dy;

    let t = l2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
    t = Math.min(1, Math.max(0, t));
    const d = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));

    if (d < best) {
      best = d;
      bestAlong = cum + t * seg;
      if (seg > 0) bestBearing = bearingXY(dx, dy);
    }
    cum += seg;
  }

  return { cte: best, along: bestAlong, bearing: bestBearing, total: cum };
}

const distr = (a: number[]): Dist => ({
  p50: quantile(a, 0.5),
  p95: quantile(a, 0.95),
  p99: quantile(a, 0.99),
  max: a.length ? a[a.length - 1] : Number.NaN,
  mean: a.length ? a.reduce((x, y) => x + y, 0) / a.length : Number.NaN,
});

const sorted = (a: number[]) => a.filter(Number.isFinite).sort((x, y) => x - y);

export function metrics(samples: Sample[]): Metrics {
  const input = sorted(samples.map((s) => s.inputCte));
  const state = sorted(samples.map((s) => s.stateCte));
  const snap = sorted(samples.map((s) => s.dist));
  const truth = sorted(samples.map((s) => s.truthErr));
  const ateUS = sorted(samples.map((s) => s.ateUS));

  const heading = samples
    .filter((s) => Number.isFinite(s.headingErr) && s.state.speed > 1.5)
    .map((s) => s.headingErr);

  const within: Record<string, number> = {};
  for (const m of [5, 10, 15, 20, 30, 50]) {
    within[String(m)] = +((100 * state.filter((v) => v <= m).length) / Math.max(1, state.length)).toFixed(1);
  }

  return {
    n: state.length,
    cte: distr(input),
    stateCte: distr(state),
    snap: distr(snap),

    truth: distr(truth),
    ateUS: distr(ateUS),
    headingRmse: Math.sqrt(
      heading.length ? heading.reduce((sum, h) => sum + h * h, 0) / heading.length : Number.NaN,
    ),
    within,
  };
}



