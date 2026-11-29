import { LocalFrame } from '../core/geo';
import { Route } from '../core/snap';
import type { NavClient } from '../nav/client';

export type DriveMode = 'sim' | 'gps';

function gauss() {
  // Box–Muller
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

/** Sumber fix: simulasi (laluan demo + hingar GPS) atau GPS sebenar + Wake Lock. */
export class Driver {
  mode: DriveMode = 'sim';
  simSpeed = 16; // m/s ≈ 58 km/j
  private timer = 0;
  private watchId = -1;
  private along = 0;
  private wake: WakeLockSentinel | null = null;
  private sim: { route: Route; frame: LocalFrame } | null = null;
  onError: (msg: string) => void = () => {};

  constructor(private nav: NavClient) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.mode === 'gps' && this.watchId >= 0) void this.lockScreen();
    });
  }

  setSimRoute(coords: [number, number][]) {
    const frame = new LocalFrame(coords[0][0], coords[0][1]);
    this.sim = { frame, route: new Route(coords.map(([lo, la]) => frame.toXY(lo, la))) };
  }

  start(mode: DriveMode) {
    this.stop();
    this.mode = mode;
    if (mode === 'sim') this.startSim();
    else this.startGps();
  }

  stop() {
    clearInterval(this.timer);
    if (this.watchId >= 0) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = -1;
    void this.wake?.release().catch(() => {});
    this.wake = null;
  }

  private startSim() {
    if (!this.sim) return;
    const { route, frame } = this.sim;
    this.along = 0;
    this.timer = window.setInterval(() => {
      this.along += this.simSpeed;
      if (this.along >= route.length) this.along = 0;
      const p = route.pointAt(this.along);
      const [lon, lat] = frame.toLonLat(p.x + gauss() * 3.5, p.y + gauss() * 3.5);
      this.nav.fix({
        lon, lat, acc: 6,
        speed: Math.max(0, this.simSpeed + gauss() * 0.4),
        heading: (p.bearing + gauss() * 3 + 360) % 360,
        ts: Date.now(),
      });
    }, 1000);
  }

  private startGps() {
    if (!('geolocation' in navigator)) {
      this.onError('Peranti ini tiada GPS.');
      return;
    }
    this.watchId = navigator.geolocation.watchPosition(
      (pos) =>
        this.nav.fix({
          lon: pos.coords.longitude,
          lat: pos.coords.latitude,
          acc: pos.coords.accuracy,
          speed: pos.coords.speed,
          heading: pos.coords.heading,
          ts: pos.timestamp,
        }),
      (err) => this.onError(err.code === err.PERMISSION_DENIED ? 'Kebenaran lokasi ditolak.' : 'Isyarat GPS tidak tersedia.'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 },
    );
    void this.lockScreen();
  }

  private async lockScreen() {
    try {
      this.wake = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      /* tidak disokong / ditolak */
    }
  }
}
