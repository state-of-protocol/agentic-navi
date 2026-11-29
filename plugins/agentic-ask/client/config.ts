export const DEFAULTS = {
  proxyUrl: 'http://127.0.0.1:8787',
  model: 'meta/llama-3.3-70b-instruct',
  temperature: 0.3,
  maxSteps: 4,
  useTools: true,
  speak: false,
  allowWhileMoving: false,
  system:
    'Anda pembantu navigasi dalam aplikasi pemanduan. Jawab dalam Bahasa Melayu, ringkas (maksimum 2 ayat) kerana pemandu tidak boleh membaca panjang. ' +
    'Gunakan alat yang disediakan untuk fakta masa nyata (kelajuan, jarak, status). Jangan reka data; jika alat tidak boleh menjawab, katakan begitu.',
} as const;

/** Cadangan permulaan sahaja — senarai sebenar bergantung pada akaun anda. Tekan "Muat senarai model" untuk yang terkini. */
export const PRESET_MODELS = [
  'meta/llama-3.3-70b-instruct',
  'nvidia/llama-3.3-nemotron-super-49b-v1.5',
  'meta/llama-3.1-8b-instruct',
  'qwen/qwen3-235b-a22b',
];

export const key = (k: string) => `agentic.${k}`;
