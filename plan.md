# plan.md - Navi ke tahap seterusnya

Dokumen ini ialah pelan induk. Setiap item mesti ada **bukti** (ujian, metrik, atau log)
sebelum ditanda siap. Tiada "rasanya berfungsi".

---

## 0. Prinsip

1. **Ketepatan boleh diukur, bukan dirasa.** CTE/ATE/heading RMSE mesti ada nombor.
2. **Lossless bermaksud lossless data, bukan lossless posisi.** GPS sentiasa ada ralat.
   Yang boleh lossless: rekod semua fix mentah + hasil enjin, dan boleh replay semula
   secara deterministik.
3. **Keselamatan dahulu.** LLM tidak boleh berada dalam gelung kawalan navigasi.
   Ia membaca log, mencadang, manusia mengesahkan.
4. **Bajet masa deterministik.** Tiada kerja tanpa had pada thread yang memproses fix.
5. **Setiap deploy mesti boleh pulih.** Service worker, OPFS dan manifest dianggap
   sempadan kegagalan, bukan laluan gembira.

---

## 1. Audit semasa - penemuan dan bukti

| # | Penemuan | Keterukan | Bukti |
|---|---|---|---|
| A1 | `sw.js` versi cache dijana sebagai teks hex, bukan bait; 10 aksara = 40 bit | Sederhana | `dist/sw.js`: `navi-shell-20cd65592b` (20 aksara). Kiraan: `name.length` 20, bukan 10 |
| A2 | `addAll(PRECACHE)` tanpa `cache: 'reload'` boleh mengisi cache baharu dengan `index.html` lama (GitHub Pages `max-age=600`) | **Tinggi** | Live `Cache-Control: max-age=600`; `index.html` merujuk aset ber-hash |
| A3 | Cache lama dipadam dalam `activate` sebelum ada bukti cache baharu lengkap | Tinggi | `sw.js` activate: `ks.filter(k => k !== CACHE).map(delete)` |
| A4 | `downloadRegion` menulis terus ke fail akhir; tiada pengesahan header/saiz/checksum | **Tinggi** | `src/storage/opfs.ts` 70-99 |
| A5 | `Settings.set()` menelan semua ralat; pemanggil tidak tahu storan gagal | Tinggi | `src/core/settings.ts` 12-18 |
| A6 | `snapGlobal` O(n) pada setiap fix luar tetingkap, tanpa had | Tinggi (laluan panjang) | `src/workers/nav.worker.ts` 97-103 |
| A7 | Tiada harness replay/metrik; ketepatan tidak boleh dibuktikan | **Kritikal** | Tiada `src/accuracy/*` |
| A8 | `maplibre-gl@5.24.1` ada advisory critical (XSS sanitizer bypass, CVSS 10); fix 6.20.0 | **Kritikal** | `npm audit --omit=dev` |
| A9 | Tiada CSP; `innerHTML` digunakan untuk SVG anak panah | Sederhana | `index.html`, `src/ui/hud.ts:53` |
| A10 | Routing: hanya A* core; tiada graf OSM, tiada carian destinasi | **Kritikal (produk)** | `src/core/router.ts` tidak diimport |
| A11 | `start.bat` membuka tunnel awam + proksi tanpa auth | Tinggi (operasi) | `start.bat` pilihan 3 |
| A12 | Region 15 MB dibundel dalam repo; setiap deploy Pages menghantar semula | Rendah | `public/regions/kl.pmtiles` |

---

## 2. Definisi "lossless" yang akan dipegang

- **Lossless data**: setiap fix GPS disimpan sebagai rekod `.jsonl` dengan medan asal
  (lon, lat, acc, speed, heading, ts, seq) tanpa pembundaran sebelum logging.
- **Lossless replay**: enjin yang sama + input yang sama + jam maya yang sama menghasilkan
  output bit-identik (kecuali cap masa dinding).
- **Bukan lossless**: posisi yang dipaparkan kepada pemandu. Itu anggaran berketidakpastian.

Metrik yang akan dilaporkan: P50, P95, P99, MAX bagi CTE; RMSE heading; offset masa manuver.

---

## 3. Fasa dan kriteria penerimaan

### P0 - Kebolehpercayaan asas (minggu ini)

