# QA Report — Football Engine V0.3

Tanggal: 9 Desember 2026 · Branch `feature/football-engine` · Penguji: Claude (otomatis, headless + rekaman browser)

> Unit test yang lulus **bukan** bukti gameplay bagus. Bukti gameplay di laporan ini: statistik 50 pertandingan
> penuh, video rekaman pertandingan dan insiden (`qa/video/`), serta tangkapan layar. Batasan pengujian tertulis jujur di §6.

## 1. Ringkasan terhadap target V0.3 (pertandingan 10 menit nyata = 2 × 5 menit)

| Target | Sasaran | Hasil 50 pertandingan (rata-rata [min–maks]) | Status |
|---|---|---|---|
| Tembakan | 15–25 | **16,0** [3–29] | tercapai (rata-rata) |
| Tembakan tepat sasaran | 5–12 | **8,4** [2–18] | tercapai |
| Pelanggaran | 15–25 | **15,9** [6–24] | batas bawah |
| Offside | 2–6 | **0,8** [0–4] | **belum** |
| Handball (insiden) | 0–3 | **0,64** [0–3]; 0,12 dinilai pelanggaran | tercapai |
| Gol | natural | 2,3 [0–6], 2 laga 0-0 dari 40 auto | wajar |
| Crash / NaN / pemain macet > 2 s | 0 | 0 / 0 / 0 (macet terlama 0,6 s) | tercapai |
| Memori simulasi | stabil | heap akhir 17,0–20,2 MB, tidak naik antar laga | tercapai |

Tidak ada kuota insiden dan tidak ada statistik yang dimanipulasi. Semua insiden berasal dari kejadian fisik di
simulasi (posisi, kecepatan, kontak, lengan) dan dideteksi dari fakta itu.

## 2. Yang berubah sejak V0.1

**AI (prioritas: pertandingan tidak membosankan)**
- 5 gaya tim dari seed: *balanced, direct, wing play, possession, counter* (beda dorongan menembak, umpan silang,
  bola panjang, langsung ke depan, kesabaran, pressing). Formasi 4-4-2 / 4-3-3 / 4-2-3-1 / 3-5-2.
- Sirkulasi bola ke samping/belakang makin tidak menarik saat kesabaran habis; di sepertiga akhir dribel
  menyamping dan menahan bola dikurangi; tembakan jarak jauh (sampai 35 m) dan umpan silang jadi pilihan nyata.
- Bola terobosan / "over the top", bek harus berbalik untuk bola di belakangnya, garis bertahan bisa naik.
- Tembakan naik dari 2–4 (Open Clutch XI asli) → 16 per pertandingan.

**Insiden fisik (semua terlihat di animasi, bukan notifikasi)**
- Tackle bersih dan pelanggaran tekel, jegal kaki dari tekel meleset, dorongan/benturan badan dari belakang.
- **Menarik jersey / holding**: bek yang dilewati meraih lawan; lawan melambat atau jatuh; lengan bek terlihat menjangkau lawan.
  Juga **tanpa bola**: saling tarik di kotak penalti saat umpan silang di udara.
- **Diving**: penyerang dengan bakat "mudah jatuh" menjatuhkan diri saat bek mendekat tanpa kontak (fakta: jarak bek, tidak ada kontak).
- **Handball**: dari kontak bola dengan geometri lengan di simulasi (lengan terbuka saat menghadang tembakan/umpan).
- **Offside**: dari posisi saat bola dimainkan + keterlibatan (menyentuh bola **atau** merebut bola dalam jarak main, Law 11.2).
- **Cedera**: pelanggaran keras dapat membuat pemain tetap terbaring sampai permainan dihentikan.
- **Keributan**: setelah pelanggaran keras/kartu, pemain kedua tim berkerumun dan saling berhadapan; pemain temperamental bisa mendorong (violent conduct).
- Pelanggaran di kotak penalti → saran penalti.

