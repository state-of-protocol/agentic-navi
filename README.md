# Navi — PWA navigasi offline (roads-only)

Skrin potret telefon, UI minimal (anak panah + jalan), semua pengiraan posisi di Web Worker.
Plugin: **git push one touch** dan **agentic-ask** (AI beralat melalui endpoint percuma NVIDIA).

## Mula (Windows)

Perlu Node.js 18+ dan Git. Java 21+ hanya perlu jika membina region peta sendiri.

```
cd "C:\Users\rafee\Downloads\AI-Workspace\pwa agentic-navi"
copy .env.example .env      (kemudian isi nilai dalam .env)
npm install
start.bat                   (menu: dev / preview / HTTPS telefon)
```

Atau manual: `npm run dev` + `npm run proxy` dalam terminal kedua.

Tanpa region aktif, apl bermula dalam **mod simulasi**: laluan demo sintetik (bukan jalan sebenar)
berjalan dengan hingar GPS supaya kamera, snap, manuver dan HUD boleh diuji. Buka
**Tetapan → Peta offline → Muat turun** untuk memuatkan region Lembah Klang ke OPFS.

## Routing — status sebenar

**Belum ada enjin routing yang berfungsi.** Yang ada hanya asas:

- `src/core/router.ts` — A* dalam TypeScript tulen (CSR graph, heap, heuristik Euclidean).
  Ia mengira laluan pada graf yang **anda suapkan**; ia tidak membaca OSM/PMTiles sendiri.
- `src/core/demo-route.ts` — laluan sintetik untuk simulasi HUD. Bukan jalan sebenar.
- `nav.worker` — Kalman/snap/manuver/dead reckoning. Tiada carian laluan.
- Tiada modul dalam `node_modules` yang menyediakan routing (tiada OSRM, GraphHopper, Valhalla).

Untuk routing sebenar, perlu **M3**: ekstrak graf jalan daripada PBF (`transportation` layer),
bina CSR/CH, sambung ke `nav.worker`, kemudian UI carian destinasi (M4). Ini kerja berperingkat,
bukan sekadar import fail JS.

Jika mahu segera tanpa Rust: gunakan OSRM/Valhalla sebagai servis HTTP dan panggil dari apl —
tetapi itu memerlukan pelayan, dan tidak lagi berfungsi 100% offline.

## Ujian dalaman (`start.bat`)

Klik dua kali `start.bat`. Ia menyemak Node/npm, memasang kebergantungan jika perlu, kemudian
membuka tetingkap untuk setiap proses:

| Pilihan | Apa yang berjalan | Sesuai untuk |
|---|---|---|
| 1. Dev penuh | Vite `:5173` + proksi agentic `:8787` | Ujian harian di PC; GPS localhost |
| 2. Build + preview | `npm run build`, preview `:4173` + proksi `:8787` | Uji service worker/PWA hampir produksi |
| 3. HTTPS + telefon | Dev + `cloudflared` tunnel awam | GPS telefon sebenar dan ujian dalaman |

**Pilihan 3 — amaran penting**

- Tunnel mendedahkan apl kepada Internet. Sesiapa yang tahu URL boleh membuka apl dan
  menggunakan kuota kunci NVIDIA anda melalui proksi PC.
- Gunakan untuk ujian dalaman sahaja, kemudian tutup tetingkap `cloudflared`.
- `cloudflared` dimuat turun ke `tools/cloudflared.exe` (di-ignore oleh git).
- Buka URL `https://xxxx.trycloudflare.com` pada telefon. GPS berfungsi kerana HTTPS.
- Dalam **Tanya → Tetapan → URL proksi**, isi URL tunnel yang sama (tanpa `/v1`).
  Bila dibuka melalui origin tunnel, lalai proksi ialah URL relatif dan Vite memproksi
  `/v1` ke `127.0.0.1:8787` — jadi URL yang sama juga berfungsi.

## Status

