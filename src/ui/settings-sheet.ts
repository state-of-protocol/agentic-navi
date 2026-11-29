import { h } from './dom';
import type { AppContext } from '../core/types';
import type { DriveMode } from '../gps/driver';
import { deleteRegion, importRegion, listRegions, opfsSupported, slugId } from '../storage/opfs';

const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;

export function openSettings(app: AppContext, onReload: () => void) {
  const body = h('div', { class: 'form' });

  /* --- Mod pemanduan --- */
  const mode = h('select', {
    onchange: (e: Event) => {
      const m = (e.target as HTMLSelectElement).value as DriveMode;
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
    h('label', {}, h('span', {}, 'Kelajuan simulasi'), speed, speedOut),
  );

  /* --- Region --- */
  const list = h('ul', { class: 'regions' });
  const progress = h('progress', { hidden: true, max: 1, value: 0 });
  const active = app.settings.get<string | null>('region.active', null);

  async function refresh() {
    const rs = await listRegions();
    list.replaceChildren(
      ...(rs.length
        ? rs.map((r) =>
            h('li', {},
              h('span', {}, `${r.id} · ${mb(r.bytes)}${r.id === active ? ' (aktif)' : ''}`),
              h('span', { class: 'row' },
                r.id !== active && h('button', { type: 'button', onclick: () => { app.settings.set('region.active', r.id); onReload(); } }, 'Guna'),
                h('button', { type: 'button', class: 'danger', onclick: async () => {
                  if (!confirm(`Padam region ${r.id}?`)) return;
                  await deleteRegion(r.id);
                  if (r.id === active) app.settings.set('region.active', null);
                  onReload();
                } }, 'Padam'))))
        : [h('li', { class: 'muted' }, 'Belum ada region. Import fail .pmtiles roads-only.')]),
    );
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
    opfsSupported() ? list : h('p', { class: 'muted' }, 'Pelayar ini tiada OPFS — peta offline tidak tersedia.'),
    progress,
    ...(opfsSupported() ? [h('button', { type: 'button', class: 'primary', onclick: () => file.click() }, 'Import fail .pmtiles')] : []),
    file,
    h('p', { class: 'muted' }, 'Data peta © OpenStreetMap contributors.'),
  );

  void refresh();
  return app.hud.openSheet('Tetapan', body);
}