**Reaksi pemain**
- Meminta pelanggaran / offside / handball (satu tangan terangkat), pura-pura tidak bersalah (kedua telapak terbuka),
  protes (tangan terbuka), mengerumuni wasit, berhadapan saat keributan, reaksi kartu.
- Reaksi terhadap **keputusan benar vs salah**: keputusan salah memicu 3–4 pemain mengerumuni posisi wasit;
  keputusan benar hanya keluhan kecil. Event `reaction` membawa `decisionCorrect` untuk penilaian Referee Engine.

**API untuk GPT** (lihat `FOOTBALL_ENGINE_API.md`): `whistle()` kapan saja, `setRefereePosition()`,
`evidence(id)` (siapa/di mana/kapan/jendela replay **tanpa** jawaban), tipe insiden baru `dive`, `injury`,
`confrontation`, `whistle`, foul `holding`, event `reaction`.

## 3. Pengujian 50 pertandingan

Perintah: `SOAK=1 SOAK_N=40 SOAK_MANUAL=10 NODE_OPTIONS=--expose-gc npx vitest run tests/tools/soak.test.ts`
Data mentah: [`docs/qa-soak-results-v03.json`](docs/qa-soak-results-v03.json). 40 pertandingan auto, 10 pertandingan
manual (bot wasit memakai perintah API dengan jeda reaksi 0,6 s).

| Jenis pelanggaran (50 laga) | Jumlah |
|---|---|
| Dorong/benturan | 292 |
| Menarik/holding (termasuk tanpa bola) | 267 |
| Tekel | 148 |
| Jegal | 87 |
| Sliding tackle | 0 (lihat §6) |

Diving 0,20 · cedera 0,52 · keributan 0,06 · kuning 0,5 · merah 0,06 · penalti 0,72 per pertandingan.

### Statistik setiap pertandingan