| Siap | Belum |
|---|---|
| Peta roads-only (MapLibre + PMTiles) | M3 laluan penuh: graf OSM → CH/WASM, laluan di peta, arahan belok |
| Region KL/Lembah Klang dibundel + manifest R2 | M4 SQLite, carian FTS5/R-Tree, carian destinasi |
| Muat turun region ke OPFS dengan progress | M5 profil kereta, log minyak, DTE |
| Kalman 2D, snap-to-route O(1), dead reckoning | Label nama jalan (perlu glyph SDF) |
| Kamera 72% paksi-Y, zum/pitch dinamik, fps adaptif | Ujian pada telefon sebenar |
| Banner belok, dock HUD, tetapan, import `.pmtiles` | |
| Mod GPS sebenar + diagnostik kebenaran + Uji GPS | |
| Sistem plugin + alat agen | |
| **A\* core** (`src/core/router.ts`) + 9 ujian | |
| Proksi **Cloudflare Worker** (CORS, had token, retry 429) | |
| Deploy GitHub Pages automatik | |

Nota penting: `src/core/router.ts` hanyalah enjin carian pada graf JSON/CSR. Ia **tidak** menyertakan
graf jalan OSM. `public/regions/kl.pmtiles` menyimpan geometri untuk render sahaja, bukan topologi
routing (tiada nod persilangan/turn cost). Jadi UI belum boleh "bawa saya ke sini".

Disahkan di sini: typecheck, 39 ujian, build produksi, deploy Pages, muat turun region hidup
(15,247,260 bait ke OPFS), render 785 ciri `transportation`, dan reload **offline** dengan
13.84% piksel peta bercahaya (1,027 warna). **Belum diuji pada telefon sebenar** dan belum
menjalankan `build-region.bat` hujung-ke-hujung (arahan manual yang sama telah diuji).

## Plugin

Konfigurasi: `plugins.config.json` (`enabled`, `path`).

### git push one touch
Klik dua kali `push.bat` atau `npm run push -- "mesej commit"`. Pelancar (`tools/plugin-push.cjs`) menjalankan `push.js`
plugin dengan `PUSH_ROOT` = folder projek ini, jadi **projek** yang di-push, bukan folder plugin.
`.env` projek dikongsi (GITHUB\_*), dan `push.js` sentiasa memasukkan `.env` ke `.gitignore`.

Satu ubah suai pada `push.js` anda: baris `const ROOT = __dirname;` menjadi
`const ROOT = process.env.PUSH_ROOT ? path.resolve(process.env.PUSH_ROOT) : __dirname;`.
Tanpa `PUSH_ROOT`, kelakuan asal tidak berubah. Untuk guna folder asal anda,
tukar `path` kepada `..\\git push one touch` dalam `plugins.config.json` dan tampal baris di atas
(pelancar akan memberi amaran jika belum).

### agentic-ask

1. Dapatkan kunci percuma di https://build.nvidia.com/settings/api-keys → `NVIDIA_API_KEY` dalam `.env`.
2. `npm run proxy`. Kunci kekal dalam proksi tempatan; pelayar tidak pernah melihatnya.
3. Dalam apl: **Tanya → Tetapan** untuk URL proksi, model (*Muat senarai model*), suhu,
   langkah alat, suara dan arahan sistem.

Model boleh guna alat apl (`get_nav_status`, `list_regions`, `set_simulation_speed`; modul lain
mendaftar alat melalui `app.tools.register`). Ia terkunci apabila GPS sebenar > 5 m/s (18 km/j)
kecuali **Benarkan semasa bergerak** dihidupkan.

Had: endpoint percuma kira-kira 40 permintaan/min setiap kunci dan kredit terhad. Gelung alat
memakai beberapa permintaan setiap soalan; proksi cuba semula pada 429. Tiada streaming (v1).
Tidak semua model menyokong tool calling. Preset telah dikurasi pada 29 Nov 2026 — model
`z-ai/glm-5.3-flash` dibuang kerana mengambil ~283 saat untuk jawapan trivial.

