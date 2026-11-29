import { describe, expect, it } from 'vitest';
import { buildRouteGraph, findRoute, nearestNode } from '../src/core/router';

function straight() {
  // 0 --100m/10s--> 1 --100m/10s--> 2 --100m/10s--> 3
  // 0 ----------------1000m/100s--------------> 2 (lebih lambat)
  return buildRouteGraph(4, [0, 100, 200, 300], [0, 0, 0, 0], [
    { from: 0, to: 1, time: 10, length: 100 },
    { from: 1, to: 2, time: 10, length: 100 },
    { from: 0, to: 2, time: 100, length: 1000 },
    { from: 2, to: 3, time: 10, length: 100 },
  ]);
}

describe('router A*', () => {
  it('pilih laluan terpantas, bukan edge terpanjang', () => {
    const r = findRoute(straight(), 0, 2);
    expect(r).not.toBeNull();
    expect(r!.nodes).toEqual([0, 1, 2]);
    expect(r!.time).toBeCloseTo(20);
    expect(r!.distance).toBeCloseTo(200);
  });

  it('pilih edge selari yang paling murah', () => {
    const g = buildRouteGraph(2, [0, 100], [0, 0], [
      { from: 0, to: 1, time: 10, length: 100 },
      { from: 0, to: 1, time: 5, length: 50 },
    ]);
    const r = findRoute(g, 0, 1)!;
    expect(r.nodes).toEqual([0, 1]);
    expect(r.time).toBeCloseTo(5);
    expect(r.distance).toBeCloseTo(50);
  });

  it('pulangkan null bila tiada laluan (edge satu hala)', () => {
    expect(findRoute(straight(), 3, 0)).toBeNull();
  });

  it('start === goal', () => {
    expect(findRoute(straight(), 2, 2)).toEqual({ nodes: [2], distance: 0, time: 0 });
  });

  it('heuristik tidak memilih laluan yang lebih lambat', () => {
    // 0->2 terus 50s; 0->3->2 hanya 2s walaupun jarak lebih jauh.
    const g = buildRouteGraph(4, [0, 100, 200, 100], [0, 0, 0, 100], [
      { from: 0, to: 1, time: 100, length: 100 },
      { from: 0, to: 2, time: 50, length: 300 },
      { from: 0, to: 3, time: 1, length: 200 },
      { from: 3, to: 2, time: 1, length: 200 },
    ]);
    const r = findRoute(g, 0, 2)!;
    expect(r.nodes).toEqual([0, 3, 2]);
    expect(r.time).toBeCloseTo(2);
  });

  it('edge masa sifar tidak memecahkan heuristik', () => {
    const g = buildRouteGraph(3, [0, 100, 200], [0, 0, 0], [
      { from: 0, to: 1, time: 0, length: 10 },
      { from: 1, to: 2, time: 0, length: 10 },
      { from: 0, to: 2, time: 1, length: 100 },
    ]);
    expect(g.maxSpeedMps).toBe(Infinity);
    const r = findRoute(g, 0, 2)!;
    expect(r.nodes).toEqual([0, 1, 2]);
    expect(r.time).toBe(0);
  });

  it('tolak maxSpeedMps yang terlalu rendah', () => {
    expect(() => findRoute(straight(), 0, 2, { maxSpeedMps: 5 })).toThrow(RangeError);
  });

  it('nearestNode', () => {
    expect(nearestNode(straight(), 190, 10)).toBe(2);
  });

  it('sahkan graf tidak sah', () => {
    expect(() => buildRouteGraph(2, [0], [0], [])).toThrow(RangeError);
    expect(() => buildRouteGraph(2, [0, 1], [0, 0], [{ from: 0, to: 2, time: 1, length: 1 }])).toThrow(RangeError);
  });
});
