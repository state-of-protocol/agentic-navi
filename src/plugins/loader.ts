import type { AppContext, Plugin } from '../core/types';
import cfg from '../../plugins.config.json';

/** Plugin runtime = mana-mana plugins/<nama>/client/index.ts dengan `export default Plugin`.
 *  Dihidupkan/dimatikan melalui plugins.config.json (kunci "enabled"). */
const modules = import.meta.glob('../../plugins/*/client/index.ts', { eager: true }) as Record<string, { default: Plugin }>;

export async function loadPlugins(app: AppContext) {
  const enabled = new Map(cfg.plugins.map((p) => [p.id, p.enabled !== false]));
  for (const [path, mod] of Object.entries(modules)) {
    const p = mod.default;
    if (!p?.id || enabled.get(p.id) === false) continue;
    try {
      await p.setup(app);
    } catch (e) {
      console.error(`[plugin ${p.id}] gagal (${path})`, e);
      app.hud.toast(`Plugin ${p.name} gagal dimuatkan`);
    }
  }
}
