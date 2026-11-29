import { DEG, bearingXY } from './geo';

/** Penapis Kalman halaju-malar satu paksi: keadaan [kedudukan, halaju]. */
class Axis {
  p = 0;
  v = 0;
  p00 = 100;
  p01 = 0;
  p10 = 0;
  p11 = 25;

  predict(dt: number, qa: number) {
    this.p += this.v * dt;
    const { p00, p01, p10, p11 } = this;
    this.p00 = p00 + dt * (p10 + p01) + dt * dt * p11 + (qa * dt ** 4) / 4;
    this.p01 = p01 + dt * p11 + (qa * dt ** 3) / 2;
    this.p10 = p10 + dt * p11 + (qa * dt ** 3) / 2;
    this.p11 = p11 + qa * dt * dt;
  }

  update(z: number, r: number) {
    const s = this.p00 + r;
    const k0 = this.p00 / s;
    const k1 = this.p10 / s;
    const y = z - this.p;
    this.p += k0 * y;
    this.v += k1 * y;
    const { p00, p01 } = this;
    this.p00 = (1 - k0) * p00;
    this.p01 = (1 - k0) * p01;
    this.p10 = this.p10 - k1 * p00;
    this.p11 = this.p11 - k1 * p01;
  }
}

/** Kalman 2D (meter) — dua paksi bebas, kos CPU boleh diabaikan. */
export class Kalman2D {
  private ax = new Axis();
  private ay = new Axis();
  ready = false;
  /** sigma pecutan (m/s²) — makin besar makin cepat ikut ukuran. */
  accelSigma = 2;

  init(x: number, y: number) {
    this.ax = new Axis();
    this.ay = new Axis();
    this.ax.p = x;
    this.ay.p = y;
    this.ready = true;
  }

  step(dt: number, zx: number, zy: number, accuracy: number) {
    const qa = this.accelSigma ** 2;
    const r = Math.max(accuracy, 3) ** 2;
    this.ax.predict(dt, qa);
    this.ay.predict(dt, qa);
    this.ax.update(zx, r);
    this.ay.update(zy, r);
  }

  /** Campur halaju/arah yang dilaporkan GPS (Doppler biasanya lebih tepat daripada beza kedudukan). */
  nudgeVelocity(speed: number, headingDeg: number, alpha: number) {
    const vx = speed * Math.sin(headingDeg * DEG);
    const vy = speed * Math.cos(headingDeg * DEG);
    this.ax.v += (vx - this.ax.v) * alpha;
    this.ay.v += (vy - this.ay.v) * alpha;
  }

  get x() { return this.ax.p; }
  get y() { return this.ay.p; }
  get vx() { return this.ax.v; }
  get vy() { return this.ay.v; }
  get speed() { return Math.hypot(this.ax.v, this.ay.v); }
  get heading() { return bearingXY(this.ax.v, this.ay.v); }
}
