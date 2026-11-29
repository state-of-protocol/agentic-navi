/** Tulis tetapan kritikal; jika storan gagal, beritahu pengguna dan jangan teruskan. */
export function saveOrWarn(
  app: {
    settings: { set<T>(k: string, v: T): { ok: boolean; error?: { message: string } } };
    hud: { toast(m: string): void };
  },
  key: string,
  value: unknown,
): boolean {
  const r = app.settings.set(key, value);
  if (!r.ok && r.error) {
    app.hud.toast(`Tetapan tidak disimpan: ${r.error.message}`);
    return false;
  }
  return true;
}
