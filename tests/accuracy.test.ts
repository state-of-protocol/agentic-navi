import { describe, expect, it } from 'vitest';
import { distanceToRoute, metrics, quantile } from '../src/accuracy/metrics';
import { replay } from '../src/accuracy/replay';
import { parseTrace, serializeTrace } from '../src/accuracy/trace';
import { STATUS } from '../src/workers/protocol';
import { demoRoute } from '../src/core/demo-route';

function traceOf(route: [number, number][], n: number, noiseDeg = 0.000002): string {
  const lines = [JSON.stringify({ t: 'meta', version: 1, route, label: 'demo' })];
  for (let i = 0; i < n; i++) {
    const [lon, lat] = route[i];
    lines.push(
      JSON.stringify({
        t: 'fix',
        fix: {
          lon: lon + noiseDeg,
          lat,
          acc: 5,
          speed: 14,
          heading: 90,
          ts: 1_700_000_000_000 + i * 1000,
        },
      }),
    );
  }
  return lines.join('\n') + '\n';
}

describe('trace', () => {
  it('parse + serialize bulat semula', () => {
    const t = parseTrace(traceOf(demoRoute(25), 5));
    expect(t.version).toBe(1);
    expect(t.label).toBe('demo');
    expect(t.events).toHaveLength(5);
    const again = parseTrace(serializeTrace(t));
    expect(again.route).toEqual(t.route);
    expect(again.events).toEqual(t.events);
  });

  it('tolak baris rosak dengan nombor baris', () => {
    expect(() => parseTrace('{"t":"meta","version":1,"route":[[1,2],[3,4]]}\n{bukan')).toThrow(/baris 2/);
  });

  it('tolak versi lain', () => {
    expect(() => parseTrace('{"t":"meta","version":2,"route":[[1,2],[3,4]]}')).toThrow(/versi/);
  });

  it('tolak route dengan titik tidak sah', () => {
    expect(() => parseTrace('{"t":"meta","version":1,"route":[[1,2]]}')).toThrow(/route/);
    expect(() => parseTrace('{"t":"meta","version":1,"route":[[1,2],[3,"x"]]}')).toThrow(/route\[1\]/);
  });

  it('terima truth pilihan', () => {
    const t = parseTrace(
      '{"t":"meta","version":1,"route":[[1,2],[3,4]]}\n' +
        '{"t":"fix","fix":{"lon":1,"lat":2,"acc":5,"speed":null,"heading":null,"ts":1},"truth":{"lon":1,"lat":2,"along":0}}\n',
    );
    const e = t.events[0];
    expect(e.t).toBe('fix');
    if (e.t === 'fix') expect(e.truth?.along).toBe(0);
  });
});

describe('metrics', () => {
  it('kuantil interpolasi linear', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBeCloseTo(2.5);
    expect(quantile([1, 2, 3, 4], 0.95)).toBeCloseTo(3.85);
    expect(quantile([], 0.5)).toBeNaN();
    expect(quantile([7], 1)).toBe(7);
  });

  it('CTE sifar pada garisan tepat', () => {
    const d = distanceToRoute({ lon: 0, lat: 0 }, [[0, 0], [0, 0.01]]);
    expect(d.cte).toBeLessThanOrEqual(0.01);
  });

  it('CTE ~11 m untuk 0.0001 darjah lat', () => {
    const d = distanceToRoute({ lon: 0.0001, lat: 0.005 }, [[0, 0], [0, 0.01]]);
    expect(d.cte).toBeGreaterThan(10);
    expect(d.cte).toBeLessThan(11.4);
  });

  it('ATE mengikut unjuran sepanjang garisan', () => {
    const d = distanceToRoute({ lon: 0, lat: 0.005 }, [[0, 0], [0, 0.01]]);
    expect(d.along).toBeGreaterThan(550);
    expect(d.along).toBeLessThan(560);
  });

  it('metrik kosong tidak meletup', () => {
    const m = metrics([]);
    expect(m.n).toBe(0);
    expect(m.cte.p95).toBeNaN();
  });
});

describe('replay', () => {
  it('deterministik: dua larian sama', () => {
    const t = parseTrace(traceOf(demoRoute(25), 40));
    const a = replay(t);
    const b = replay(t);
    expect(a.metrics).toEqual(b.metrics);
    expect(a.samples).toHaveLength(40);
  });

  it('CTE dalam koridor munasabah untuk fix berhingar +-2 m', () => {
    const t = parseTrace(traceOf(demoRoute(25), 40));
    const r = replay(t);
    expect(r.metrics.n).toBe(40);
    expect(r.metrics.cte.p95).toBeLessThan(25);
    expect(r.metrics.cte.max).toBeLessThan(50);
  });

  it('dead reckoning mengisi jurang fix 8 s', () => {
    const route = demoRoute(25);
    const lines = [JSON.stringify({ t: 'meta', version: 1, route })];
    for (let i = 0; i < 40; i++) {
      const ts = i < 20 ? i * 1000 : i * 1000 + 8000;
      lines.push(
        JSON.stringify({
          t: 'fix',
          fix: { lon: route[i][0], lat: route[i][1], acc: 5, speed: 14, heading: 90, ts: 1_700_000_000_000 + ts },
        }),
      );
    }
    const r = replay(parseTrace(lines.join('\n') + '\n'));
    expect(r.drSamples).toBeGreaterThan(0);
    expect(r.samples).toHaveLength(40 + r.drSamples);
    expect(r.samples.filter((x) => x.state.status === STATUS.DEAD_RECKONING).length).toBe(r.drSamples);
  });
  it('truth sintetik tidak menjadi sifar palsu', () => {
    const route = demoRoute(25);
    const lines = [JSON.stringify({ t: 'meta', version: 1, route, label: 'truth' })];
    for (let i = 0; i < 120; i++) {
      const [lon, lat] = route[i];
      lines.push(
        JSON.stringify({
          t: 'fix',
          fix: { lon: lon + 0.00003, lat: lat + 0.00003, acc: 5, speed: 14, heading: 90, ts: 1_700_000_000_000 + i * 1000 },
          truth: { lon, lat, along: i * 14 },
        }),
      );
    }
    const r = replay(parseTrace(lines.join('\n') + '\n'));
    expect(r.metrics.truth.p95).toBeGreaterThan(0);
    expect(r.metrics.truth.p95).toBeLessThan(12);
  });
});
