# Audit Sumber, Aset dan Lisensi

Tanggal audit: 9 Desember 2026.

## 1. Open Clutch XI — fondasi pertandingan

- Repo: https://github.com/chrisguindon/open-clutch-xi (versi 0.1.1, commit `9760ac9`), Christopher Guindon.
- **Lisensi kode: EPL-2.0** (Eclipse Public License 2.0), tanpa Secondary License.
- Isi yang relevan: simulasi deterministik 120 Hz (bola dengan drag & Magnus, kontrol bola, dribel dengan sentuhan,
  tekel, kiper, tabrakan), aturan Laws of the Game (offside, foul + kartu + advantage, semua restart),
  AI tim berbasis utilitas (peran, pressing, marking, pembawa bola) dan AI kiper, format 3v3/5v5/11v11,
  renderer Three.js WebGL2 (stadion, penonton instanced, lapangan, LOD), animasi skeletal dengan sampler tanpa alokasi.
- Kekurangan yang ditemukan (dari `docs/development/known-issues.md` dan uji kami): satu babak saja, tidak ada
  handball, peluang 11v11 sedikit, tidak ada pemisahan deteksi/keputusan wasit, animasi tendang/tekel/sundul prosedural.

| Aset | Lisensi | Dipakai |
|---|---|---|
| three.js 0.187 | MIT | ya |
| Quaternius Universal Base Characters + Universal Animation Library (player.glb, player_f.glb, hair.glb, anims.glb, tekstur kulit) | CC0 1.0 | ya |
| ambientCG Grass005 (tekstur rumput) | CC0 1.0 | ya |
| flag-icons 7.6 | MIT | disalin, tidak dipakai viewer |
| Freesound (10 suara) | CC0 1.0 | disalin, belum dipakai (audio bukan tugas V0.1) |
| Inter font | OFL 1.1 | tidak dipakai |

Daftar lengkap sumber aset OCXI: [`third-party-assets-ocxi.md`](third-party-assets-ocxi.md).

**Kewajiban EPL-2.0:** file turunan OCXI tetap EPL-2.0, header hak cipta asli dipertahankan, dan setiap modifikasi
dicatat di header ("Modified 2026 for Referee Simulator: …"). Kode sumber file EPL harus tetap tersedia bila
game didistribusikan. EPL bersifat per-file: modul baru yang terpisah (mis. karier/UI milik GPT) boleh berlisensi
lain selama tidak menyalin kode EPL. File baru buatan Claude diberi EPL-2.0 agar seragam (dapat diubah pemilik proyek
untuk file non-turunan). `LICENSE` dan `NOTICE.md` OCXI disertakan di akar repo.

## 2. SoccerViewer — evaluasi model & animasi

- Repo: https://github.com/andrewRowlinson/soccerviewer, Andrew Rowlinson. **Kode: MIT.**
- Aset `match/assets/*.glb` berasal dari GameplayFootball (Bastiaan Konings Schuiling) lewat Google Research Football,
  **domain publik (Unlicense)**; konversi glTF oleh soccerviewer di bawah MIT. Data tracking SkillCorner **tidak** didistribusikan.

### Perbandingan

| | Open Clutch XI (Quaternius) | SoccerViewer (GameplayFootball) |
|---|---|---|
| Skeleton | 65 tulang (jari, bahu, kaki depan) | 13 sendi (tanpa tangan, jari kaki, kepala terpisah) |
| Mesh pemain | ±20 rb segitiga, 3 LOD, kit shader, 2 tubuh | 38 rb segitiga, 1 tubuh, tanpa LOD |
| Animasi | 21 klip umum (jalan/lari/sprint/lompat/jatuh), tanpa tendangan | **293 klip motion capture sepak bola** (oper, tembak, sundul, trap, tekel, sliding, jatuh, bangun, diving kiper, kartu) |

**Keputusan:** model & skeleton Quaternius dipertahankan (lebih ringan per segitiga, LOD, detail tangan untuk
gestur dan geometri handball). **Animasi sepak bola GameplayFootball lebih baik** dan diintegrasikan: 31 klip sumber
di-retarget menjadi 46 klip (`public/assets/anims_football.glb`, 346 KB) oleh `tools/retarget-gf.mjs`, tabel waktu
kontak dari `soccerviewer/match/index.html` (MIT, dikutip dengan atribusi). File sumber `clips.glb` beserta `LICENSE`
dan `THIRD_PARTY_NOTICES.md` soccerviewer disimpan di `tools/third_party/soccerviewer/`.

## 3. Aset yang dilarang

Tidak ada aset FIFA, PES/eFootball, logo klub/federasi, kit resmi, sponsor atau wajah pemain asli. Nama tim nasional
dan bendera dipakai secara deskriptif (seperti OCXI); nama pemain dibuat acak.

## 4. Optimasi Android (V0.1)

- Klip animasi di-bake ke Float32Array 30 fps saat load (tanpa AnimationMixer per frame, tanpa alokasi).
- LOD 3 tingkat + animasi 30 Hz untuk pemain > 75 m dari kamera; penonton billboard instanced.
- Preset `low` otomatis di perangkat sentuh; kualitas adaptif OCXI tersedia (`src/render/adaptive.ts`).
- Total aset web ±5 MB (tanpa audio/bendera); model GLB terkompresi meshopt.
