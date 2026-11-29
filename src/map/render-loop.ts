import type { Map as MlMap } from 'maplibre-gl';
import { DEG, EARTH_R, lerpAngle } from '../core/geo';
import { DriveCamera, paddingTop } from './camera';
import { S } from '../workers/protocol';
import type { NavClient } from '../nav/client';

const damp = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
const M_PER_DEG = EARTH_R * DEG;

/** Satu gelung rAF: ekstrapolasi dari keadaan terakhir + redaman eksponen. Tiada alokasi per bingkai. */
export function startRenderLoop(map: MlMap, nav: NavClient, container: HTMLElement) {
  const disp = new Float64Array(3); // lon, lat, bearing
  const cam = new DriveCamera();
  let first = true;
  let last = performance.now();
  let tick = 0;
  let padTop = paddingTop(container.clientHeight);
  new ResizeObserver(() => (padTop = paddingTop(container.clientHeight))).observe(container);

  function frame(now: number) {
    requestAnimationFrame(frame);
    if (document.hidden || !nav.hasState) {
      last = now;
      return;
    }
    const st = nav.state;
    const speed = st[S.SPEED];
    // Adaptif: ~30 fps bila berhenti
    if (speed < 0.5 && (tick++ & 1) === 1) return;

    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const age = Math.min(1.5, (now - nav.stateTs) / 1000);
    const b = st[S.BEARING] * DEG;
    const lat = st[S.LAT];
    const tLon = st[S.LON] + (speed * Math.sin(b) * age) / (M_PER_DEG * Math.cos(lat * DEG));
    const tLat = lat + (speed * Math.cos(b) * age) / M_PER_DEG;

    if (first) {
      disp[0] = tLon;
      disp[1] = tLat;
      disp[2] = st[S.BEARING];
      first = false;
    } else {
      const k = damp(dt, 0.18);
      disp[0] += (tLon - disp[0]) * k;
      disp[1] += (tLat - disp[1]) * k;
      disp[2] = lerpAngle(disp[2], st[S.BEARING], damp(dt, 0.35));
    }

    cam.update(dt, speed, st[S.TO_NEXT]);
    map.jumpTo({
      center: [disp[0], disp[1]],
      bearing: disp[2],
      zoom: cam.zoom,
      pitch: cam.pitch,
      padding: { top: padTop, bottom: 0, left: 0, right: 0 },
    });
  }
  requestAnimationFrame(frame);
}
