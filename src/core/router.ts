/**
 * Enjin routing A* untuk graf jalan tempatan.
 *
 * Graf disimpan sebagai CSR (compressed sparse row) dalam typed arrays supaya
 * boleh dimuatkan dari OPFS tanpa menyalin setiap edge menjadi objek JS.
 * Semua koordinat nod dalam meter (LocalFrame) — heuristik Euclidean kekal
 * admissible selagi `maxSpeedMps` >= kelajuan edge terpantas.
 */

export interface RouteGraph {
  readonly nodeCount: number;
  readonly edgeCount: number;
  /** offsets[n]..offsets[n+1] ialah julat edge bagi nod n. */
  readonly offsets: Uint32Array;
  readonly targets: Uint32Array;
  /** Masa traversal edge (saat). */
  readonly times: Float32Array;
  /** Panjang edge (meter). */
  readonly lengths: Float32Array;
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  /** Kelajuan maksimum edge (m/s) untuk heuristik A*. Infinity jika ada edge masa sifar. */
  readonly maxSpeedMps: number;
}

export interface EdgeInput {
  from: number;
  to: number;
  /** saat */
  time: number;
  /** meter */
  length: number;
}

export interface RouteResult {
  nodes: number[];
  /** meter */
  distance: number;
  /** saat */
  time: number;
}

export interface RouteOptions {
  /**
   * Had laju untuk heuristik (m/s). Mesti >= `graph.maxSpeedMps`.
   * Lalai: `graph.maxSpeedMps`.
   */
  maxSpeedMps?: number;
}

/** Bina graf CSR daripada senarai edge. Berguna untuk ujian dan graph builder OSM. */
export function buildRouteGraph(
  nodeCount: number,
  xs: ArrayLike<number>,
  ys: ArrayLike<number>,
  edges: readonly EdgeInput[],
): RouteGraph {
  if (!Number.isInteger(nodeCount) || nodeCount < 1) {
    throw new RangeError('nodeCount mesti integer >= 1');
  }
  if (xs.length !== nodeCount || ys.length !== nodeCount) {
    throw new RangeError('xs dan ys mesti sepanjang nodeCount');
  }
  for (let i = 0; i < nodeCount; i++) {
    if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) {
      throw new RangeError(`koordinat nod ${i} tidak sah`);
    }
  }

  const offsets = new Uint32Array(nodeCount + 1);
  let maxSpeed = 0;

  for (const e of edges) {
    if (!Number.isInteger(e.from) || e.from < 0 || e.from >= nodeCount) {
      throw new RangeError(`edge.from tidak sah: ${e.from}`);
    }
    if (!Number.isInteger(e.to) || e.to < 0 || e.to >= nodeCount) {
      throw new RangeError(`edge.to tidak sah: ${e.to}`);
    }
    if (!Number.isFinite(e.time) || e.time < 0) {
      throw new RangeError(`edge.time tidak sah: ${e.time}`);
    }
    if (!Number.isFinite(e.length) || e.length < 0) {
      throw new RangeError(`edge.length tidak sah: ${e.length}`);
    }
    offsets[e.from + 1]++;
    if (e.time === 0) maxSpeed = Infinity;
    else maxSpeed = Math.max(maxSpeed, e.length / e.time);
  }

  for (let i = 0; i < nodeCount; i++) offsets[i + 1] += offsets[i];

  const targets = new Uint32Array(edges.length);
  const times = new Float32Array(edges.length);
  const lengths = new Float32Array(edges.length);
  const cursor = offsets.slice(0, nodeCount);

  for (const e of edges) {
    const i = cursor[e.from]++;
    targets[i] = e.to;
    times[i] = e.time;
    lengths[i] = e.length;
  }

  return {
    nodeCount,
    edgeCount: edges.length,
    offsets,
    targets,
    times,
    lengths,
    xs: Float64Array.from(xs),
    ys: Float64Array.from(ys),
    maxSpeedMps: maxSpeed > 0 ? maxSpeed : 1,
  };
}

