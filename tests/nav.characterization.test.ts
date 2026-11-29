/**
 * Karakterisasi nav.worker: rakam output enjin sedia ada untuk senario deterministik.
 *
 * Tujuan: selepas logik diekstrak ke Navigator, ujian ini mesti lulus TANPA
 * mengubah fixture. Jika output berubah, refactor mengubah tingkah laku.
 *
 * Jana semula (hanya bila perubahan disengajakan):
 *   $env:UPDATE_GOLDEN='1'; npx vitest run tests/nav.worker.characterization.test.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { demoRoute } from '../src/core/demo-route';
import { LocalFrame } from '../src/core/geo';

const FIXTURE = resolve('tests/fixtures/nav-characterization.json');
const UPDATE = process.env.UPDATE_GOLDEN === '1';

function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

interface Captured {
  type: string;
  length?: number;
  maneuvers?: number;
  buf?: number[];
}

function scenario() {
  const coords = demoRoute(25);
  const frame = new LocalFrame(coords[0][0], coords[0][1]);
  const r = rng(42);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const t0 = 1_700_000_000_000;
  const fixes = coords.slice(0, 60).map(([lon, lat], i) => {
    const [x, y] = frame.toXY(lon, lat);
    const [nx, ny] = [x + gauss() * 4, y + gauss() * 4];
    const [nlon, nlat] = frame.toLonLat(nx, ny);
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

let captured: Captured[] = [];
const realSetInterval = globalThis.setInterval;
const realNow = performance.now;
const realSelf = (globalThis as { self?: unknown }).self;

beforeAll(async () => {
  const { coords, fixes } = scenario();

  performance.now = () => 1000;
  (globalThis as unknown as { setInterval: unknown }).setInterval = () => 1;

  (globalThis as unknown as { self: unknown }).self = {
    postMessage: (m: Captured) => captured.push(m),
    onmessage: null as ((e: { data: unknown }) => void) | null,
  };

  await import('../src/workers/nav.worker');

  const selfObj = (globalThis as unknown as { self: { onmessage: (e: { data: unknown }) => void } }).self;
  selfObj.onmessage({ data: { type: 'route', coords } });
  for (const fix of fixes) selfObj.onmessage({ data: { type: 'fix', fix } });
});

afterAll(() => {
  performance.now = realNow;
  (globalThis as unknown as { setInterval: unknown }).setInterval = realSetInterval;
  (globalThis as unknown as { self: unknown }).self = realSelf;
});

describe('nav.worker karakterisasi', () => {
  it('output enjin sepadan dengan golden fixture', () => {
    const actual = captured.map((m) =>
      m.type === 'route-info'
        ? { type: m.type, length: m.length, maneuvers: m.maneuvers }
        : { type: m.type, buf: Array.from(m.buf ?? [], (n) => +n.toFixed(9)) },
    );

    if (UPDATE) {
      mkdirSync(resolve('tests/fixtures'), { recursive: true });
      writeFileSync(FIXTURE, JSON.stringify({ version: 1, scenario: 'demo-60-fixes', messages: actual }, null, 2));
    }

    const golden = JSON.parse(readFileSync(FIXTURE, 'utf8')) as { messages: typeof actual };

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
        for (let k = 0; k < g.buf!.length; k++) {
          expect(a.buf![k]).toBeCloseTo(g.buf![k], 9);
        }
      }
    }
  });
});


