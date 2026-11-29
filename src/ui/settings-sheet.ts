import { h } from './dom';
import type { AppContext } from '../core/types';
import type { DriveMode } from '../gps/driver';
import { GPS_HELP, gpsPermissionState, gpsProbe } from '../gps/permission';
import { loadManifest, type RegionManifestEntry } from '../regions/manifest';
import { deleteRegion, downloadRegion, importRegion, listRegions, opfsSupported, slugId } from '../storage/opfs';

const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;

export function openSettings(app: AppContext, onReload: () => void) {
  const body = h('div', { class: 'form' });

  /* --- GPS: diagnostik + kebenaran --- */
  const gpsOut = h('p', { class: 'muted' }, '');
  const gpsHelp = h('p', { class: 'muted', hidden: true }, GPS_HELP);
  const gpsTest = h('button', {
    type: 'button',
    onclick: async (e: Event) => {
      const btn = e.currentTarget as HTMLButtonElement;
      btn.disabled = true;
      gpsOut.textContent = 'Mendapatkan isyarat GPS…';
      gpsHelp.hidden = true;
      const r = await gpsProbe();
      btn.disabled = false;
      if (r.ok) {
        gpsOut.textContent = `GPS ok · ${r.lat.toFixed(5)}, ${r.lon.toFixed(5)} · ±${Math.round(r.acc)} m`;
      } else {
        gpsOut.textContent = r.message;
        gpsHelp.hidden = r.reason !== 'denied';
        app.hud.toast(r.message);
      }
    },
  }, 'Uji GPS');

  void gpsPermissionState().then((s) => {
    if (s === 'denied') {
      gpsOut.textContent = 'Kebenaran lokasi disekat untuk laman ini.';
      gpsHelp.hidden = false;
    } else if (s === 'granted') {
      gpsOut.textContent = 'Kebenaran lokasi telah diberi.';
    } else if (s === 'prompt') {
      gpsOut.textContent = 'Kebenaran lokasi belum diberi — tekan Uji GPS.';
    }
  });

  /* --- Mod pemanduan --- */
  const mode = h('select', {
    onchange: async (e: Event) => {
      const sel = e.target as HTMLSelectElement;
      const m = sel.value as DriveMode;

      if (m === 'gps') {
        sel.disabled = true;
        gpsOut.textContent = 'Meminta kebenaran lokasi…';
        gpsHelp.hidden = true;
        const probe = await gpsProbe();
        sel.disabled = false;

        if (!probe.ok && (!window.isSecureContext || probe.reason === 'denied')) {
          sel.value = app.driver.mode;
          gpsOut.textContent = probe.message;
          gpsHelp.hidden = probe.reason !== 'denied';
          app.hud.toast(probe.message);
          return;
        }

        gpsOut.textContent = probe.ok
          ? `GPS ok · ±${Math.round(probe.acc)} m`
          : `${probe.message} Mod GPS dimulakan, menunggu isyarat…`;
      }

      app.settings.set('mode', m);
      onReload();
    },
  },
    h('option', { value: 'sim', selected: app.driver.mode === 'sim' }, 'Simulasi (laluan demo)'),
    h('option', { value: 'gps', selected: app.driver.mode === 'gps' }, 'GPS sebenar (mod bebas)'));

  const speedOut = h('output', { class: 'num' }, `${Math.round(app.driver.simSpeed * 3.6)} km/j`);
  const speed = h('input', {
    type: 'range', min: 5, max: 35, step: 1, value: app.driver.simSpeed,
    oninput: (e: Event) => {
      const v = Number((e.target as HTMLInputElement).value);
      app.driver.simSpeed = v;
      app.settings.set('simSpeed', v);
      speedOut.textContent = `${Math.round(v * 3.6)} km/j`;
    },
  });

  body.append(
    h('label', {}, h('span', {}, 'Mod pemanduan'), mode),
    h('div', { class: 'row' }, gpsTest),
    gpsOut,
    gpsHelp,
    h('label', {}, h('span', {}, 'Kelajuan simulasi'), speed, speedOut),
  );

  /* --- Region --- */
  const list = h('ul', { class: 'regions' });
  const progress = h('progress', { hidden: true, max: 1, value: 0 });
  const active = app.settings.get<string | null>('region.active', null);
  let remote: RegionManifestEntry[] = [];
  let downloading = false;

  async function refresh() {
    const rs = await listRegions();
    const have = new Set(rs.map((r) => r.id));
    const available = remote.filter((r) => !have.has(r.id));
    const items: HTMLElement[] = [];

    for (const r of rs) {
      items.push(h('li', {},
        h('span', {}, `${r.id} · ${mb(r.bytes)}${r.id === active ? ' (aktif)' : ''}`),
        h('span', { class: 'row' },
          r.id !== active && h('button', {
            type: 'button',
            onclick: () => { app.settings.set('region.active', r.id); onReload(); },
          }, 'Guna'),
          h('button', {
            type: 'button', class: 'danger',
            onclick: async () => {
              if (!confirm(`Padam region ${r.id}?`)) return;
              await deleteRegion(r.id);
              if (r.id === active) app.settings.set('region.active', null);
              onReload();
            },
          }, 'Padam'))));
    }

    if (available.length) {
      items.push(h('li', { class: 'muted' }, 'Tersedia untuk dimuat turun'));
      for (const m of available) {
        items.push(h('li', {},
          h('span', {}, `${m.name}${m.bytes ? ` · ${mb(m.bytes)}` : ''}`),
          h('button', {
            type: 'button', class: 'primary',
            onclick: (e: Event) => {
              const btn = e.currentTarget as HTMLButtonElement;
              btn.disabled = true;
              void download(m).finally(() => { btn.disabled = false; });
            },
          }, 'Muat turun')));
      }
    }

    if (!items.length) {
      items.push(h('li', { class: 'muted' }, 'Belum ada region. Import fail .pmtiles atau tambah manifest.'));
    }

    list.replaceChildren(...items);
  }

  async function download(m: RegionManifestEntry) {
    if (downloading) return;
    downloading = true;
    progress.hidden = false;
    progress.max = 1;
    progress.value = 0;

    try {
      const bytes = await downloadRegion(m.id, m.url, (done, total) => {
        progress.value = total > 0 ? Math.min(1, done / total) : 0;
      });
      app.settings.set('region.active', m.id);
      app.hud.toast(`${m.name} dimuat turun (${mb(bytes)}). Memuat semula…`);
      onReload();
    } catch (e) {
      app.hud.toast(`Muat turun gagal: ${(e as Error).message}`);
    } finally {
      downloading = false;
      progress.hidden = true;
    }
  }

  const file = h('input', {
    type: 'file', accept: '.pmtiles', hidden: true,
    onchange: async (e: Event) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      const id = slugId(f.name);
      progress.hidden = false;
      try {
        await importRegion(id, f, (d, t) => (progress.value = d / t));
        app.settings.set('region.active', id);
        onReload();
      } catch (err) {
        progress.hidden = true;
        app.hud.toast(`Import gagal: ${(err as Error).message}`);
      }
    },
  });

  body.append(
    h('h3', {}, 'Peta offline'),
    ...(active ? [] : [h('p', { class: 'muted' }, 'Tiada region aktif — peta mungkin kosong walaupun GPS berfungsi.')]),
    opfsSupported() ? list : h('p', { class: 'muted' }, 'Pelayar ini tiada OPFS — peta offline tidak tersedia.'),
    progress,
    ...(opfsSupported() ? [h('button', { type: 'button', class: 'primary', onclick: () => file.click() }, 'Import fail .pmtiles')] : []),
    file,
    h('p', { class: 'muted' }, 'Region remote dimuat turun ke storan pelayar (OPFS) untuk navigasi offline. Guna Wi-Fi untuk fail besar.'),
    h('p', { class: 'muted' }, 'Data peta © OpenMapTiles © OpenStreetMap contributors.'),
  );

  void refresh();
  void loadManifest()
    .then((m) => { remote = m.regions; return refresh(); })
    .catch(() => { /* tiada manifest atau offline */ });

  return app.hud.openSheet('Tetapan', body);
}
