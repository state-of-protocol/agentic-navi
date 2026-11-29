import { LocalFrame } from '../core/geo';
import { Kalman2D } from '../core/kalman2d';
import { Route, type Snap } from '../core/snap';
import { buildManeuvers, type Maneuver } from '../core/instructions';
import { S, STATUS, KIND, type ToWorker, type FromWorker, type Fix } from './protocol';

const OFF_ROUTE_M = 35;
const RELOCATE_M = 25;
const JUMP_RESET_M = 150;
const DR_AFTER_MS = 2500;
const DR_MAX_MS = 30000;

const ctx = self as unknown as {
  postMessage(m: FromWorker, t?: Transferable[]): void;
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
};

let frame: LocalFrame | null = null;
let route: Route | null = null;
let mans: Maneuver[] = [];
const kf = new Kalman2D();
let hint = 0;
let offCount = 0;
let lastTs = 0;
let lastFixWall = 0;
let lastDrWall = 0;
let along = 0;
let speed = 0;
let bearing = 0;

function reset() {
  kf.ready = false;
  hint = 0;
  offCount = 0;
  lastTs = 0;
  along = 0;
  speed = 0;
}

function setRoute(coords: [number, number][] | null) {
  reset();
  if (!coords || coords.length < 2) {
    route = null;
    mans = [];
    frame = null;
    ctx.postMessage({ type: 'route-info', length: 0, maneuvers: 0 });
    return;
  }
  const f = new LocalFrame(coords[0][0], coords[0][1]);
  frame = f;
  route = new Route(coords.map(([lon, lat]) => f.toXY(lon, lat)));
  mans = buildManeuvers(route);
  ctx.postMessage({ type: 'route-info', length: route.length, maneuvers: mans.length });
}

function emit(x: number, y: number, brg: number, status: number, alongM: number, seg: number) {
  if (!frame) return;
  const out = new Float64Array(S.SIZE);
  const [lon, lat] = frame.toLonLat(x, y);
  out[S.LON] = lon;
  out[S.LAT] = lat;
  out[S.BEARING] = brg;
  out[S.SPEED] = speed;
  out[S.STATUS] = status;
  out[S.SEG] = seg;
  out[S.ALONG] = alongM;
  if (route && status !== STATUS.FREE) {
    const m = mans.find((mm) => mm.along >= alongM - 8);
    out[S.TO_NEXT] = m ? Math.max(0, m.along - alongM) : 0;
    out[S.NEXT_KIND] = m ? m.kind : KIND.NONE;
    out[S.REMAINING] = Math.max(0, route.length - alongM);
  }
  ctx.postMessage({ type: 'state', buf: out }, [out.buffer]);
}

function onFix(f: Fix) {
  if (!frame) frame = new LocalFrame(f.lon, f.lat);
  const [mx, my] = frame.toXY(f.lon, f.lat);
  const dt = lastTs ? Math.min(5, Math.max(0.05, (f.ts - lastTs) / 1000)) : 0;
  lastTs = f.ts;
  lastFixWall = performance.now();

  if (!kf.ready || Math.hypot(mx - kf.x, my - kf.y) > JUMP_RESET_M) kf.init(mx, my);
  else kf.step(dt, mx, my, f.acc);
  if (f.speed != null && f.heading != null && f.speed > 1.5) kf.nudgeVelocity(f.speed, f.heading, 0.3);
  speed = f.speed != null && f.speed >= 0 ? 0.5 * kf.speed + 0.5 * f.speed : kf.speed;

  if (!route) {
    if (speed > 2) bearing = kf.heading;
    emit(kf.x, kf.y, bearing, STATUS.FREE, 0, 0);
    return;
  }

  let s: Snap = route.snapNear(kf.x, kf.y, hint);
  if (s.dist > OFF_ROUTE_M) {
    offCount++;
    if (offCount >= 3) {
      const g = route.snapGlobal(kf.x, kf.y);
      if (g.dist <= RELOCATE_M) {
        s = g;
        hint = g.seg;
        offCount = 0;
      }
    }
  } else {
    offCount = 0;
    hint = s.seg;
  }

  along = s.along;
  if (offCount >= 3) {
    if (speed > 2) bearing = kf.heading;
    emit(kf.x, kf.y, bearing, STATUS.OFF_ROUTE, along, s.seg);
  } else {
    bearing = s.bearing;
    const onRoute = s.dist <= OFF_ROUTE_M;
    emit(onRoute ? s.x : kf.x, onRoute ? s.y : kf.y, bearing, STATUS.GPS, along, s.seg);
  }
}

/** Dead reckoning sepanjang laluan bila GPS senyap (terowong, bawah jejantas). */
setInterval(() => {
  if (!route || !kf.ready || !frame) return;
  const now = performance.now();
  const stale = now - lastFixWall;
  if (stale < DR_AFTER_MS || stale > DR_MAX_MS || speed < 1.5 || offCount >= 3) {
    lastDrWall = now;
    return;
  }
  const dt = (now - (lastDrWall || now)) / 1000;
  lastDrWall = now;
  along = Math.min(route.length, along + speed * dt);
  const p = route.pointAt(along);
  hint = p.seg;
  emit(p.x, p.y, p.bearing, STATUS.DEAD_RECKONING, along, p.seg);
}, 500);

ctx.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'route') setRoute(m.coords);
  else if (m.type === 'fix') onFix(m.fix);
};
