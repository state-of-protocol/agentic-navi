import { bearingXY } from './geo';

export interface Snap {
  x: number;
  y: number;
  seg: number;
  /** jarak sepanjang laluan (m) */
  along: number;
  /** jarak serenjang dari laluan (m) */
  dist: number;
  bearing: number;
}

/** Laluan polyline dalam meter. Snap tetingkap = O(1) bagi setiap fix. */
export class Route {
  readonly n: number;
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly cum: Float64Array;
  private readonly brg: Float64Array;

  constructor(xy: [number, number][]) {
    if (xy.length < 2) throw new Error('Laluan perlu sekurang-kurangnya 2 titik');
    this.n = xy.length;
    this.xs = new Float64Array(this.n);
    this.ys = new Float64Array(this.n);
    this.cum = new Float64Array(this.n);
    this.brg = new Float64Array(this.n - 1);
    xy.forEach(([x, y], i) => {
      this.xs[i] = x;
      this.ys[i] = y;
    });
    for (let i = 0; i < this.n - 1; i++) {
      const dx = this.xs[i + 1] - this.xs[i];
      const dy = this.ys[i + 1] - this.ys[i];
      this.cum[i + 1] = this.cum[i] + Math.hypot(dx, dy);
      this.brg[i] = dx === 0 && dy === 0 && i > 0 ? this.brg[i - 1] : bearingXY(dx, dy);
    }
  }

  get length() {
    return this.cum[this.n - 1];
  }

  project(seg: number, px: number, py: number): Snap {
    const x1 = this.xs[seg];
    const y1 = this.ys[seg];
    const dx = this.xs[seg + 1] - x1;
    const dy = this.ys[seg + 1] - y1;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
    t = Math.min(1, Math.max(0, t));
    const x = x1 + t * dx;
    const y = y1 + t * dy;
    return {
      x,
      y,
      seg,
      along: this.cum[seg] + t * Math.sqrt(l2),
      dist: Math.hypot(px - x, py - y),
      bearing: this.brg[seg],
    };
  }

  /** Cari hanya dalam tetingkap [hint-back, hint+ahead] — kos tetap. */
  snapNear(px: number, py: number, hint: number, back = 1, ahead = 3): Snap {
    const lo = Math.max(0, hint - back);
    const hi = Math.min(this.n - 2, hint + ahead);
    let best = this.project(lo, px, py);
    for (let i = lo + 1; i <= hi; i++) {
      const s = this.project(i, px, py);
      if (s.dist < best.dist) best = s;
    }
    return best;
  }

  /** Imbasan penuh O(n) — hanya bila hilang laluan. */
  snapGlobal(px: number, py: number): Snap {
    let best = this.project(0, px, py);
    for (let i = 1; i < this.n - 1; i++) {
      const s = this.project(i, px, py);
      if (s.dist < best.dist) best = s;
    }
    return best;
  }

  segAt(along: number): number {
    let lo = 0;
    let hi = this.n - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.cum[mid] <= along) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  pointAt(along: number): { x: number; y: number; seg: number; bearing: number; along: number } {
    const a = Math.min(this.length, Math.max(0, along));
    const seg = this.segAt(a);
    const l = this.cum[seg + 1] - this.cum[seg];
    const t = l > 0 ? (a - this.cum[seg]) / l : 0;
    return {
      x: this.xs[seg] + t * (this.xs[seg + 1] - this.xs[seg]),
      y: this.ys[seg] + t * (this.ys[seg + 1] - this.ys[seg]),
      seg,
      bearing: this.brg[seg],
      along: a,
    };
  }
}
