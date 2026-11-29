# Navi — PWA navigasi offline (roads-only)

Skrin potret telefon, UI minimal (anak panah + jalan), semua pengiraan posisi di Web Worker.
Plugin: **git push one touch** dan **agentic-ask** (AI beralat melalui endpoint percuma NVIDIA).

## Mula (Windows)

Perlu Node.js 18+ dan Git.

```
cd "C:\Users\rafee\Downloads\AI-Workspace\pwa agentic-navi"
copy .env.example .env      (kemudian isi nilai dalam .env)
npm install
npm run dev                 (buka http://localhost:5173)
npm run proxy               (terminal kedua — hanya untuk agentic-ask)
```

Tanpa data peta, apl bermula dalam **mod simulasi**: laluan demo sintetik (bukan jalan sebenar) berjalan
dengan hingar GPS supaya kamera, snap, manuver dan HUD boleh diuji. Tambah peta di bahagian bawah.

## Apa yang siap (M1 + M2) dan apa yang belum

| Siap | Belum (struktur sedia, ikut pelan) |
|---|---|
| Peta roads-only (MapLibre + PMTiles dari OPFS) | M3 enjin routing (Rust → WASM, Contraction Hierarchies), suara belokan |
| Kalman 2D, snap-to-route O(1), dead reckoning di worker | M4 SQLite + carian FTS5/R-Tree, muat turun region berpandu |
| Kamera 72% paksi-Y, zum/pitch dinamik, fps adaptif | M5 profil kereta, log minyak, DTE |
| Turn banner, dock HUD, import `.pmtiles` | Label jalan (perlu glyph SDF dibundel) |
| Sistem plugin + alat agen | |

Disahkan di sini: typecheck, 31 ujian (Kalman, snap, manuver, router A*, gelung agen, proksi Node + Worker
dengan hulu palsu), build produksi, ujian asap proksi, dan deploy GitHub Pages. **Belum diuji:** rendering
dalam telefon sebenar, import OPFS, muat PMTiles sebenar, dan skrip Planetiler.

Router A* core ada dalam `src/core/router.ts` (CSR + heap + ujian), tetapi belum disambungkan kepada
graph OSM sebenar atau `nav.worker`.

## Plugin

Konfigurasi: `plugins.config.json` (`enabled`, `path`).

### git push one touch
Klik dua kali `push.bat` atau `npm run push -- "mesej commit"`. Pelancar (`tools/plugin-push.cjs`) menjalankan `push.js`
plugin dengan `PUSH_ROOT` = folder projek ini, jadi **projek** yang di-push, bukan folder plugin.
`.env` projek dikongsi (GITHUB_*), dan `push.js` sentiasa memasukkan `.env` ke `.gitignore`.

Satu ubah suai pada `push.js` anda: baris `const ROOT = __dirname;` menjadi
`const ROOT = process.env.PUSH_ROOT ? path.resolve(process.env.PUSH_ROOT) : __dirname;`.
Tanpa `PUSH_ROOT`, kelakuan asal tidak berubah. Untuk guna folder asal anda,
tukar `path` kepada `..\\git push one touch` dalam `plugins.config.json` dan tampal baris di atas (pelancar akan memberi amaran jika belum).

### agentic-ask
1. Dapatkan kunci percuma di https://build.nvidia.com/settings/api-keys → `NVIDIA_API_KEY` dalam `.env`.
2. `npm run proxy`. Kunci kekal dalam proksi tempatan; pelayar tidak pernah melihatnya (endpoint NVIDIA tidak boleh dipanggil terus dari pelayar).
3. Dalam apl: **Tanya** → **Tetapan** untuk URL proksi, model (butang *Muat senarai model*), suhu, langkah alat, suara, arahan sistem.

Model boleh guna alat apl (`get_nav_status`, `list_regions`, `set_simulation_speed`; modul lain mendaftar alat melalui `app.tools.register`).
Terkunci bila GPS sebenar > 5 m/s (18 km/j) kecuali "Benarkan semasa bergerak" dihidupkan.

