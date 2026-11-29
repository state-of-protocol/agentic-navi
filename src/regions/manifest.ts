/**
 * Manifest region peta.
 *
 * Fail lalai: public/regions/manifest.json (disalin ke dist semasa build).
 * URL boleh mutlak (R2/CDN) atau relatif kepada lokasi manifest.
 */

export interface RegionManifestEntry {
  id: string;
  name: string;
  /** URL mutlak http(s) selepas resolusi. */
  url: string;
  /** Saiz fail dalam bait, jika diketahui (untuk paparan). */
  bytes?: number;
  /** [minLon, minLat, maxLon, maxLat] */
  bbox?: [number, number, number, number];
  attribution?: string;
}

export interface RegionManifest {
  version: 1;
  regions: RegionManifestEntry[];
}

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function fail(message: string): never {
  throw new Error(`Manifest: ${message}`);
}

/** Sahkan dan normalisasi manifest. `baseUrl` digunakan untuk URL relatif. */
export function parseManifest(raw: unknown, baseUrl: string): RegionManifest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('objek akar tidak sah');

  const regionsRaw = (raw as { regions?: unknown }).regions;
  if (!Array.isArray(regionsRaw)) fail('medan "regions" mesti array');

  const seen = new Set<string>();
  const regions: RegionManifestEntry[] = [];

  regionsRaw.forEach((item, i) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) fail(`region #${i} bukan objek`);

    const r = item as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id.trim() : '';
    if (!ID_RE.test(id)) fail(`id tidak sah pada #${i}: "${String(r.id)}"`);
    if (seen.has(id)) fail(`id berulang: "${id}"`);
    seen.add(id);

    const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : id;

    const rawUrl = typeof r.url === 'string' ? r.url.trim() : '';
    if (!rawUrl) fail(`url tiada untuk "${id}"`);

    let url: string;
    try {
      url = new URL(rawUrl, baseUrl).href;
    } catch {
      fail(`url tidak sah untuk "${id}": "${rawUrl}"`);
    }
    if (!/^https?:\/\//i.test(url)) fail(`url mesti http(s) untuk "${id}"`);

    let bytes: number | undefined;
    if (r.bytes !== undefined) {
      bytes = Number(r.bytes);
      if (!Number.isFinite(bytes) || bytes < 0) fail(`bytes tidak sah untuk "${id}"`);
    }

    let bbox: [number, number, number, number] | undefined;
    if (r.bbox !== undefined) {
      const b = r.bbox;
      if (!Array.isArray(b) || b.length !== 4 || !b.every((n) => typeof n === 'number' && Number.isFinite(n))) {
        fail(`bbox mesti 4 nombor untuk "${id}"`);
      }
      bbox = [b[0], b[1], b[2], b[3]] as [number, number, number, number];
    }

    const attribution = typeof r.attribution === 'string' && r.attribution.trim()
      ? r.attribution.trim()
      : undefined;

    regions.push({
      id,
      name,
      url,
      ...(bytes !== undefined ? { bytes } : {}),
      ...(bbox ? { bbox } : {}),
      ...(attribution ? { attribution } : {}),
    });
  });

  return { version: 1, regions };
}

export function manifestUrl(): string {
  return new URL('./regions/manifest.json', location.href).href;
}

/** Muat dan sahkan manifest. Lempar ralat jika tiada/tidak sah. */
export async function loadManifest(
  url: string = manifestUrl(),
  fetchImpl: typeof fetch = fetch,
): Promise<RegionManifest> {
  const res = await fetchImpl(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Manifest HTTP ${res.status}`);

  let raw: unknown;
  try {
    raw = await res.json();
  } catch {
    throw new Error('Manifest bukan JSON yang sah');
  }

  return parseManifest(raw, url);
}
