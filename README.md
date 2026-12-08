# Referee Simulator

Simulasi wasit sepak bola 3D untuk Android (WebGL2, TypeScript, Three.js).

- **Football Engine** (Claude): pertandingan AI vs AI 11 lawan 11, fisika, animasi, deteksi insiden — `src/football`, `src/physics`, `src/animation`, `src/render`.
- **Referee Engine, karier, kamera, UI** (GPT): `src/referee`, `src/career`, `src/camera`, `src/ui`.

Dokumen:
- [docs/FOOTBALL_ENGINE_API.md](docs/FOOTBALL_ENGINE_API.md) — API untuk Referee Engine
- [docs/TEAM_RESPONSIBILITIES.md](docs/TEAM_RESPONSIBILITIES.md) — pembagian tugas dan aturan kerja
- [docs/QA_REPORT.md](docs/QA_REPORT.md) — hasil pengujian
- [docs/AUDIT.md](docs/AUDIT.md) — audit sumber dan lisensi

## Menjalankan

```bash
npm ci
npm run dev        # viewer engine: http://localhost:5173/?seed=7&mode=auto
npm test           # tes unit & skenario
SOAK=1 npx vitest run tests/tools/soak.test.ts   # 20+ pertandingan penuh (QA)
npm run build      # build statis di dist/
```

Parameter viewer: `seed`, `mode=auto|manual`, `bot=0|1`, `half` (detik per babak), `quality=low|medium|high|ultra`, `tod=day|dusk|night`, `speed`.

## Lisensi

Football Engine diturunkan dari [Open Clutch XI](https://github.com/chrisguindon/open-clutch-xi) (EPL-2.0, Christopher Guindon).
File turunan tetap EPL-2.0 — lihat [LICENSE](LICENSE) dan [NOTICE.md](NOTICE.md). Aset pihak ketiga dan lisensinya: [docs/AUDIT.md](docs/AUDIT.md).
