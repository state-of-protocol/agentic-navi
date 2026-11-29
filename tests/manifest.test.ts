import { describe, expect, it, vi } from 'vitest';
import { loadManifest, parseManifest } from '../src/regions/manifest';

const BASE = 'https://example.test/agentic-navi/regions/manifest.json';

describe('manifest region', () => {
  it('normalisasi URL relatif dan medan pilihan', () => {
    const m = parseManifest({
      version: 1,
      regions: [
        { id: 'selangor', name: 'Selangor', url: 'selangor.pmtiles', bytes: 1234, bbox: [100, 2, 102, 4] },
        { id: 'kl', url: 'https://cdn.example/kl.pmtiles', attribution: '© OSM' },
      ],
    }, BASE);

    expect(m.regions[0]).toEqual({
      id: 'selangor',
      name: 'Selangor',
      url: 'https://example.test/agentic-navi/regions/selangor.pmtiles',
      bytes: 1234,
      bbox: [100, 2, 102, 4],
    });
    expect(m.regions[1]).toEqual({
      id: 'kl',
      name: 'kl',
      url: 'https://cdn.example/kl.pmtiles',
      attribution: '© OSM',
    });
  });

  it('tolak id berulang', () => {
    expect(() => parseManifest({
      regions: [
        { id: 'a', url: 'a.pmtiles' },
        { id: 'a', url: 'b.pmtiles' },
      ],
    }, BASE)).toThrow(/berulang/);
  });

  it('tolak id tidak sah', () => {
    expect(() => parseManifest({ regions: [{ id: 'Selangor Utara', url: 'a.pmtiles' }] }, BASE)).toThrow(/id tidak sah/);
    expect(() => parseManifest({ regions: [{ id: '-a', url: 'a.pmtiles' }] }, BASE)).toThrow(/id tidak sah/);
  });

  it('tolak url tiada atau bukan http(s)', () => {
    expect(() => parseManifest({ regions: [{ id: 'a' }] }, BASE)).toThrow(/url tiada/);
    expect(() => parseManifest({ regions: [{ id: 'a', url: 'javascript:alert(1)' }] }, BASE)).toThrow(/http\(s\)/);
  });

  it('tolak bytes dan bbox tidak sah', () => {
    expect(() => parseManifest({ regions: [{ id: 'a', url: 'a.pmtiles', bytes: -1 }] }, BASE)).toThrow(/bytes/);
    expect(() => parseManifest({ regions: [{ id: 'a', url: 'a.pmtiles', bbox: [1, 2, 3] }] }, BASE)).toThrow(/bbox/);
    expect(() => parseManifest({ regions: [{ id: 'a', url: 'a.pmtiles', bbox: [1, 2, 3, 'x'] }] }, BASE)).toThrow(/bbox/);
  });

  it('tolak regions bukan array', () => {
    expect(() => parseManifest({}, BASE)).toThrow(/regions/);
    expect(() => parseManifest(null, BASE)).toThrow(/objek akar/);
  });

  it('loadManifest menghantar cache no-cache dan parse respons', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ regions: [{ id: 'a', url: 'a.pmtiles' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));

    const m = await loadManifest(BASE, fetchMock as unknown as typeof fetch);

    expect(fetchMock).toHaveBeenCalledWith(BASE, { cache: 'no-cache' });
    expect(m.regions[0].url).toBe('https://example.test/agentic-navi/regions/a.pmtiles');
  });

  it('loadManifest melaporkan HTTP dan JSON tidak sah', async () => {
    await expect(loadManifest(BASE, vi.fn(async () => new Response('x', { status: 404 })) as unknown as typeof fetch))
      .rejects.toThrow(/HTTP 404/);

    await expect(loadManifest(BASE, vi.fn(async () => new Response('bukan json', { status: 200 })) as unknown as typeof fetch))
      .rejects.toThrow(/JSON/);
  });
});
