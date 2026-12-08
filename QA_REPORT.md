# QA Report — Football Engine V0.1

Tanggal: 9 Desember 2026 · Branch `feature/football-engine` · Penguji: Claude (otomatis, headless)

## Ringkasan

| Target V0.1 | Status | Bukti |
|---|---|---|
| Pertandingan 3D AI vs AI 11v11 dari kick-off sampai peluit akhir | **Lulus** | 25/25 pertandingan selesai 2 babak, 0 crash, 0 NaN |
| Pemain manusia 3D (bukan kapsul/placeholder) | **Lulus** | Model Quaternius CC0 (pria & wanita, 3 LOD) — tangkapan layar viewer |
| Restart (kick-off, lemparan, korner, tendangan gawang, FK langsung/tidak langsung, penalti) | **Lulus** | Semua jenis muncul di soak; tes `match`, `rules`, `flow` |
| Mode keputusan wasit manual (engine tidak memutuskan sendiri) | **Lulus** | `tests/engine-api.test.ts` + 5 pertandingan manual dengan bot wasit |
| Animasi sepak bola natural (tendang, oper, sundul, tekel, sliding, jatuh, bangun, kiper) | **Sebagian** | 46 klip motion capture terpasang & tersinkron kontak; diverifikasi lewat contact sheet, belum di HP nyata |
| Offside dalam permainan AI | **Gagal** | Deteksi lulus tes skenario, tetapi 0 offside di 25 pertandingan |
| FPS & RAM di Android | **Belum terukur** | Tidak ada perangkat/GPU di lingkungan uji; lihat §4 |

## 1. Lingkungan uji

- Node 22.23, Vitest 5.1, Chrome (headless, SwiftShader — render di CPU, tanpa GPU).
- Simulasi: fixed step 120 Hz, seed deterministik. 1 babak = 300 detik nyata (2 × 5 menit).
- Tidak ada perangkat Android dan tidak ada Android SDK di lingkungan ini (akses ke dl.google.com diblokir),
  jadi APK tidak dibangun di sini — dibangun oleh workflow GitHub Actions `.github/workflows/android.yml`.

## 2. Tes otomatis

`npm test`: **162 tes lulus, 1 dilewati** (soak, dijalankan terpisah; 23 file), termasuk 148 tes bawaan Open Clutch XI dan tes baru:

| File | Yang diuji |
|---|---|
| `tests/engine-api.test.ts` | 2 babak, turun minum, tukar sisi, added time 1–6 menit, peluit akhir; snapshot state; kick-off menunggu peluit (manual); **mode manual tidak pernah memutuskan sendiri** (140 s tanpa perintah: 0 gol, 0 kartu, 0 insiden diputuskan, babak tidak berakhir); bot wasit menjalankan satu pertandingan penuh lewat perintah; perintah yang tidak sesuai ditolak; replay buffer (sample, pin, klip) |
| `tests/handball.test.ts` | bola mengenai lengan terentang → insiden handball dengan fakta, `open` di manual, dihukum di auto; lengan di samping badan → bukan handball |
| `tests/offside-incident.test.ts` | penyerang 4 m di belakang bek kedua terakhir menerima operan → offside dengan margin & garis yang benar; sejajar → tidak; auto → tendangan bebas tidak langsung |
| `tests/football-anims.test.ts` | file klip berisi semua animasi kaki kiri/kanan & sisi; waktu kontak klip = waktu kontak simulasi |

## 3. Soak: 25 pertandingan penuh (20 auto + 5 manual dengan bot wasit)

Perintah: `SOAK=1 NODE_OPTIONS=--expose-gc npx vitest run tests/tools/soak.test.ts`.
Data mentah per pertandingan: [`docs/qa-soak-results.json`](docs/qa-soak-results.json). Seed: 1000 + i·7919 (auto), 50000 + i·104729 (manual).
Formasi bergiliran 4-4-2 / 4-3-3 / 4-2-3-1 / 3-5-2.

### Ketahanan

| Metrik | Hasil (25 pertandingan) |
|---|---|
| Selesai sampai peluit akhir, 2 babak | 25 / 25 |
| Exception / crash | 0 |
| Langkah dengan NaN posisi | 0 |
| Pemain macet (ingin bergerak tapi kecepatan < 0,3 m/s) — episode > 2 s | 0 (terlama 0,42 s) |
| Bola diam tanpa dikuasai saat bermain — terlama | 0,48 s |
| Fase bola mati terlama (selain turun minum) | 2,8 s |
| Waktu bola mati per pertandingan | rata-rata 33 s dari 600 s |
| Heap Node di akhir pertandingan (setelah GC) | 16,7–19,4 MB, tidak naik antar pertandingan → **tidak ada indikasi memory leak di simulasi** |
| Kecepatan simulasi headless | 67–102× waktu nyata (1 inti server) |
| Biaya AI | 2,2–3,7 ms per detik simulasi |

### Sepak bola (rata-rata per pertandingan 2 × 5 menit, 20 pertandingan auto)

