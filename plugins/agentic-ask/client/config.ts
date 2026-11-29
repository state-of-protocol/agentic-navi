/**
 * Lalai: proksi Node tempatan. Untuk telefon, tetapkan URL Worker HTTPS dalam
 * Tetapan → URL proksi, atau bina dengan VITE_AGENTIC_PROXY_URL.
 * Jika aplikasi dibuka melalui tunnel awam (bukan localhost), proksi relatif
 * ('' → /v1) digunakan supaya Vite memproksi ke proksi PC di belakang tunnel.
 */
const tunnel =
  typeof location !== 'undefined' &&
  !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) &&
  /\.trycloudflare\.com$/.test(location.hostname);

export const DEFAULTS = {
  proxyUrl: import.meta.env.VITE_AGENTIC_PROXY_URL || (tunnel ? '' : 'http://127.0.0.1:8787'),
  model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
  temperature: 0.3,
  maxSteps: 4,
  useTools: true,
  speak: false,
  allowWhileMoving: false,
  system:
    'Anda pembantu navigasi dalam aplikasi pemanduan. Jawab dalam Bahasa Melayu, ringkas (maksimum 2 ayat) kerana pemandu tidak boleh membaca panjang. ' +
    'Gunakan alat yang disediakan untuk fakta masa nyata (kelajuan, jarak, status). Jangan reka data; jika alat tidak boleh menjawab, katakan begitu.',
} as const;

/** Cadangan permulaan sahaja — senarai sebenar bergantung pada akaun anda. Tekan "Muat senarai model" untuk yang terkini.
 *  Nota: model llama-3.3 / qwen3 lama sudah EOL pada endpoint NVIDIA (410/404).
 *  Susunan: diuji 29 Nov 2026. Masa jawapan satu ayat (termasuk token penaakulan):
 *  minimax ~2s · nemotron-lightning ~6s · mistral-large ~27s · glm-5.3-flash ~283s (dibuang). */
export const PRESET_MODELS = [
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'minimaxai/minimax-m3.1-flash',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'moonshotai/kimi-k3.1-pro',
  'google/gemma-3-12b-it',
  'mistralai/mistral-large-4-1t-a52b',
];

export const key = (k: string) => `agentic.${k}`;