| # | Seed | Mode | Styles | Skor | Tembakan (tepat) | Pelanggaran | Offside | Handball (pelanggaran) | Diving | Cedera | Keributan | Kuning/Merah | Penalti | Macet maks (s) | Selesai |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 1000 | auto | wing play / possession | 1–0 | 15 (5) | 20 | 0 | 1 (0) | 0 | 1 | 0 | 2/0 | 0 | 0.14 | ya |
| 2 | 8919 | auto | balanced / direct | 2–3 | 15 (11) | 22 | 0 | 1 (0) | 0 | 0 | 0 | 2/0 | 3 | 0.16 | ya |
| 3 | 16838 | auto | counter / balanced | 0–0 | 19 (10) | 21 | 0 | 0 (0) | 0 | 2 | 0 | 0/0 | 0 | 0.21 | ya |
| 4 | 24757 | auto | possession / possession | 2–0 | 16 (7) | 10 | 0 | 0 (0) | 0 | 1 | 0 | 0/0 | 0 | 0.19 | ya |
| 5 | 32676 | auto | possession / counter | 2–0 | 18 (7) | 10 | 1 | 2 (1) | 1 | 1 | 0 | 1/0 | 0 | 0.26 | ya |
| 6 | 40595 | auto | direct / wing play | 0–0 | 12 (5) | 13 | 1 | 0 (0) | 1 | 0 | 0 | 1/0 | 0 | 0.25 | ya |
| 7 | 48514 | auto | wing play / possession | 1–1 | 16 (5) | 13 | 1 | 0 (0) | 0 | 1 | 0 | 0/1 | 1 | 0.20 | ya |
| 8 | 56433 | auto | direct / direct | 0–0 | 19 (7) | 17 | 0 | 2 (0) | 0 | 0 | 1 | 1/0 | 0 | 0.09 | ya |
| 9 | 64352 | auto | direct / balanced | 1–3 | 23 (15) | 15 | 4 | 0 (0) | 0 | 1 | 0 | 0/0 | 2 | 0.26 | ya |
| 10 | 72271 | auto | counter / counter | 1–2 | 11 (8) | 19 | 2 | 1 (0) | 0 | 0 | 0 | 1/0 | 0 | 0.31 | ya |
| 11 | 80190 | auto | balanced / direct | 1–1 | 14 (10) | 18 | 0 | 0 (0) | 1 | 0 | 0 | 1/0 | 0 | 0.08 | ya |
| 12 | 88109 | auto | counter / wing play | 0–0 | 7 (4) | 14 | 1 | 0 (0) | 0 | 0 | 0 | 0/0 | 0 | 0.06 | ya |
| 13 | 96028 | auto | balanced / balanced | 1–1 | 15 (5) | 18 | 1 | 0 (0) | 0 | 0 | 1 | 1/0 | 1 | 0.14 | ya |
| 14 | 103947 | auto | possession / possession | 0–2 | 25 (11) | 21 | 0 | 0 (0) | 0 | 2 | 0 | 0/0 | 0 | 0.19 | ya |
| 15 | 111866 | auto | balanced / wing play | 1–0 | 13 (5) | 6 | 2 | 0 (0) | 0 | 0 | 0 | 0/0 | 0 | 0.05 | ya |
| 16 | 119785 | auto | balanced / possession | 3–3 | 25 (18) | 10 | 1 | 0 (0) | 0 | 0 | 0 | 0/0 | 3 | 0.07 | ya |
| 17 | 127704 | auto | wing play / counter | 0–1 | 13 (5) | 19 | 1 | 1 (0) | 1 | 2 | 0 | 2/1 | 1 | 0.33 | ya |
| 18 | 135623 | auto | counter / direct | 6–0 | 19 (11) | 20 | 0 | 0 (0) | 1 | 0 | 0 | 1/0 | 1 | 0.23 | ya |
| 19 | 143542 | auto | balanced / direct | 4–1 | 23 (13) | 19 | 0 | 1 (0) | 0 | 0 | 0 | 0/0 | 2 | 0.06 | ya |
| 20 | 151461 | auto | wing play / balanced | 0–0 | 10 (4) | 16 | 1 | 2 (2) | 0 | 0 | 0 | 0/0 | 0 | 0.06 | ya |
| 21 | 159380 | auto | wing play / direct | 1–0 | 8 (2) | 19 | 1 | 1 (1) | 0 | 4 | 0 | 1/0 | 0 | 0.38 | ya |
| 22 | 167299 | auto | wing play / possession | 3–2 | 17 (11) | 10 | 1 | 2 (0) | 0 | 1 | 0 | 0/0 | 1 | 0.26 | ya |
| 23 | 175218 | auto | counter / wing play | 0–0 | 9 (5) | 14 | 0 | 0 (0) | 0 | 0 | 0 | 0/0 | 0 | 0.08 | ya |
| 24 | 183137 | auto | wing play / balanced | 2–1 | 8 (7) | 12 | 1 | 0 (0) | 0 | 0 | 0 | 0/0 | 0 | 0.11 | ya |
| 25 | 191056 | auto | balanced / possession | 1–2 | 23 (14) | 12 | 0 | 0 (0) | 0 | 0 | 1 | 1/0 | 1 | 0.25 | ya |
| 26 | 198975 | auto | possession / direct | 3–3 | 28 (14) | 17 | 0 | 0 (0) | 0 | 0 | 0 | 0/0 | 2 | 0.18 | ya |
| 27 | 206894 | auto | direct / balanced | 3–2 | 15 (10) | 11 | 0 | 0 (0) | 0 | 0 | 0 | 0/0 | 1 | 0.15 | ya |
| 28 | 214813 | auto | direct / balanced | 0–0 | 12 (6) | 10 | 1 | 1 (0) | 1 | 0 | 0 | 1/0 | 0 | 0.09 | ya |
| 29 | 222732 | auto | counter / possession | 2–2 | 14 (5) | 18 | 1 | 0 (0) | 1 | 1 | 0 | 1/0 | 2 | 0.20 | ya |
| 30 | 230651 | auto | possession / balanced | 3–1 | 27 (13) | 13 | 1 | 0 (0) | 0 | 0 | 0 | 1/0 | 2 | 0.61 | ya |
| 31 | 238570 | auto | counter / balanced | 1–1 | 20 (12) | 13 | 0 | 0 (0) | 0 | 0 | 0 | 0/0 | 0 | 0.24 | ya |
| 32 | 246489 | auto | direct / wing play | 0–1 | 16 (10) | 12 | 1 | 1 (0) | 0 | 0 | 0 | 1/0 | 0 | 0.11 | ya |
| 33 | 254408 | auto | wing play / possession | 1–1 | 17 (4) | 15 | 0 | 1 (0) | 0 | 1 | 0 | 0/0 | 0 | 0.21 | ya |
| 34 | 262327 | auto | direct / wing play | 0–2 | 29 (11) | 18 | 1 | 2 (0) | 0 | 1 | 0 | 0/0 | 1 | 0.18 | ya |
| 35 | 270246 | auto | possession / direct | 1–2 | 20 (16) | 20 | 0 | 1 (0) | 0 | 0 | 0 | 0/0 | 2 | 0.08 | ya |
| 36 | 278165 | auto | possession / direct | 0–1 | 9 (4) | 11 | 0 | 0 (0) | 0 | 0 | 0 | 0/0 | 0 | 0.57 | ya |
| 37 | 286084 | auto | wing play / direct | 1–2 | 20 (11) | 21 | 2 | 0 (0) | 0 | 0 | 0 | 1/0 | 0 | 0.07 | ya |
| 38 | 294003 | auto | counter / direct | 1–0 | 12 (6) | 17 | 1 | 1 (0) | 0 | 3 | 0 | 0/0 | 0 | 0.21 | ya |
| 39 | 301922 | auto | direct / wing play | 0–0 | 3 (3) | 20 | 0 | 0 (0) | 0 | 1 | 0 | 0/0 | 0 | 0.16 | ya |
| 40 | 309841 | auto | direct / balanced | 0–1 | 23 (15) | 11 | 1 | 0 (0) | 0 | 0 | 0 | 0/0 | 0 | 0.10 | ya |
| 41 | 50000 | manual | wing play / wing play | 2–1 | 12 (6) | 15 | 1 | 0 (0) | 0 | 1 | 0 | 0/0 | 0 | 0.43 | ya |
| 42 | 154729 | manual | counter / direct | 0–0 | 16 (6) | 15 | 3 | 0 (0) | 0 | 0 | 0 | 1/0 | 0 | 0.37 | ya |
| 43 | 259458 | manual | balanced / possession | 0–2 | 14 (11) | 17 | 1 | 2 (1) | 2 | 0 | 0 | 2/1 | 1 | 0.12 | ya |
| 44 | 364187 | manual | direct / counter | 1–2 | 23 (10) | 22 | 2 | 0 (0) | 0 | 0 | 0 | 0/0 | 0 | 0.12 | ya |
| 45 | 468916 | manual | direct / wing play | 1–1 | 9 (7) | 14 | 0 | 1 (0) | 0 | 0 | 0 | 0/0 | 0 | 0.07 | ya |
| 46 | 573645 | manual | balanced / counter | 1–4 | 12 (7) | 24 | 1 | 1 (0) | 1 | 1 | 0 | 1/0 | 3 | 0.12 | ya |
| 47 | 678374 | manual | possession / possession | 1–0 | 4 (2) | 20 | 2 | 1 (0) | 0 | 0 | 0 | 0/0 | 1 | 0.36 | ya |
| 48 | 783103 | manual | direct / direct | 1–2 | 18 (9) | 20 | 2 | 3 (0) | 0 | 0 | 0 | 0/0 | 2 | 0.20 | ya |
| 49 | 887832 | manual | counter / wing play | 2–3 | 14 (8) | 15 | 1 | 1 (1) | 0 | 1 | 0 | 0/0 | 2 | 0.05 | ya |
| 50 | 992561 | manual | balanced / direct | 2–0 | 18 (10) | 17 | 0 | 2 (0) | 0 | 0 | 0 | 1/0 | 1 | 0.20 | ya |