| Metrik | Rata-rata (min–maks) | Catatan |
|---|---|---|
| Gol | 2,05 (0–5) | 2 dari 20 berakhir 0-0 |
| Tembakan / tepat sasaran | 7,9 (2–15) / 4,7 | naik dari 2–4 di Open Clutch XI asli setelah penyesuaian AI 11v11 |
| Operan / akurasi | 170 / 94 % | akurasi terlalu tinggi (sepak bola nyata ±80 %) |
| Pelanggaran | 13,5 (9–21) | dorongan 55 %, tekel 31 %, menjegal 14 % |
| Kartu kuning / merah | 0,6 / 0 | |
| Penalti | 0,75 (0–3) | |
| **Offside** | **0** | lihat masalah terbuka #1 |
| Insiden handball | 0,15 (0–1), 0 pelanggaran | jarang — masalah #2 |
| Tabrakan yang dilaporkan | 54 | fakta untuk Referee Engine |
| Korner / lemparan / tendangan gawang | 0,6 / 5,4 / 1,6 | korner sedikit |
| Durasi animasi aksi (total 20 pertandingan, detik-pemain) | Pass 1073, Tackle 795, Stumble 273, Throw 51, Dive 48, Kick 150, Header 35, Fallen 16, **Slide 6** | sliding tackle hampir tidak terjadi |

Mode manual (5 pertandingan, bot wasit menerapkan saran engine setelah jeda 0,6 s): semua selesai, semua
keputusan lewat `RefereeCommands`, 15,6 pelanggaran dan 1,4 kartu kuning per pertandingan.

## 4. Browser: performa, RAM, kebocoran

Diukur dengan `scripts/capture.mjs` di Chrome headless **tanpa GPU** (SwiftShader). Angka FPS di sini
(±5–10 fps) adalah rasterisasi di CPU dan **tidak mewakili HP**. Yang bisa diukur dengan jujur adalah biaya CPU per frame:

| Kualitas `low`, 640×360 | CPU normal | CPU diperlambat 4× (perkiraan HP kelas menengah) |
|---|---|---|
| Simulasi per langkah 1/120 s | ±0,06 ms | ±0,38 ms → ±0,8 ms per frame pada 60 fps |
| Animasi 22 pemain + scene (`view.render`) | 0,8 ms (p95 1,4) | 4,4 ms (p95 10) |
| Draw call / segitiga | ±100 / ±110 ribu | sama |
| Heap JS | 33 → 37 MB selama 150 s (puncak 51 MB sebelum GC) | 44 → 41 MB |
| Geometri / tekstur GPU (three.js) | 56 → 58 / 57 → 57 | stabil |

Kesimpulan: anggaran CPU (±5–6 ms per frame di HP kelas menengah) muat dalam 16,7 ms (60 fps).
**FPS GPU dan RAM di perangkat Android nyata belum diukur** — harus dilakukan dengan APK dari CI atau build web di Chrome Android.

## 5. Animasi

- 46 klip motion capture GameplayFootball (domain publik) di-retarget ke skeleton Quaternius 65 tulang
  (`tools/retarget-gf.mjs`), versi kaki kiri & kanan dibuat dengan pencerminan. Diverifikasi visual lewat
  contact sheet (`/anim.html?clip=…`): tendangan, sliding, jatuh berguling, diving kiper, sundulan lompat,
  bangun dari tengkurap, tekel tampak seperti gerakan manusia tanpa sendi terpelintir.
- Saat kontak di klip (titik kaki/kepala mengenai bola) dipetakan tepat ke saat kontak simulasi
  (`contactClipTime`, diuji). Fase ancang-ancang dipercepat paling banyak 2,2×.
- Jalan/lari/sprint tetap memakai klip Quaternius yang digerakkan fase langkah simulasi (sentuhan dribel = langkah kaki).
- Belum: klip kontrol bola (trap/dada) belum dipakai; perayaan memakai pose prosedural Open Clutch XI.

## 6. Masalah terbuka (prioritas)

1. **Offside tidak pernah terjadi dalam permainan AI.** Deteksi benar (tes skenario), tetapi penyerang di posisi
   offside hampir tidak pernah dioper bola: dalam 1 pertandingan ada 12–24 operan saat ada penyerang offside,
   0–1 ke penyerang tersebut, dan bola tidak sampai. Penyesuaian yang sudah dicoba: salah baca garis oleh
   penyerang, garis bertahan yang naik, lari ke belakang garis, bonus operan ke pelari, bola lambung "over the top".
   Perlu kerja lanjutan pada evaluasi operan (`evaluatePass`).
2. **Handball jarang** (0,15 per pertandingan): sedikit tembakan/umpan silang yang mengenai bek dengan lengan terbuka.
3. **Pelanggaran didominasi dorongan** (55 %), sliding tackle hampir tidak ada, korner sedikit.
4. **Akurasi operan 94 %** terlalu tinggi untuk 11v11.
5. FPS/RAM di Android nyata belum diukur; APK belum diuji di perangkat.
6. Build Android: workflow CI sudah ada, tetapi run pertamanya belum diperiksa (tidak ada akses GitHub Actions dari lingkungan ini).

## 7. Build yang dapat diuji

- **Web (langsung di Chrome Android):** artefak claude.ai "Referee Simulator — Football Engine V0.1" (privat milik
  pemilik proyek; bagikan dari halamannya). Parameter lewat hash, mis. `#mode=manual&seed=7`.
- **APK debug:** GitHub Actions `android-debug-apk` (artifact `referee-simulator-debug-apk`) di setiap push ke
  `feature/**` / `main`. Lokal: `npm run android:apk` (butuh Android SDK).
- **Lokal:** `npm run dev` → `http://localhost:5173/?seed=7&mode=auto`.

## 8. Cara mengulang

```bash
npm ci && npm test
SOAK=1 NODE_OPTIONS=--expose-gc npx vitest run tests/tools/soak.test.ts   # → qa/soak-results.json
npm run build && node scripts/capture.mjs "seed=21&quality=low&bench=1&hud=0" qa/out/bench 150 640 360 1 1
node scripts/capture.mjs "seed=21&quality=low&bench=1&hud=0" qa/out/bench4x 120 640 360 4 1   # CPU 4× lebih lambat
```
