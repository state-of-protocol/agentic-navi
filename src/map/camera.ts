/** Fokus kenderaan pada 72% paksi-Y. Anak panah ialah elemen CSS tetap pada titik ini. */
export const FOCUS_Y = 0.72;

const damp = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

/** Zum & condong dinamik ikut kelajuan dan jarak ke simpang, dengan redaman (tiada lompatan). */
export class DriveCamera {
  zoom = 17;
  pitch = 50;

  update(dt: number, speedMps: number, toNextM: number) {
    const v = Math.min(speedMps / 30, 1);
    let tz = 17.3 - 2.6 * v;
    let tp = 45 + 15 * v;
    if (toNextM > 0 && toNextM < 250) {
      const near = 1 - toNextM / 250;
      tz += 0.7 * near;
      tp -= 8 * near;
    }
    const k = damp(dt, 0.9);
    this.zoom += (tz - this.zoom) * k;
    this.pitch += (tp - this.pitch) * k;
  }
}

/** padding.top supaya pusat kawasan tersedia jatuh pada FOCUS_Y. */
export const paddingTop = (heightPx: number) => Math.round((2 * FOCUS_Y - 1) * heightPx);