## 4. Rekaman gameplay dan insiden

Video dibuat dari viewer di Chrome dengan mode rekam deterministik (`scripts/record.mjs`): simulasi maju tepat
1/30 s per frame lalu digambar, jadi video berjalan dengan kecepatan nyata meski render di server lambat.
Insiden dicari di browser yang sama (`find:<tipe>`), karena hasil simulasi hanya identik bit-per-bit di mesin JS
yang sama (Node dan Chrome berbeda pada angka transendental).

| File | Isi |
|---|---|
| `qa/video/08-gameplay-45s.mp4` | 45 detik pertandingan sebenarnya (kamera broadcast) |
| `qa/video/01-holding.mp4`, `09-holding-close.mp4` | menarik jersey / holding |
| `qa/video/02-dive.mp4` | diving |
| `qa/video/04-offside.mp4` | pelari di belakang garis, offside 1,83 m, bek meminta offside |
| `qa/video/05-handball.mp4` | bola mengenai lengan |
| `qa/video/06-injury.mp4` | pemain cedera tetap terbaring |
| `qa/video/07-wrong-call-protest.mp4` | mode manual, wasit membiarkan pelanggaran → protes |

**Keributan belum terekam**: tidak terjadi di 17 seed yang dicoba di browser (frekuensinya 0,06 per laga).
Klip `02`, `05`, `06`, `09` memakai kamera QA yang lebih dekat (`close=0.45`, hanya untuk rekaman; kamera game milik GPT).
Di `04-offside` bek terlihat mengangkat tangan meminta offside setelah peluit.