Dari telefon dalam LAN: proksi berjalan di PC, jadi set `AGENTIC_HOST=0.0.0.0`, tambah origin PWA
dalam `AGENTIC_ALLOWED_ORIGINS`, dan URL proksi = IP LAN PC. Ini mendedahkan kunci kepada LAN —
jangan lakukan di rangkaian awam. **GPS tidak berfungsi pada `http://IP-LAN`**; guna `start.bat`
pilihan 3 (HTTPS tunnel) atau GitHub Pages.

#### Cloudflare Worker (produksi, untuk GitHub Pages)

GitHub Pages tidak boleh menyimpan kunci. Worker menyimpan `NVIDIA_API_KEY` sebagai secret dan
memberi HTTPS.

1. `npx wrangler login` — benarkan akaun Cloudflare. Jika tiada pelayar:
   set `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit) dan `CLOUDFLARE_ACCOUNT_ID`.
2. `npm run worker:secret` — tampal kunci NVIDIA bila diminta (disimpan sebagai secret, bukan kod).
3. `npm run worker:deploy` — salin URL `https://agentic-navi-proxy.<subdomain>.workers.dev`.
4. Dalam apl: **Tanya → Tetapan → URL proksi** → tampal URL Worker.
5. Uji: `curl https://<url-worker>/health` → `{"ok":true,...}`.

Jangan guna `wrangler deploy --temporary` sebagai lalai: URL hanya bertahan kira-kira 60 minit
selepas akaun sementara dicipta, kemudian DNS balik `100::`.

`worker/wrangler.toml` mengawal origin yang dibenarkan (`ALLOWED_ORIGINS`), senarai putih model
(`ALLOWED_MODELS`) dan `MAX_TOKENS`. **URL Worker adalah awam** — CORS bukan keselamatan.
Tambah **Security → WAF → Rate limiting** di Cloudflare (contoh 30 permintaan/minit per IP untuk
`/v1/chat/completions`) supaya kuota NVIDIA tidak disalah guna.

Untuk build Pages dengan Worker, set **Repository → Settings → Secrets and variables → Actions
→ Variables → `AGENTIC_PROXY_URL`** kepada URL Worker. Workflow menghantar nilai itu sebagai
`VITE_AGENTIC_PROXY_URL`. Jika tidak, lalai ialah `http://127.0.0.1:8787` (dev sahaja) dan pengguna
boleh tampal URL Worker secara manual dalam Tetapan.

Dev tempatan Worker: salin `worker/.dev.vars.example` → `worker/.dev.vars`, isi kunci,
`npm run worker:dev`.

### Plugin baharu

`plugins/<nama>/client/index.ts` dengan `export default { id, name, setup(app) }`. `app` memberi
`map, nav, hud, settings, tools, driver`.

## Data peta

Repo membundel **`public/regions/kl.pmtiles`** — 15 MB, Kuala Lumpur/Lembah Klang, zoom 0–14,
layer `transportation` sahaja. Ia dijana daripada Geofabrik
`malaysia-singapore-brunei` (29 Nov 2026) menggunakan Planetiler 0.10.2. Data peta:
© OpenMapTiles, © OpenStreetMap contributors (ODbL). Atribusi dipaparkan pada peta.

Bina region sendiri (Java 21+, RAM 4 GB, ~242 MB PBF, ~4 minit):

```
tools\build-region.bat kl 100.7,2.5,102.0,3.9
```

Skrip memuat turun `planetiler.jar` dan PBF jika tiada, kemudian menulis
`tools\data\kl.pmtiles`. Data sampingan Natural Earth/water polygons (~puluhan MB) juga
dimuat turun ke folder data dan di-ignore oleh git. Untuk guna pada telefon, letak fail dalam
`public/regions/` dan isi `manifest.json`, atau import terus melalui Tetapan.