Had: endpoint percuma kira-kira 40 permintaan/min setiap kunci dan kredit terhad — semak akaun anda. Gelung alat memakai beberapa
permintaan setiap soalan; proksi cuba semula pada 429. Tiada streaming (v1). Tidak semua model menyokong tool calling.
Guna dari telefon: proksi berjalan di PC, jadi set `AGENTIC_HOST=0.0.0.0`, tambah origin PWA dalam `AGENTIC_ALLOWED_ORIGINS`,
dan URL proksi = IP LAN PC. Ini mendedahkan kunci anda kepada LAN — jangan lakukannya di rangkaian awam.

#### Cloudflare Worker (produksi, untuk GitHub Pages)

GitHub Pages tidak boleh menyimpan kunci. Worker menyimpan `NVIDIA_API_KEY` sebagai secret dan memberi HTTPS.

1. `npx wrangler login` — buka pelayar dan benarkan akaun Cloudflare anda.
2. `npm run worker:secret` — tampal kunci NVIDIA bila diminta.
3. `npm run worker:deploy` — salin URL `https://agentic-navi-proxy.<subdomain>.workers.dev`.
4. Dalam apl: **Tanya → Tetapan → URL proksi** → tampal URL Worker (disimpan dalam localStorage).
5. Uji: `curl https://<url-worker>/health` → `{"ok":true,...}`.

`worker/wrangler.toml` mengawal origin yang dibenarkan, senarai putih model dan `MAX_TOKENS`.
URL Worker adalah awam — CORS bukan keselamatan. Tambah **Security → WAF → Rate limiting** di Cloudflare
(contoh: 30 permintaan/minit per IP untuk `/v1/chat/completions`) supaya kuota NVIDIA tidak disalah guna.
Untuk dev tempatan Worker: salin `worker/.dev.vars.example` → `worker/.dev.vars`, isi kunci, `npm run worker:dev`.

### Plugin baharu
`plugins/<nama>/client/index.ts` dengan `export default { id, name, setup(app) }`. `app` memberi `map, nav, hud, settings, tools, driver`.

## Data peta

`tools\build-region.bat selangor` (Planetiler, Java 21+, belum diuji) → `tools\data\selangor.pmtiles` → Tetapan → *Import fail .pmtiles*.
Untuk pembangunan: letak `public/regions/roads.pmtiles`. Skema dijangka OpenMapTiles (lapisan `transportation`, medan `class`).
Atribusi © OpenStreetMap contributors dipaparkan pada peta.

## Keputusan reka bentuk yang berbeza daripada perbincangan awal

- **SharedArrayBuffer tidak digunakan.** GPS 1 Hz; `postMessage` + Float64Array dipindahkan tidak membebankan apa-apa, dan tidak perlu header COOP/COEP.
- **Tiada rangka kerja UI** (DOM terus, ~beberapa KB). Bundle ~300 KB gzip hampir semuanya MapLibre.
- **Service worker ringkas** (shell sahaja); peta disimpan dalam OPFS, bukan Cache API.
- Import ke OPFS guna `createWritable` di thread utama: Chrome/Android sokong, Safari belum.
- GPS PWA berhenti bila skrin mati; apl meminta Wake Lock semasa mod GPS.

## Deploy GitHub Pages

Workflow `.github/workflows/pages.yml` membina `dist` dan deploy secara automatik pada setiap push ke `main`.
Di GitHub: **Settings → Pages → Source: GitHub Actions**. `.env` tidak di-deploy dan tidak dibaca oleh browser;
kunci NVIDIA kekal dalam proksi Node tempatan atau Cloudflare Worker (lihat bahagian agentic-ask).

## Skrip

`dev` · `build` · `preview` · `typecheck` · `test` · `proxy` · `worker:dev` · `worker:secret` · `worker:deploy` · `push`
