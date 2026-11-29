import { describe, expect, it } from 'vitest';
import { Kalman2D } from '../src/core/kalman2d';
import { Route } from '../src/core/snap';
import { buildManeuvers } from '../src/core/instructions';
import { LocalFrame, angleDiff, haversine, lerpAngle } from '../src/core/geo';
import { demoRoute } from '../src/core/demo-route';
import { KIND } from '../src/workers/protocol';

function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

describe('geo', () => {
  it('LocalFrame pergi-balik & selaras dengan haversine', () => {
    const f = new LocalFrame(101.4455, 3.0449);
    const [x, y] = f.toXY(101.5, 3.1);
    const [lon, lat] = f.toLonLat(x, y);
    expect(lon).toBeCloseTo(101.5, 9);
    expect(lat).toBeCloseTo(3.1, 9);
    const d = haversine(101.4455, 3.0449, 101.5, 3.1);
    expect(Math.hypot(x, y)).toBeCloseTo(d, -1); // dalam ±5 m
  });
  it('angleDiff & lerpAngle melintasi 0°', () => {
    expect(angleDiff(350, 10)).toBe(20);
    expect(angleDiff(10, 350)).toBe(-20);
    expect(lerpAngle(350, 10, 0.5)).toBeCloseTo(0, 6);
  });
});

describe('Kalman2D', () => {
  it('mengurangkan ralat berbanding ukuran mentah (hingar 5 m)', () => {
    const r = rng(7);
    const kf = new Kalman2D();
    let rawErr = 0, kfErr = 0, n = 0;
    for (let t = 0; t < 120; t++) {
      const tx = 15 * t, ty = 0;
      const zx = tx + gauss(r) * 5, zy = ty + gauss(r) * 5;
      if (!kf.ready) kf.init(zx, zy); else kf.step(1, zx, zy, 5);
      if (t > 10) {
        rawErr += Math.hypot(zx - tx, zy - ty);
        kfErr += Math.hypot(kf.x - tx, kf.y - ty);
        n++;
      }
    }
    expect(kfErr / n).toBeLessThan((rawErr / n) * 0.8);
    expect(kf.speed).toBeGreaterThan(13);
    expect(kf.speed).toBeLessThan(17);
    expect(kf.heading).toBeGreaterThan(80);
    expect(kf.heading).toBeLessThan(100);
  });
});

describe('Route snap', () => {
  const route = new Route([[0, 0], [100, 0], [100, 100]]);
  it('unjur ke segmen & jarak sepanjang laluan', () => {
    const s = route.snapNear(50, 7, 0);
    expect(s.x).toBeCloseTo(50);
    expect(s.y).toBeCloseTo(0);
    expect(s.dist).toBeCloseTo(7);
    expect(s.along).toBeCloseTo(50);
    expect(s.bearing).toBeCloseTo(90);
  });
  it('tetingkap tidak melepasi hujung', () => {
    const s = route.snapNear(100, 90, 1);
    expect(s.seg).toBe(1);
    expect(s.along).toBeCloseTo(190);
  });
  it('pointAt dan segAt', () => {
    expect(route.length).toBeCloseTo(200);
    const p = route.pointAt(150);
    expect(p.x).toBeCloseTo(100);
    expect(p.y).toBeCloseTo(50);
    expect(route.pointAt(1e9).along).toBeCloseTo(200);
  });
});

describe('Manuver', () => {
  it('laluan timur→utara: satu belok kiri + tiba', () => {
    const m = buildManeuvers(new Route([[0, 0], [500, 0], [500, 500]]));
    expect(m.map((x) => x.kind)).toEqual([KIND.LEFT, KIND.ARRIVE]);
    expect(m[0].along).toBeGreaterThan(470);
    expect(m[0].along).toBeLessThan(530);
  });
  it('laluan demo: 6 belokan berselang kiri/kanan sebelum tiba', () => {
    const f = new LocalFrame(101.4455, 3.0449);
    const r = new Route(demoRoute().map(([lo, la]) => f.toXY(lo, la)));
    const kinds = buildManeuvers(r).map((x) => x.kind);
    expect(kinds).toEqual([KIND.LEFT, KIND.RIGHT, KIND.RIGHT, KIND.LEFT, KIND.LEFT, KIND.RIGHT, KIND.ARRIVE]);
  });
});