### Manifest region remote (R2/CDN)

`public/regions/manifest.json` menyenaraikan region yang boleh dimuat turun. Apl memaparkan
butang **Muat turun** dalam **Tetapan → Peta offline**, menstrim fail terus ke OPFS, menetapkan
region aktif, kemudian memuat semula.

```json
{
  "version": 1,
  "regions": [
    {
      "id": "selangor",
      "name": "Selangor",
      "url": "https://regions.example.com/selangor.pmtiles",
      "bytes": 123456789,
      "bbox": [100.8, 2.4, 102.0, 3.9],
      "attribution": "© OpenMapTiles © OpenStreetMap contributors"
    }
  ]
}
```

- `id` — huruf kecil, angka, sengkang (`selangor`, `kl-2026`). Tidak boleh berulang.
- `url` — mutlak (R2/CDN) atau relatif kepada manifest.
- `bytes`, `bbox`, `attribution` — pilihan; `bytes` untuk paparan saiz.
- Manifest kosong (`regions: []`) sah — pengguna masih boleh import fail.

**R2**

1. Buat bucket, contoh `navi-regions`.
2. Muat naik `selangor.pmtiles` dengan `Content-Type: application/vnd.pmtiles`.
3. Sambung **custom domain** (bukan `r2.dev` untuk produksi) supaya Cloudflare cache Range.
4. Tetapkan CORS:

```json
[
  {
    "AllowedOrigins": ["https://state-of-protocol.github.io"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["Range"],
    "ExposeHeaders": ["Content-Range", "Accept-Ranges", "Content-Length", "ETag"],
    "MaxAgeSeconds": 86400
  }
]
```

5. Sahkan Range:

```powershell
curl.exe -s -D - -o NUL -H "Range: bytes=0-6" https://<domain>/selangor.pmtiles
```

Mesti pulangkan `206` dan `Content-Range`. PMTiles tidak berfungsi jika CDN memulangkan `200`
dengan fail penuh. GitHub Pages **menyokong** Range 206 untuk fail di bawah had 100 MB — sebab
itu `kl.pmtiles` (15 MB) boleh dihoskan terus di sana.

## Ketepatan navigasi (harness)

Enjin navigasi kini kelas tulen `src/core/navigator.ts`; `nav.worker.ts` hanya
menyampaikan mesej. Ini membolehkan replay deterministik dan pengukuran.

```
npm run make:trace        # jana tests/fixtures/demo-trace.jsonl (120 fix, sigma 4 m)
npm run eval:trace        # lapor CTE input/state, snap, ATE US, truth, RMSE heading
npx vitest run            # 70 ujian, termasuk kesetaraan bit Navigator <-> worker asal
```

Trace ialah JSONL: satu baris `meta` (route), kemudian `fix` (dan `reset`).
`fix` boleh membawa `truth` pilihan untuk ground truth RTK:

```json
{"t":"fix","fix":{"lon":101.4455,"lat":3.0448,"acc":4.9,"speed":14,"heading":92,"ts":1700000000000},
 "truth":{"lon":101.4455,"lat":3.0449,"along":0}}
```

Metrik yang dilaporkan:

- `CTE input` - jarak fix mentah ke route: ralat GPS + peta.
- `CTE state` - jarak posisi yang dipaparkan ke route: baki selepas snap.
  Nilai 0 bermakna enjin memaksa semua ke garisan, bukan bukti ketepatan.
- `snap` - berapa jauh enjin mengalihkan fix mentah (bias).
- `ATE US` - ralat along-track terhadap kebenaran (jika truth.along ada).
- `truth` - jarak posisi enjin ke kebenaran RTK/sintetik. Ini metrik utama.
- `RMSE heading` - bearing enjin berbanding bearing pergerakan kebenaran.

