import { describe, expect, it } from 'vitest';
import { distanceToRoute, metrics } from '../src/accuracy/metrics';
import { replay } from '../src/accuracy/replay';
import { parseTrace } from '../src/accuracy/trace';

const state = {
  lon: 0,
  lat: 0,
  bearing: 0,
  speed: 0,
  toNext: 0,
  nextKind: 0,
  status: 3,
  remaining: 0,
  seg: 0,
  along: 0,
} as const;

describe('CTE mesti betul', () => {
  it('satu fix 30 m ke utara garis timur-barat', () => {
    const route: [number, number][] = [
      [101.44, 3.05],
      [101.47, 3.05],
    ];
    const fix = {
      lon: 101.45,
      lat: 3.05 + 30 / 110_540,
      acc: 5,
      speed: 10,
      heading: 90,
      ts: 1_700_000_000_000,
    };

    const d = distanceToRoute({ lon: fix.lon, lat: fix.lat }, route);
    expect(d.cte).toBeGreaterThan(28);
    expect(d.cte).toBeLessThan(32);
    expect(d.along).toBeGreaterThan(0);

    const trace = parseTrace(
      JSON.stringify({ t: 'meta', version: 1, route, label: 'garis' }) +
        '\n' +
        JSON.stringify({ t: 'fix', fix }) +
        '\n',
    );
    const r = replay(trace);

    expect(r.samples).toHaveLength(1);
    expect(r.samples[0].state.status).toBe(0);
    // Enjin menolak posisi ke route; namun jarak mentah input (dist) mesti ~30 m.
    expect(r.samples[0].inputCte).toBeGreaterThan(28);
    expect(r.samples[0].inputCte).toBeLessThan(32);
    expect(r.samples[0].dist).toBeGreaterThan(28);
    expect(r.samples[0].dist).toBeLessThan(32);
  });

  it('metrics mengira nilai CTE yang diberi', () => {
    const s = {
      i: 0,
      t: 0,
      inputCte: 999,
      stateCte: 1,
      ate: 5,
      headingErr: 0,
      dist: 0,
      state: { ...state, lon: 0 },
    };
    expect(metrics([s] as never).cte.p95).toBe(999);
  });
});



