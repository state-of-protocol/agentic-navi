import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DR_TICK_MS, Navigator, type NavState } from '../src/core/navigator';
import { demoRoute } from '../src/core/demo-route';
import { LocalFrame } from '../src/core/geo';
import type { Fix } from '../src/workers/protocol';

const FIXTURE = resolve('tests/fixtures/nav-characterization.json');

function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function scenario() {
  const coords = demoRoute(25);
  const frame = new LocalFrame(coords[0][0], coords[0][1]);
  const r = rng(42);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const t0 = 1_700_000_000_000;
  const fixes: Fix[] = coords.slice(0, 60).map(([lon, lat], i) => {
    const [x, y] = frame.toXY(lon, lat);
    const [nlon, nlat] = frame.toLonLat(x + gauss() * 4, y + gauss() * 4);
    return {
      lon: nlon,
      lat: nlat,
      acc: 5 + Math.abs(gauss()),
      speed: i === 0 ? null : Math.max(0, 14 + gauss() * 0.8),
      heading: i === 0 ? null : (90 + gauss() * 2 + 360) % 360,
      ts: t0 + i * 1000,
    };
  });
  return { coords, fixes };
}

const round = (s: NavState): number[] =>
  [
    s.lon, s.lat, s.bearing, s.speed, s.toNext,
    s.nextKind, s.status, s.remaining, s.seg, s.along,
  ].map((n) => +n.toFixed(9));

describe('Navigator setara dengan worker asal', () => {
  it('61 output sepadan golden fixture (9 tempat)', () => {
    const golden = JSON.parse(readFileSync(FIXTURE, 'utf8')) as {
      messages: Array<{ type: string; length?: number; maneuvers?: number; buf?: number[] }>;
    };
    const { coords, fixes } = scenario();
    const actual: Array<{ type: string; length?: number; maneuvers?: number; buf?: number[] }> = [];

    const nav = new Navigator({
      now: () => 1000,
      onRoute: (r) => actual.push({ type: 'route-info', length: r.length, maneuvers: r.maneuvers }),
      onState: (s) => actual.push({ type: 'state', buf: round(s) }),
    });

    nav.setRoute(coords);
    for (const fix of fixes) nav.fix(fix);

    expect(actual).toHaveLength(golden.messages.length);
    expect(actual).toHaveLength(61);

    for (let i = 0; i < golden.messages.length; i++) {
      const a = actual[i];
      const g = golden.messages[i];
      expect(a.type).toBe(g.type);
      if (a.type === 'route-info') {
        expect(a.length).toBeCloseTo(g.length!, 9);
        expect(a.maneuvers).toBe(g.maneuvers);
      } else {
        expect(a.buf).toHaveLength(g.buf!.length);
        for (let k = 0; k < g.buf!.length; k++) expect(a.buf![k]).toBeCloseTo(g.buf![k], 9);
      }
    }
  });

  it('DR tick tidak berjalan jika tiada route', () => {
    const nav = new Navigator({ now: () => 5000, onRoute: () => {}, onState: () => { throw new Error('tidak sepatutnya'); } });
    nav.drTick();
    expect(DR_TICK_MS).toBe(500);
  });
});