`eval:trace` gagal (exit 1) jika melebihi ambang lalai: truth P95 > 12 m,
state CTE P95 > 2.5 m, input CTE P95 > 15 m, snap P95 > 15 m, ATE US P95 > 12 m,
heading RMSE > 15 deg. Ubah melalui `NAVI_MAX_*` dalam persekitaran.

Untuk data sebenar: rekod daripada telefon dengan RTK atau penanda aras, kemudian
tulis satu baris `fix` + `truth` setiap detik. Jangan gunakan output enjin sebagai
kebenaran - itu tautologi.

## GPS sebenar

GPS memerlukan **HTTPS** atau `localhost`. `http://192.168.x.x:5173` tidak dedahkan `navigator.geolocation`; apl akan
tunjuk mesej HTTPS. Pilihan:

- GitHub Pages (HTTPS)
- `start.bat` pilihan 3 — Vite + tunnel HTTPS untuk telefon
- `npm run dev:local` — hanya localhost, bukan untuk telefon

Jika kebenaran pernah ditolak, pelayar tidak akan bertanya lagi sehingga anda benarkan semula:

- **Chrome Android**: ketik ikon kunci/≡ di bar alamat → **Kebenaran** → **Lokasi** → **Benarkan**
  → muat semula.
- **Chrome desktop**: ikon kunci → **Site settings** → **Location** → **Allow** → muat semula.
- **Safari iPhone**: `aA` → **Tetapan Laman Web** → **Lokasi** → **Benarkan**.
  Jika tiada: **Settings → Privacy & Security → Location Services → Safari Websites → While Using**.
- **PWA dipasang**: buang dan pasang semula jika tetapan laman tidak muncul, atau benarkan dalam
  Settings peranti.

Selepas itu: **Tetapan → Uji GPS** (mesti tunjuk koordinat dan `±X m`), kemudian pilih
**GPS sebenar**. Di dalam bangunan isyarat selalunya timeout — cuba di luar atau dekat tingkap.

Mod GPS sekarang ialah **mod bebas**: ia hanya memusatkan peta pada kedudukan anda, tiada laluan
atau arahan. Laluan dan carian destinasi memerlukan M3/M4. Jika region KL belum dimuat turun,
peta akan kosong walaupun GPS berfungsi; HUD akan memaklumkannya.

## Keputusan reka bentuk

- **SharedArrayBuffer tidak digunakan.** GPS 1 Hz; `postMessage` + Float64Array dipindahkan
  tidak membebankan apa-apa, dan tidak perlu header COOP/COEP.
- **Tiada rangka kerja UI** (DOM terus, ~beberapa KB). Bundle ~306 KB gzip hampir semuanya MapLibre.
- **Service worker pre-cache shell ber-hash semasa install**; peta disimpan dalam OPFS, bukan
  Cache API. Versi cache dikira daripada kandungan aset, jadi deploy baharu tidak meninggalkan
  bundle lama.
- **Import/muat turun OPFS di thread utama** guna `createWritable`. Apl menyemak sokongan
  (`FileSystemFileHandle.prototype.createWritable`) dan menyembunyikan UI jika tiada.
- **Muat turun region menstrim terus ke OPFS** — tiada fail penuh dalam RAM, sesuai untuk
  region ratusan MB.
- GPS PWA berhenti bila skrin mati; apl meminta Wake Lock semasa mod GPS.

## Deploy GitHub Pages

Workflow `.github/workflows/pages.yml` membina `dist` dan deploy secara automatik pada setiap
push ke `main`. Di GitHub: **Settings → Pages → Source: GitHub Actions**. `.env` tidak di-deploy
dan tidak dibaca oleh browser; kunci NVIDIA kekal dalam proksi Node tempatan atau Cloudflare
Worker (lihat bahagian agentic-ask).

## Skrip

`dev` · `dev:local` · `build` · `preview` · `typecheck` · `test` · `proxy` · `worker:dev` ·
`worker:secret` · `worker:deploy` · `push` · `start.bat`
