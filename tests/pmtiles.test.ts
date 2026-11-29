import { describe, expect, it } from 'vitest';
import { parsePmtilesHeader, PMTILES_HEADER_BYTES, validatePmtiles } from '../src/storage/pmtiles';

/** Bina header PMTiles v3 minimum: 127 bait + sedikit data. */
function header(opts: { magic?: string; version?: number; minZoom?: number; maxZoom?: number; size?: number } = {}): Uint8Array {
  const size = opts.size ?? PMTILES_HEADER_BYTES;
  const b = new Uint8Array(size);
  const magic = opts.magic ?? 'PMTiles';
  for (let i = 0; i < 7; i++) b[i] = magic.charCodeAt(i);
  b[7] = opts.version ?? 3;
  b[100] = opts.minZoom ?? 0;
  b[101] = opts.maxZoom ?? 14;
  return b;
}

function file(bytes: Uint8Array): File {
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  return new File([ab], 'region.pmtiles', { type: 'application/vnd.pmtiles' });
}

describe('PMTiles header', () => {
  it('terima header v3 yang sah', () => {
    expect(parsePmtilesHeader(header())).toEqual({ version: 3, minZoom: 0, maxZoom: 14 });
  });

  it('tolak magic salah', () => {
    const b = header();
    b[0] = 0x58;
    expect(parsePmtilesHeader(b)).toBeNull();
  });

  it('tolak versi bukan 3', () => {
    expect(parsePmtilesHeader(header({ version: 2 }))).toBeNull();
  });

  it('tolak buffer terlalu pendek', () => {
    expect(parsePmtilesHeader(new Uint8Array(126))).toBeNull();
  });

  it('validatePmtiles terima fail sah', async () => {
    await expect(validatePmtiles(file(header({ size: 4096 })))).resolves.toEqual({
      version: 3,
      minZoom: 0,
      maxZoom: 14,
    });
  });

  it('validatePmtiles tolak julat zoom terbalik', async () => {
    await expect(validatePmtiles(file(header({ size: 4096, minZoom: 15, maxZoom: 10 })))).rejects.toThrow(/zoom/);
  });

  it('validatePmtiles tolak fail terlalu kecil', async () => {
    await expect(validatePmtiles(file(new Uint8Array(12)))).rejects.toThrow(/kecil/);
  });
});
