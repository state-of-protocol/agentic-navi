import { beforeEach, describe, expect, it } from 'vitest';
import { Settings, StorageError } from '../src/core/settings';

/** localStorage palsu yang boleh gagal pada setItem. */
class FakeStorage {
  private map = new Map<string, string>();
  fail = false;
  quota = false;

  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.quota) {
      const e = new Error('quota');
      e.name = 'QuotaExceededError';
      throw e;
    }
    if (this.fail) {
      const e = new Error('blocked');
      e.name = 'SecurityError';
      throw e;
    }
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
}

beforeEach(() => {
  (globalThis as unknown as { localStorage: FakeStorage }).localStorage = new FakeStorage();
});

describe('Settings', () => {
  it('baca/tulis nilai JSON', () => {
    const s = new Settings();
    expect(s.set('simSpeed', 16)).toEqual({ ok: true });
    expect(s.get('simSpeed', 0)).toBe(16);
  });

  it('pulangkan fallback untuk JSON rosak', () => {
    localStorage.setItem('navi.broken', '{bukan');
    const s = new Settings();
    expect(s.get('broken', 'selamat')).toBe('selamat');
  });

  it('laporkan quota penuh, bukan telan', () => {
    const fake = localStorage as unknown as FakeStorage;
    fake.quota = true;
    const s = new Settings();
    const r = s.set('region.active', 'kl');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toBeInstanceOf(StorageError);
      expect(r.error.kind).toBe('quota');
      expect(r.error.key).toBe('region.active');
    }
  });

  it('laporkan storan disekat', () => {
    const fake = localStorage as unknown as FakeStorage;
    fake.fail = true;
    const s = new Settings();
    const r = s.set('mode', 'gps');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe('blocked');
      expect(r.error.key).toBe('mode');
    }
  });

  it('remove berfungsi dan melaporkan ralat', () => {
    const s = new Settings();
    expect(s.set('mode', 'gps').ok).toBe(true);
    expect(s.remove('mode').ok).toBe(true);
    expect(s.get('mode', 'sim')).toBe('sim');
  });
});
