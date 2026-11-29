import { PMTILES_MIN_BYTES, parsePmtilesHeader } from './pmtiles';

const DIR = 'regions';
const partName = (id: string) => `${id}.part`;
const finalName = (id: string) => `${id}.pmtiles`;

async function dir() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(DIR, { create: true });
}

export interface RegionInfo {
  id: string;
  bytes: number;
}

export const opfsSupported = () =>
  typeof navigator !== 'undefined' &&
  !!navigator.storage?.getDirectory &&
  typeof FileSystemFileHandle !== 'undefined' &&
  'createWritable' in FileSystemFileHandle.prototype;

/** Sahkan magic PMTiles v3 pada fail OPFS sebelum mengaktifkannya. */
export async function validateRegion(id: string): Promise<boolean> {
  const f = await openRegion(id);
  if (!f || f.size < PMTILES_MIN_BYTES) return false;
  const head = new Uint8Array(await f.slice(0, 127).arrayBuffer());
  return parsePmtilesHeader(head) !== null;
}

/**
 * Tulis ke <id>.part, sahkan magic, kemudian pindah ke <id>.pmtiles.
 * Jika muat turun terputus, hanya .part yang tinggal — region aktif tidak pernah separuh.
 */
async function commit(
  id: string,
  stream: ReadableStream<Uint8Array>,
  total: number,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const d = await dir();
  const part = partName(id);
  const fh = await d.getFileHandle(part, { create: true });
  const w = await fh.createWritable();
  let done = 0;

  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctl) {
      done += chunk.byteLength;
      onProgress?.(done, total > 0 ? total : done);
      ctl.enqueue(chunk);
    },
  });

  try {
    await stream.pipeThrough(counter).pipeTo(w);
  } catch (e) {
    await w.abort().catch(() => {});
    await d.removeEntry(part).catch(() => {});
    throw e;
  }

  try {
    const written = await fh.getFile();
    if (written.size < PMTILES_MIN_BYTES) throw new Error('Fail region kosong atau terlalu kecil');
    const head = new Uint8Array(await written.slice(0, 127).arrayBuffer());
    if (!parsePmtilesHeader(head)) throw new Error('Fail bukan PMTiles v3 yang sah');

    await d.removeEntry(finalName(id)).catch(() => {});
    const movable = fh as FileSystemFileHandle & { move?: (name: string) => Promise<void> };
    if (typeof movable.move === 'function') {
      await movable.move(finalName(id));
    } else {
      // Fallback: salin .part -> .pmtiles, kemudian padam .part.
      const dst = await d.getFileHandle(finalName(id), { create: true });
      await written.stream().pipeTo(await dst.createWritable());
      await d.removeEntry(part).catch(() => {});
    }
    return written.size;
  } catch (e) {
    await d.removeEntry(part).catch(() => {});
    await d.removeEntry(finalName(id)).catch(() => {});
    throw e;
  }
}

export async function listRegions(): Promise<RegionInfo[]> {
  if (!opfsSupported()) return [];
  const d = await dir();
  const out: RegionInfo[] = [];
  for await (const [name, h] of d.entries()) {
    if (h.kind === 'file' && name.endsWith('.pmtiles')) {
      const f = await (h as FileSystemFileHandle).getFile();
      out.push({ id: name.replace(/\.pmtiles$/, ''), bytes: f.size });
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export async function openRegion(id: string): Promise<File | null> {
  if (!opfsSupported()) return null;
  try {
    const fh = await (await dir()).getFileHandle(finalName(id));
    const f = await fh.getFile();
    if (f.size < PMTILES_MIN_BYTES) return null;
    const head = new Uint8Array(await f.slice(0, 127).arrayBuffer());
    return parsePmtilesHeader(head) ? f : null;
  } catch {
    return null;
  }
}

export async function importRegion(
  id: string,
  file: File,
  onProgress?: (done: number, total: number) => void,
) {
  await commit(id, file.stream(), file.size, onProgress);
}

/** Muat turun region remote terus ke OPFS, tanpa menyimpan fail penuh dalam RAM. */
export async function downloadRegion(
  id: string,
  url: string,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<number> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const type = res.headers.get('content-type') ?? '';
  if (type.includes('text/html')) throw new Error('URL memulangkan HTML, bukan PMTiles');
  if (!res.body) throw new Error('Respons tiada badan');

  const total = Number(res.headers.get('content-length') || 0);
  return commit(id, res.body, total, onProgress);
}

export async function deleteRegion(id: string) {
  await (await dir()).removeEntry(finalName(id));
}

export const slugId = (name: string) =>
  name.replace(/\.pmtiles$/i, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'region';
