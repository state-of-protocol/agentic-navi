/** Semakan dan permintaan kebenaran lokasi. Mesti dipanggil daripada gerak isyarat pengguna. */

export type GpsProbe =
  | { ok: true; lon: number; lat: number; acc: number }
  | {
      ok: false;
      reason: 'insecure' | 'unsupported' | 'denied' | 'unavailable' | 'timeout';
      message: string;
    };

export type GpsPermission = 'granted' | 'prompt' | 'denied' | 'unknown';

export const GPS_HELP =
  'Chrome: ketik ikon kunci/≡ di bar alamat → Kebenaran → Lokasi → Benarkan. ' +
  'Safari iPhone: aA → Tetapan Laman Web → Lokasi → Benarkan. ' +
  'Selepas itu tekan Uji GPS.';

export async function gpsPermissionState(): Promise<GpsPermission> {
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const s = await navigator.permissions.query({ name: 'geolocation' });
    return s.state;
  } catch {
    return 'unknown';
  }
}

/** Minta satu fix. Dipanggil dari klik butang supaya prompt dibenarkan pada iOS. */
export function gpsProbe(timeoutMs = 12_000): Promise<GpsProbe> {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return Promise.resolve({
      ok: false,
      reason: 'insecure',
      message: 'GPS hanya berfungsi pada HTTPS atau localhost. Buka versi GitHub Pages, bukan alamat IP LAN http://.',
    });
  }

  if (!('geolocation' in navigator)) {
    return Promise.resolve({
      ok: false,
      reason: 'unsupported',
      message: 'Pelayar ini tiada API lokasi. Cuba Chrome atau Safari terkini.',
    });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          ok: true,
          lon: pos.coords.longitude,
          lat: pos.coords.latitude,
          acc: pos.coords.accuracy,
        }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            ok: false,
            reason: 'denied',
            message: 'Kebenaran lokasi disekat untuk laman ini. Benarkan Lokasi dalam tetapan pelayar, kemudian cuba lagi.',
          });
        } else if (err.code === err.TIMEOUT) {
          resolve({
            ok: false,
            reason: 'timeout',
            message: `Tiada isyarat GPS dalam ${Math.round(timeoutMs / 1000)} saat. Cuba di luar bangunan atau dekat tingkap.`,
          });
        } else {
          resolve({
            ok: false,
            reason: 'unavailable',
            message: 'Isyarat GPS tidak tersedia. Pastikan Location Services dihidupkan untuk pelayar ini.',
          });
        }
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
  });
}
