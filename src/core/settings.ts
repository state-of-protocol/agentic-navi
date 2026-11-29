const PREFIX = 'navi.';

export type StorageFailure = 'quota' | 'blocked' | 'unknown';

export class StorageError extends Error {
  constructor(
    readonly key: string,
    readonly kind: StorageFailure,
    readonly cause?: unknown,
  ) {
    super(`storan gagal (${kind}) untuk ${PREFIX}${key}`);
    this.name = 'StorageError';
  }
}

export type SetResult = { ok: true } | { ok: false; error: StorageError };

function classify(e: unknown): StorageFailure {
  const name = (e as { name?: string })?.name ?? '';
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return 'quota';
  if (name === 'SecurityError') return 'blocked';
  return 'unknown';
}

/** Baca/tulis tetapan. `set` tidak menelan ralat — pemanggil dapat keputusan. */
export class Settings {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(PREFIX + key);
      return v === null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  }

  set<T>(key: string, value: T): SetResult {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: new StorageError(key, classify(e), e) };
    }
  }

  remove(key: string): SetResult {
    try {
      localStorage.removeItem(PREFIX + key);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: new StorageError(key, classify(e), e) };
    }
  }
}