- [x] **P0.1 SW cache**
  - Versi cache = hash kandungan **penuh** (16 aksara heks, 64 bit), bukan digest teks 40-bit.
  - Precache guna `new Request(u, { cache: 'reload' })`.
  - Install atomik: `caches.delete(CACHE)` jika satu aset gagal.
  - `activate` hanya padam cache `navi-shell-*` lama selepas install baharu berjaya.
  - `verify:dist` dalam CI: 7 aset, versi `navi-shell-27e48cb955416da8`.
- [x] **P0.2 OPFS atomik + integriti**
  - Tulis ke `<id>.part`, sahkan magic/versi/julat zoom PMTiles, baru pindah.
  - `move()` digunakan jika ada; fallback salin strim jika tidak (Safari lama).
  - Jika gagal, `.part` dipadam; region aktif tidak pernah separuh.
  - Ujian unit header PMTiles (7 ujian).
  - **Belum**: SHA-256 manifest (fasa seterusnya; `crypto.subtle` + fail besar).
- [x] **P0.3 Ralat storan tidak senyap**
  - `Settings.set()`/`remove()` pulangkan `{ ok } | { ok:false, error }`.
  - `StorageError` klasifikasi `quota`/`blocked`/`unknown`.
  - Ujian unit quota + blocked (5 ujian).
  - **Belum**: semua pemanggil UI menggunakan `saveOrWarn` (pembantu disediakan).
- [x] **P0.4 XSS MapLibre**
  - `maplibre-gl` dipin tepat `5.24.1` (bukan caret) supaya naik taraf tidak berlaku senyap.
  - `innerHTML` anak panah HUD diganti `createElementNS` - tiada `innerHTML` dengan data
    dinamik dalam `src/` lagi.
  - Advisory kekal dalam `npm audit` (tiada 5.x yang ditampal); diterima sebagai risiko
    terkawal kerana apl tidak memuatkan style/URL pihak ketiga.
  - **Keputusan**: tidak naik ke 6.20.0 sekarang - 6.x memecahkan worker ESM dalam build
    Vite ini (apl gagal boot: HUD 0, SW tidak didaftar). Naik taraf hanya selepas
    `worker.format`/`setWorkerUrl` disahkan pada build produksi.
- [x] **P0.5 CI**
  - typecheck -> test -> build -> `verify:dist`.
  - Pages hanya deploy jika semua lulus.

**Bukti P0**: 51 ujian lulus (12 ujian baharu), `verify:dist OK - 170 entri`,
smoke test: kanvas + HUD 7 + SW 7 entri + muat turun region 15,247,260 bait
(`PMTiles`) + render 13% piksel/2,262 warna.

### P1 - Harness ketepatan (minggu 1-2)

- [x] Ekstrak logik worker ke `src/core/navigator.ts` (kelas tulen, jam disuntik).
- [x] `nav.worker.ts` jadi adapter nipis; output bit-identik dengan worker asal
      (`tests/navigator.equivalence.test.ts`, 61 mesej, 9 tempat perpuluhan).
- [x] `src/accuracy/trace.ts` - skema `.jsonl` v1 + pengesah + `truth`.
- [x] `src/accuracy/metrics.ts` - CTE input/state, ATE US, snap, RMSE heading.
- [x] `src/accuracy/replay.ts` - replay deterministik dengan jam maya.
- [x] `tools/eval-trace.mjs` - CLI laporan metrik + ambang (env boleh ubah).
- [x] `tools/make-trace.mjs` - penjana trace sintetik dengan ground truth.
- [x] Ujian: route lurus/selekoh, hingar deterministik, jurang 8 s, CTE 30 m.
- [ ] Rekod `trace` sebenar (bas/kereta) dengan RTK atau penanda aras.
- [ ] Offset masa manuver + masa pemulihan snap.

**Bukti P1**: `demo-trace.jsonl` 120 fix, sigma 4 m:
CTE input P95 7.41 m, CTE state P95 0.00 m, snap P95 8.66 m,
truth P95 6.28 m / P99 8.93 m, ATE US P95 7.29 m, 70 ujian lulus.
CI menjalankan `eval:trace` dan gagal jika truth P95 > 12 m.

**Nota**: CTE state = 0 ialah sifat snap semasa (enjin memaksa posisi ke
polylin). Ia bukan bukti ketepatan. Metrik yang mengikat ialah `truth`.
Fasa P2 menukar snap kepada map matching berkebarangkalian.

