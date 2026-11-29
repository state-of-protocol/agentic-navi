import { angleDiff, bearingXY } from '../core/geo';
import { DR_TICK_MS, Navigator, type NavState } from '../core/navigator';
import { STATUS } from '../workers/protocol';
import { distanceToRoute, meterDistance, metrics, type Metrics, type Sample } from './metrics';
import type { ParsedTrace, Truth } from './trace';

export interface ReplayOptions {
  /** Kekerapan tick DR dalam replay (ms). Lalai DR_TICK_MS. */
  drTickMs?: number;
}

export interface ReplayResult {
  samples: Sample[];
  metrics: Metrics;
  /** Bilangan tick DR yang menghasilkan state. */
  drSamples: number;
  /** Masa simulasi terakhir (ms). */
  endWall: number;
}

/**
 * Jalankan trace melalui Navigator dengan jam maya. Deterministik.
 *
 * Jika fix membawa truth:
 * - truthErr = jarak state enjin ke kebenaran
 * - ateUS = along kebenaran - along enjin
 * - headingErr = bearing enjin vs bearing pergerakan kebenaran
 *
 * Jika tiada truth, metrik jatuh balik kepada jarak ke route.
 */
export function replay(trace: ParsedTrace, opts: ReplayOptions = {}): ReplayResult {
  const tick = opts.drTickMs ?? DR_TICK_MS;
  const route = trace.route;
  const samples: Sample[] = [];
  let drSamples = 0;

  const firstFix = trace.events.find((e) => e.t === 'fix');
  let wall = firstFix?.t === 'fix' ? firstFix.fix.ts : 0;
  let nextDr = wall + tick;
  let input: { lon: number; lat: number } | null = null;
  let truth: Truth | null = null;
  let prevTruth: Truth | null = null;
  let truthBearing = Number.NaN;

  const nav = new Navigator({
    now: () => wall,
    onRoute: () => {},
    onState: (s: NavState) => {
      const stateRef = distanceToRoute(s, route);
      const inputRef = input ? distanceToRoute(input, route) : null;
      const snap = input ? meterDistance(input.lon, input.lat, s.lon, s.lat) : Number.NaN;
      const truthErr = truth ? meterDistance(truth.lon, truth.lat, s.lon, s.lat) : Number.NaN;

      samples.push({
        i: samples.length,
        t: wall,
        inputCte: inputRef ? inputRef.cte : Number.NaN,
        stateCte: stateRef.cte,
        truthErr,
        ateUS:
          truth?.along !== undefined && s.status !== STATUS.DEAD_RECKONING
            ? truth.along - s.along
            : Number.NaN,
        headingErr:
          s.speed > 1.5 && Number.isFinite(truthBearing)
            ? Math.abs(angleDiff(s.bearing, truthBearing))
            : Number.NaN,
        dist: snap,
        state: s,
      });

      if (s.status === STATUS.DEAD_RECKONING) drSamples++;
    },
  });

  nav.setRoute(route);

  for (const e of trace.events) {
    if (e.t === 'reset') {
      nav.setRoute(route);
      prevTruth = null;
      truth = null;
      truthBearing = Number.NaN;
      nextDr = wall + tick;
      continue;
    }

    while (nextDr < e.fix.ts) {
      wall = nextDr;
      nav.drTick();
      nextDr += tick;
    }

    wall = e.fix.ts;
    input = e.fix;

    if (e.truth) {
      if (prevTruth && (prevTruth.lon !== e.truth.lon || prevTruth.lat !== e.truth.lat)) {
        const kx = 111_320 * Math.cos((e.truth.lat * Math.PI) / 180);
        truthBearing = bearingXY(
          (e.truth.lon - prevTruth.lon) * kx,
          (e.truth.lat - prevTruth.lat) * 110_540,
        );
      }
      truth = e.truth;
      prevTruth = e.truth;
    }

    nav.fix(e.fix);
    nextDr = Math.max(nextDr, wall + tick);
  }

  return { samples, metrics: metrics(samples), drSamples, endWall: wall };
}

