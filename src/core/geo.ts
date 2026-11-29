export const DEG = Math.PI / 180;
export const EARTH_R = 6371008.8;

/** Bingkai tempatan (meter): x = timur, y = utara, berpusat pada satu titik. Tepat untuk koridor < ~100 km. */
export class LocalFrame {
  readonly kx: number;
  readonly ky: number;
  constructor(readonly lon0: number, readonly lat0: number) {
    this.ky = EARTH_R * DEG;
    this.kx = this.ky * Math.cos(lat0 * DEG);
  }
  toXY(lon: number, lat: number): [number, number] {
    return [(lon - this.lon0) * this.kx, (lat - this.lat0) * this.ky];
  }
  toLonLat(x: number, y: number): [number, number] {
    return [this.lon0 + x / this.kx, this.lat0 + y / this.ky];
  }
}

export const normDeg = (a: number) => ((a % 360) + 360) % 360;
/** Beza bertanda terpendek dari a ke b (darjah, -180..180). */
export const angleDiff = (a: number, b: number) => ((b - a + 540) % 360) - 180;
export const lerpAngle = (a: number, b: number, t: number) => normDeg(a + angleDiff(a, b) * t);
/** 0° = utara, ikut jam. */
export const bearingXY = (dx: number, dy: number) => normDeg(Math.atan2(dx, dy) / DEG);

export function haversine(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * DEG;
  const dLon = (lon2 - lon1) * DEG;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}