### P2 - Map matching dan ketidakpastian (minggu 3)

- [ ] HMM/Viterbi pada graf jalan (bukan snap segmen terdekat).
- [ ] Skor emisi ikut `accuracy`; skor transisi ikut jarak/bearing.
- [ ] Gating inovasi Mahalanobis; tolak outlier, jangan reset senyap.
- [ ] Keyakinan dipaparkan: `< 5 m`, `5-15 m`, `> 15 m`; arahan berhenti bila > 30 m.
- [ ] Fusion `DeviceMotion` untuk dead reckoning (pilihan, berhati-hati dengan drift).
- [ ] Ujian: bandar tinggi, terowong, jejambat, jalan selari.

**Bukti P2**: CTE P95 bandar < 0.5 lebar lorong; tiada lompatan antara jejambat
dan jalan bawah dalam 100 trace.

### P3 - Enjin laluan sebenar (minggu 4-6)

- [ ] `tools/build-graph.mjs`: PMTiles `transportation` -> graf CSR + atribut
      (`class`, `oneway`, `brunnel`, `surface`, had laju).
- [ ] Nod persilangan: snap verteks < 2 m; sahkan dengan diagnostik visual.
- [ ] A* dengan kos masa + penalti belok; had kerja.
- [ ] Contraction Hierarchies (Rust/WASM atau TS) selepas A* lulus.
- [ ] `nav.worker` menerima `route` graf, bukan polyline.
- [ ] UI carian destinasi + pilih region + "Bawa saya ke sini".
- [ ] Ujian: 100 OD diketahui, masa carian P99, laluan sah merentas sempadan tile.

**Bukti P3**: masa carian P99 < 50 ms (A*) / < 5 ms (CH) pada graf Lembah Klang
di telefon pertengahan; 100/100 OD lulus.

### P4 - Operasi dan keselamatan

- [ ] R2 + manifest berversi + `sha256` + `bytes` + `bbox`; rollback.
- [ ] Kuota/eviction OPFS; amaran sebelum penuh; `navigator.storage.persist()`.
- [ ] Worker: rate limit WAF, had `max_tokens`, audit log; tiada token dalam URL.
- [ ] CSP ketat; `connect-src` eksplisit (tiada `innerHTML` dinamik lagi).
- [ ] Playwright E2E (offline, update, permission denied, region corruption).
- [ ] Telemetri opt-in tanpa PII (CTE taburan, masa snap, kegagalan).
- [ ] Semua pemanggil `Settings.set` guna `saveOrWarn` untuk seting kritikal.
- [ ] MapLibre 6: sahkan worker ESM dalam build produksi, baru naik taraf.
- [ ] SHA-256 region: sahkan semasa muat turun (bukan selepas tulis penuh).

---

## 4. Matriks ujian

| Lapisan | Alat | Mesti lulus |
|---|---|---|
| Unit math | vitest | Kalman, Route, maneuver, A*, manifest, PMTiles header |
| Replay | vitest + trace | CTE/ATE/heading deterministik |
| SW | `verify:dist` + Chromium | Precache lengkap, versi unik, update tanpa white screen |
| OPFS | Chromium CDP | Muat turun putus, kuota penuh, fail rosak |
| PWA | Playwright | Offline reload, install, update |
| Rangkaian | Playwright route | 429/500/timeout, CORS ditolak |
| Prestasi | benchmark | P99 snap < 2 ms; carian < 50 ms |

---

## 5. Bukan matlamat

- Menggelar sistem ini "autopilot" atau "YOLO". Ia navigasi, bukan kawalan kenderaan.
- LLM membuat keputusan belok atau mengubah laluan secara autonomi.
- "Lossless" pada paparan metrik pengguna.
- CH dalam Rust sebelum A* TS terbukti betul dan cukup pantas.

---

## 6. Urutan commit

1. `plan.md` - pelan ini.
2. `fix(sw): cache version + reload precache + verify:dist` (siap)
3. `fix(opfs): atomic region download + PMTiles validation` (siap)
4. `fix(settings): return storage failures` (siap)
5. `refactor(nav): pure Navigator + virtual clock`
6. `feat(accuracy): replay harness + CTE/ATE metrics`
7. `chore(deps): maplibre-gl 6.20.0` (disekat: worker ESM pecah)
8. `ci: gate deploy on verify` (siap)


