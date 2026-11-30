import { Map as MlMap, addProtocol, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PMTiles, Protocol } from 'pmtiles';
import './styles.css';

import { Settings } from './core/settings';
import { ToolRegistry } from './core/tools';
import { demoRoute, DEMO_ORIGIN } from './core/demo-route';
import type { AppContext } from './core/types';
import { NavClient } from './nav/client';
import { Driver, type DriveMode } from './gps/driver';
import { buildStyle } from './map/style';
import { OpfsSource } from './map/pmtiles-opfs';
import { FOCUS_Y } from './map/camera';
import { startRenderLoop } from './map/render-loop';
import { openRegion, listRegions } from './storage/opfs';
import { h } from './ui/dom';
import { createHud, ICONS } from './ui/hud';
import { openSettings } from './ui/settings-sheet';
import { loadPlugins } from './plugins/loader';
import { S, STATUS } from './workers/protocol';

async function resolveTiles(protocol: Protocol, settings: Settings): Promise<string | null> {
  const id = settings.get<string | null>('region.active', null);
  if (id) {
    const file = await openRegion(id);
    if (file) {
      const key = `opfs-${id}`;
      protocol.add(new PMTiles(new OpfsSource(file, key)));
      return `pmtiles://${key}`;
    }
  }
  // Pembangunan: letak public/regions/roads.pmtiles
  try {
    const url = new URL('./regions/roads.pmtiles', location.href).href;
    const r = await fetch(url, { method: 'HEAD' });
    if (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')) {
      protocol.add(new PMTiles(url));
      return `pmtiles://${url}`;
    }
  } catch {
    /* tiada fail dev */
  }
  return null;
}

async function boot() {
  const settings = new Settings();
  document.documentElement.style.setProperty('--focus-y', `${FOCUS_Y * 100}%`);

  const protocol = new Protocol();
  addProtocol('pmtiles', protocol.tile);
  const sourceUrl = await resolveTiles(protocol, settings);

  const map = new MlMap({
    container: 'map',
    style: buildStyle(sourceUrl),
    center: [DEMO_ORIGIN.lon, DEMO_ORIGIN.lat],
    zoom: 16,
    interactive: false,
    maxPitch: 70,
    fadeDuration: 0,
    attributionControl: { compact: true },
  });
  await new Promise<void>((res) => map.once('load', () => res()));

  const nav = new NavClient();
  const driver = new Driver(nav);
  driver.simSpeed = settings.get('simSpeed', 16);
  const hud = createHud(document.getElementById('hud')!);
  driver.onError = (m) => hud.toast(m);
  driver.onGpsState = (state, msg) =>
    hud.setGpsState(state === 'ok' ? null : (msg ?? (state === 'waiting' ? 'Menunggu isyarat GPS…' : null)));
  const tools = new ToolRegistry();
  const app: AppContext = { map, nav, hud, settings, tools, driver };

  /* --- Laluan & mod --- */
  const demo = demoRoute();
  const setRouteLine = (coords: [number, number][] | null) =>
    (map.getSource('route') as GeoJSONSource).setData(
      coords
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }
        : { type: 'FeatureCollection', features: [] },
    );

  const mode = settings.get<DriveMode>('mode', 'sim');
  driver.setSimRoute(demo);
  nav.setRoute(mode === 'sim' ? demo : null);
  setRouteLine(mode === 'sim' ? demo : null);
  driver.start(mode);
  if (!sourceUrl) {
    hud.toast('Tiada data peta. Buka Tetapan - Peta offline - Muat turun region.');
    const empty = h('div', { class: 'map-empty', role: 'status' },
      h('p', {}, 'Peta offline belum dimuat turun.'),
      h('p', { class: 'muted' }, 'Muat turun region Lembah Klang (14.5 MB) untuk lihat jalan tanpa Internet.'),
      h('button', {
        type: 'button', class: 'primary',
        onclick: () => openSettings(app, () => location.reload()),
      }, 'Buka Tetapan'),
    );
    document.getElementById('hud')!.append(empty);
  }

  startRenderLoop(map, nav, document.getElementById('map')!);

  /* HUD: teks dikemas kini 4×/saat, bukan 60 fps */
  setInterval(() => {
    if (!nav.hasState) return;
    const st = nav.state;
    const free = st[S.STATUS] === STATUS.FREE;
    hud.setSpeed(st[S.SPEED] * 3.6);
    hud.setBanner(st[S.NEXT_KIND], st[S.TO_NEXT], !free);
    hud.setTrip(st[S.REMAINING], st[S.REMAINING] / Math.max(st[S.SPEED], 8) / 60, !free);
    hud.setStatus(st[S.STATUS]);
  }, 250);

  hud.addDockButton('Tetapan', ICONS.gear, () => openSettings(app, () => location.reload()));

  /* --- Alat teras untuk agen (plugin lain boleh tambah) --- */
  tools.register({
    name: 'get_nav_status',
    description: 'Dapatkan keadaan navigasi semasa: kelajuan, baki jarak, manuver seterusnya, status GPS dan koordinat.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    run: () => {
      if (!nav.hasState) return { ready: false };
      const st = nav.state;
      const kinds = ['none', 'left', 'right', 'arrive'];
      return {
        ready: true,
        mode: driver.mode,
        speed_kmh: Math.round(st[S.SPEED] * 3.6),
        has_route: st[S.STATUS] !== STATUS.FREE,
        remaining_m: Math.round(st[S.REMAINING]),
        next_maneuver: { kind: kinds[st[S.NEXT_KIND]] ?? 'none', distance_m: Math.round(st[S.TO_NEXT]) },
        gps_status: ['ok', 'dead_reckoning', 'off_route', 'free'][st[S.STATUS]],
        position: { lat: +st[S.LAT].toFixed(5), lon: +st[S.LON].toFixed(5) },
      };
    },
  });
  tools.register({
    name: 'list_regions',
    description: 'Senarai region peta offline yang telah dimuat turun/diimport dan yang sedang aktif.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    run: async () => ({ active: settings.get('region.active', null), regions: await listRegions() }),
  });
  tools.register({
    name: 'set_simulation_speed',
    description: 'Tukar kelajuan simulasi pemanduan (km/j, 18–126). Hanya berkesan dalam mod simulasi.',
    parameters: {
      type: 'object',
      properties: { kmh: { type: 'number', minimum: 18, maximum: 126 } },
      required: ['kmh'],
      additionalProperties: false,
    },
    run: (a) => {
      if (driver.mode !== 'sim') return { ok: false, reason: 'Bukan mod simulasi' };
      const kmh = Math.min(126, Math.max(18, Number(a.kmh)));
      driver.simSpeed = kmh / 3.6;
      settings.set('simSpeed', driver.simSpeed);
      return { ok: true, kmh };
    },
  });

  await loadPlugins(app);

  if (import.meta.env.DEV) (window as unknown as { __navi: AppContext }).__navi = app;
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  }
}

boot().catch((e) => {
  console.error(e);
  document.body.append(Object.assign(document.createElement('pre'), { textContent: `Gagal bermula: ${e?.message ?? e}` }));
});
