const DIR = 'regions';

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
    const fh = await (await dir()).getFileHandle(`${id}.pmtiles`);
    return await fh.getFile();
  } catch {
    return null;
  }
}

export async function importRegion(id: string, file: File, onProgress?: (done: number, total: number) => void) {
  const d = await dir();
  const fh = await d.getFileHandle(`${id}.pmtiles`, { create: true });
  // createWritable pada thread utama: Chrome/Android OK; Safari belum sokong.
  const w = await fh.createWritable();
  let done = 0;
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctl) {
      done += chunk.byteLength;
      onProgress?.(done, file.size);
      ctl.enqueue(chunk);
    },
  });
  try {
    await file.stream().pipeThrough(counter).pipeTo(w);
  } catch (e) {
    await d.removeEntry(`${id}.pmtiles`).catch(() => {});
    throw e;
  }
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
  const d = await dir();
  const fh = await d.getFileHandle(`${id}.pmtiles`, { create: true });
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
    await res.body.pipeThrough(counter).pipeTo(w);
    if (done === 0) throw new Error('Fail kosong');
    return done;
  } catch (e) {
    await w.abort().catch(() => {});
    await d.removeEntry(`${id}.pmtiles`).catch(() => {});
    throw e;
  }
}

export async function deleteRegion(id: string) {
  await (await dir()).removeEntry(`${id}.pmtiles`);
}

export const slugId = (name: string) =>
  name.replace(/\.pmtiles$/i, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'region';
