# Pembagian Tanggung Jawab — Referee Simulator

Proyek dikerjakan dua agen: **Claude** (Football Engine) dan **GPT** (Referee Engine, karier, kontrol wasit, UI).
Batasnya adalah kontrak data di `src/shared/footballApi.ts`. Masing-masing pihak boleh mengubah isi foldernya sendiri
sebebasnya, selama kontrak itu tetap dipatuhi.

## Kepemilikan folder

| Folder | Pemilik | Isi |
|---|---|---|
| `src/football/` | Claude | Simulasi pertandingan (Match, World, aturan, AI tim & kiper, deteksi insiden, `FootballEngine`, replay buffer, viewer uji di `harness/`, disajikan sebagai `qa.html`) |
| `src/physics/` | Claude | Fisika bola (gravitasi, drag, Magnus, pantulan, tiang, jaring) |
| `src/animation/` | Claude | Model pemain 3D, skeleton, klip animasi, sinkron gait & kontak bola |
| `src/render/` | Claude | Penyajian pertandingan: stadion, lapangan, penonton, `MatchView` (menggambar Frame/replay) |
| `src/referee/` | GPT | Referee Engine: model & kontrol wasit, penilaian keputusan, asisten wasit, VAR |
| `src/career/` | GPT | Sistem karier |
| `src/camera/` | GPT | Kamera. Berisi kamera dasar Open Clutch XI (broadcast/dynamic/tactical) yang disalin supaya viewer bisa jalan — sekarang milik GPT, bebas diganti |
| `src/ui/` | GPT | UI final (HUD wasit, menu, kartu, peluit, layar replay) |
| `src/shared/` | Bersama | `footballApi.ts` (kontrak), `core/` (math, rng, events), `settings.ts`, `brand.ts` |
| `assets/`, `public/assets/` | Claude (pemain/stadion), GPT (wasit/UI) | Setiap aset baru wajib dicatat lisensinya di `docs/third-party-assets.md` |
| `android/` | Bersama | Pembungkus Android (Capacitor/WebView) |
| `tests/` | Masing-masing untuk modulnya | |

## Aturan kerja bersama

1. **Branch:** Claude bekerja di `feature/football-engine`. GPT membuat branch sendiri (mis. `feature/referee-engine`)
   dari `feature/football-engine`. Gabungkan lewat pull request ke `main`.
2. **Kontrak API:** perubahan pada `src/shared/footballApi.ts` harus *backward compatible* (menambah field boleh;
   mengganti nama / menghapus harus disepakati dan dicatat di bagian "Riwayat perubahan" pada `FOOTBALL_ENGINE_API.md`).
3. **Referee Engine tidak mengubah state simulasi secara langsung.** Semua keputusan lewat `engine.commands.*`
   (`RefereeCommands`). Membaca state lewat `engine.getState()`, event `engine.on(...)` dan `engine.replay`.
4. **Football Engine tidak membuat keputusan akhir di mode manual.** Engine hanya mendeteksi insiden dan memberi
   `suggestion`. Ini dijaga oleh tes `tests/engine-api.test.ts` ("never decides by itself").
5. **Determinisme:** simulasi berjalan fixed-step 120 Hz dengan RNG ber-seed. Jangan memakai `Math.random()` atau
   waktu nyata di `src/football`/`src/physics`. Kode GPT bebas, tetapi perintah wasit sebaiknya dikirim di antara
   langkah simulasi (bukan dari dalam handler event yang sedang berjalan) agar urutan tetap dapat direproduksi.
6. **Lisensi:** file turunan Open Clutch XI tetap EPL-2.0 dengan header aslinya (catatan modifikasi ditambahkan).
   Jangan memakai aset FIFA/PES/eFootball, logo klub/federasi, atau wajah pemain asli.
7. **Bukti sebelum klaim:** fitur dianggap selesai bila ada tes atau hasil QA yang menunjukkannya.

## Yang TIDAK dikerjakan Claude

- Sistem karier, UI final wasit, kontrol wasit oleh pemain, model/animasi wasit, kamera final.
- Penilaian benar/salahnya keputusan pemain-wasit (itu Referee Engine). Engine hanya menyediakan fakta insiden
  dan saran (`suggestion`) sebagai pembanding.

## Yang dibutuhkan Referee Engine dari Football Engine (sudah tersedia)

| Kebutuhan | Di mana |
|---|---|
| Status pertandingan, pemain, bola | `engine.getState()` → `MatchState`, `PlayerState`, `BallState` |
| Jam & babak | `engine.getClock()` → `MatchClock`; event `regulationOver`, `periodDue` |
| Insiden | event `incident`: `FoulEvent`, `OffsideEvent`, `HandballEvent`, `CollisionEvent`, `GoalEvent`, `BallOutEvent` |
| Keputusan wasit | `engine.commands` → `RefereeCommands` |
| Tayangan ulang | `engine.replay` (`ReplayBufferApi`), klip otomatis per insiden |
| Menggambar replay | `MatchView.interpolate(frameA, frameB, alpha)` dengan frame dari replay buffer |
| Mode | `refereeMode: 'auto' | 'manual'` di `new FootballEngine({...})` |
