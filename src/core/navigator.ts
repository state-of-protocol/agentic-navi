import { LocalFrame } from './geo';
import { Kalman2D } from './kalman2d';
import { Route, type Snap } from './snap';
import { buildManeuvers, type Maneuver } from './instructions';
import { KIND, STATUS, type Fix } from '../workers/protocol';

export const OFF_ROUTE_M = 35;
export const RELOCATE_M = 25;
export const JUMP_RESET_M = 150;
export const DR_AFTER_MS = 2500;
export const DR_MAX_MS = 30_000;
export const DR_TICK_MS = 500;

export interface NavState {
  lon: number;
  lat: number;
  bearing: number;
  speed: number;
  toNext: number;
  nextKind: number;
  status: number;
  remaining: number;
  seg: number;
  along: number;
}

export interface RouteInfo {
  length: number;
  maneuvers: number;
}

export interface NavigatorOptions {
  /** Sumber masa dinding untuk DR (ms). Lalai performance.now. */
  now?: () => number;
  onState: (s: NavState) => void;
  onRoute: (r: RouteInfo) => void;
}

/**
 * Enjin navigasi tulen: tiada worker, tiada postMessage.
 * Semua input melalui setRoute/fix/drTick; semua output melalui callback.
 * Ini membolehkan replay deterministik dan ujian ketepatan.
 */
export class Navigator {
  private frame: LocalFrame | null = null;
  private route: Route | null = null;
  private mans: Maneuver[] = [];
  private kf = new Kalman2D();
  private hint = 0;
  private offCount = 0;
  private lastTs = 0;
  private lastFixWall = 0;
  private lastDrWall = 0;
  private along = 0;
  private speed = 0;
  private bearing = 0;
  private now: () => number;

  constructor(private opts: NavigatorOptions) {
    this.now = opts.now ?? (() => performance.now());
  }

  setRoute(coords: [number, number][] | null) {
    this.reset();
    if (!coords || coords.length < 2) {
      this.route = null;
      this.mans = [];
      this.frame = null;
      this.opts.onRoute({ length: 0, maneuvers: 0 });
      return;
    }
    const f = new LocalFrame(coords[0][0], coords[0][1]);
    this.frame = f;
    this.route = new Route(coords.map(([lon, lat]) => f.toXY(lon, lat)));
    this.mans = buildManeuvers(this.route);
    this.opts.onRoute({ length: this.route.length, maneuvers: this.mans.length });
  }

  private reset() {
    this.kf.ready = false;
    this.hint = 0;
    this.offCount = 0;
    this.lastTs = 0;
    this.along = 0;
    this.speed = 0;
  }

  private emit(x: number, y: number, brg: number, status: number, alongM: number, seg: number) {
    const f = this.frame;
    if (!f) return;

    const [lon, lat] = f.toLonLat(x, y);
    const out: NavState = {
      lon,
      lat,
      bearing: brg,
      speed: this.speed,
      toNext: 0,
      nextKind: KIND.NONE,
      status,
      remaining: 0,
      seg,
      along: alongM,
    };

    if (this.route && status !== STATUS.FREE) {
      const m = this.mans.find((mm) => mm.along >= alongM - 8);
      out.toNext = m ? Math.max(0, m.along - alongM) : 0;
      out.nextKind = m ? m.kind : KIND.NONE;
      out.remaining = Math.max(0, this.route.length - alongM);
    }

    this.opts.onState(out);
  }

  fix(f: Fix) {
    if (!this.frame) this.frame = new LocalFrame(f.lon, f.lat);
    const [mx, my] = this.frame.toXY(f.lon, f.lat);
    const dt = this.lastTs ? Math.min(5, Math.max(0.05, (f.ts - this.lastTs) / 1000)) : 0;
    this.lastTs = f.ts;
    this.lastFixWall = this.now();

    if (!this.kf.ready || Math.hypot(mx - this.kf.x, my - this.kf.y) > JUMP_RESET_M) this.kf.init(mx, my);
    else this.kf.step(dt, mx, my, f.acc);
    if (f.speed != null && f.heading != null && f.speed > 1.5) this.kf.nudgeVelocity(f.speed, f.heading, 0.3);
    this.speed = f.speed != null && f.speed >= 0 ? 0.5 * this.kf.speed + 0.5 * f.speed : this.kf.speed;

    if (!this.route) {
      if (this.speed > 2) this.bearing = this.kf.heading;
      this.emit(this.kf.x, this.kf.y, this.bearing, STATUS.FREE, 0, 0);
      return;
    }

    let s: Snap = this.route.snapNear(this.kf.x, this.kf.y, this.hint);
    if (s.dist > OFF_ROUTE_M) {
      this.offCount++;
      if (this.offCount >= 3) {
        const g = this.route.snapGlobal(this.kf.x, this.kf.y);
        if (g.dist <= RELOCATE_M) {
          s = g;
          this.hint = g.seg;
          this.offCount = 0;
        }
      }
    } else {
      this.offCount = 0;
      this.hint = s.seg;
    }

    this.along = s.along;
    if (this.offCount >= 3) {
      if (this.speed > 2) this.bearing = this.kf.heading;
      this.emit(this.kf.x, this.kf.y, this.bearing, STATUS.OFF_ROUTE, this.along, s.seg);
    } else {
      this.bearing = s.bearing;
      const onRoute = s.dist <= OFF_ROUTE_M;
      this.emit(onRoute ? s.x : this.kf.x, onRoute ? s.y : this.kf.y, this.bearing, STATUS.GPS, this.along, s.seg);
    }
  }

  /** Dead reckoning bila GPS senyap. Dipanggil oleh pengawal masa jelas. */
  drTick() {
    if (!this.route || !this.kf.ready || !this.frame) return;
    const now = this.now();
    const stale = now - this.lastFixWall;
    if (stale < DR_AFTER_MS || stale > DR_MAX_MS || this.speed < 1.5 || this.offCount >= 3) {
      this.lastDrWall = now;
      return;
    }
    const dt = (now - (this.lastDrWall || now)) / 1000;
    this.lastDrWall = now;
    this.along = Math.min(this.route.length, this.along + this.speed * dt);
    const p = this.route.pointAt(this.along);
    this.hint = p.seg;
    this.emit(p.x, p.y, p.bearing, STATUS.DEAD_RECKONING, this.along, p.seg);
  }
}

