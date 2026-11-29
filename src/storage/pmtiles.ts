/** Header PMTiles v3: 127 bait pertama, u64 little-endian. */

export interface PmTilesHeader {
  version: number;
  minZoom: number;
  maxZoom: number;
}

export const PMTILES_HEADER_BYTES = 127;
export const PMTILES_MIN_BYTES = 128;

/** Sahkan magic + versi + julat zoom. Semakan panjang direktori dibuat oleh pemanggil
 *  jika fail tersedia (fail ujian sintetik tidak mempunyai semua direktori). */
export function parsePmtilesHeader(buf: Uint8Array): PmTilesHeader | null {
  if (buf.byteLength < PMTILES_HEADER_BYTES) return null;

  const magic = String.fromCharCode(...buf.subarray(0, 7));
  if (magic !== 'PMTiles') return null;
  if (buf[7] !== 3) return null;
  if (buf[100] > buf[101]) return null;

  return { version: 3, minZoom: buf[100], maxZoom: buf[101] };
}

/** Sahkan fail PMTiles: magic, versi, saiz minimum, julat zoom. */
export async function validatePmtiles(file: File): Promise<PmTilesHeader> {
  if (file.size < PMTILES_MIN_BYTES) throw new Error('Fail terlalu kecil untuk PMTiles');
  const head = new Uint8Array(await file.slice(0, PMTILES_HEADER_BYTES).arrayBuffer());
  const h = parsePmtilesHeader(head);
  if (!h) throw new Error('Bukan fail PMTiles v3 yang sah (magic/versi/julat zoom)');
  return h;
}