/** Cari laluan terpantas (masa) antara dua nod. Pulangkan null jika tiada laluan. */
export function findRoute(
  graph: RouteGraph,
  start: number,
  goal: number,
  opts: RouteOptions = {},
): RouteResult | null {
  const { nodeCount, offsets, targets, times, lengths, xs, ys } = graph;

  if (!Number.isInteger(start) || start < 0 || start >= nodeCount) {
    throw new RangeError(`start tidak sah: ${start}`);
  }
  if (!Number.isInteger(goal) || goal < 0 || goal >= nodeCount) {
    throw new RangeError(`goal tidak sah: ${goal}`);
  }

  if (start === goal) return { nodes: [start], distance: 0, time: 0 };

  const maxSpeed = opts.maxSpeedMps ?? graph.maxSpeedMps;
  if (!(maxSpeed > 0) || maxSpeed < graph.maxSpeedMps) {
    throw new RangeError('maxSpeedMps mesti >= graph.maxSpeedMps');
  }

  const gScore = new Float64Array(nodeCount).fill(Infinity);
  const cameFrom = new Int32Array(nodeCount).fill(-1);
  const cameEdge = new Int32Array(nodeCount).fill(-1);
  const closed = new Uint8Array(nodeCount);
  const heap = new MinHeap();

  const h = (n: number) => Math.hypot(xs[n] - xs[goal], ys[n] - ys[goal]) / maxSpeed;

  gScore[start] = 0;
  heap.push(start, h(start));

  while (heap.size > 0) {
    const current = heap.pop();
    if (closed[current]) continue;
    if (current === goal) break;
    closed[current] = 1;

    const base = gScore[current];
    for (let i = offsets[current]; i < offsets[current + 1]; i++) {
      const next = targets[i];
      if (closed[next]) continue;
      const tentative = base + times[i];
      if (tentative < gScore[next]) {
        gScore[next] = tentative;
        cameFrom[next] = current;
        cameEdge[next] = i;
        heap.push(next, tentative + h(next));
      }
    }
  }

  if (cameEdge[goal] === -1) return null;

  const nodes: number[] = [];
  let time = 0;
  let distance = 0;
  let n = goal;
  while (n !== -1) {
    nodes.push(n);
    const e = cameEdge[n];
    if (e !== -1) {
      time += times[e];
      distance += lengths[e];
    }
    n = cameFrom[n];
  }
  nodes.reverse();

  return { nodes, distance, time };
}

/** Nod terdekat secara linear. Sementara — ganti dengan R-Tree bila graph besar. */
export function nearestNode(graph: RouteGraph, x: number, y: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < graph.nodeCount; i++) {
    const dx = graph.xs[i] - x;
    const dy = graph.ys[i] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Min-heap binari untuk A*. Lazy deletion: push semula bila gScore menurun. */
class MinHeap {
  private ids = new Int32Array(64);
  private keys = new Float64Array(64);
  size = 0;

  push(id: number, key: number) {
    if (this.size === this.ids.length) this.grow();
    let i = this.size++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.keys[parent] <= key) break;
      this.ids[i] = this.ids[parent];
      this.keys[i] = this.keys[parent];
      i = parent;
    }
    this.ids[i] = id;
    this.keys[i] = key;
  }

  pop(): number {
    if (this.size === 0) throw new Error('heap kosong');
    const top = this.ids[0];
    this.size--;

    if (this.size > 0) {
      const lastId = this.ids[this.size];
      const lastKey = this.keys[this.size];
      let i = 0;

      for (;;) {
        let child = 2 * i + 1;
        if (child >= this.size) break;
        if (child + 1 < this.size && this.keys[child + 1] < this.keys[child]) child++;
        if (this.keys[child] >= lastKey) break;
        this.ids[i] = this.ids[child];
        this.keys[i] = this.keys[child];
        i = child;
      }

      this.ids[i] = lastId;
      this.keys[i] = lastKey;
    }

    return top;
  }

  private grow() {
    const ids = new Int32Array(this.ids.length * 2);
    const keys = new Float64Array(this.keys.length * 2);
    ids.set(this.ids);
    keys.set(this.keys);
    this.ids = ids;
    this.keys = keys;
  }
}