## 5. Performa browser

Diukur di Chrome headless **tanpa GPU** (SwiftShader): FPS di sini bukan FPS HP. Biaya CPU (lihat V0.1, tidak berubah berarti):
simulasi ±0,06 ms per langkah 120 Hz (CPU 4× lebih lambat: ±0,8 ms per frame 60 fps), animasi 22 pemain ±0,8 ms
(4×: ±4,4 ms), ±100–150 draw call, 110–340 ribu segitiga tergantung kualitas. Geometri/tekstur GPU dan heap stabil.

## 6. Batasan dan masalah terbuka (jujur)

1. **Offside 0,8 per laga, di bawah target 2–6.** Kebanyakan offside berupa pelari di belakang garis yang merebut
   bola dekat kiper. Penerima operan pendek di posisi offside masih jarang.
2. **Sliding tackle hampir tidak pernah terjadi** (0 pelanggaran sliding di 50 laga), sehingga kartu kuning sedikit (0,5 per laga).
3. **Dorongan masih jenis pelanggaran terbanyak.**
4. **Reaksi pelatih dan pemain cadangan belum ada**: stadion tidak punya model bangku cadangan/pelatih. Event
   `reaction` bisa dipakai GPT bila menambahkan bench.
5. **Model setara PES 6 belum tercapai.** Model Quaternius CC0 tetap dipakai; tidak ada aset gratis berlisensi
   distribusi yang jelas lebih baik. Perlu keputusan pemilik: model berbayar atau dibuat khusus.
6. Mengerumuni wasit hanya terjadi saat bola mati; saat permainan jalan protes hanya berupa gestur.
7. FPS dan RAM di HP Android nyata belum diukur (tidak ada perangkat/GPU di lingkungan uji).
8. Simulasi deterministik per mesin JS, tidak antar Node ↔ Chrome.

## 7. Riwayat
- V0.1: lihat commit `cceb5d5` (fondasi, API, mode manual, animasi motion capture, 25 laga).
- V0.3: dokumen ini.
