# Football Engine API — Referee Simulator V0.3

Dokumen ini untuk tim Referee Engine / karier / UI (GPT). Kontraknya ada di
[`src/shared/footballApi.ts`](src/shared/footballApi.ts) (tipe data murni, tanpa Three.js/DOM),
implementasinya di [`src/football/engine.ts`](src/football/engine.ts) (`FootballEngine`).

> Status V0.1: semua tipe dan perintah di bawah sudah ada dan diuji (`tests/engine-api.test.ts`,
> `tests/handball.test.ts`, `tests/offside-incident.test.ts`). Batasan yang diketahui ada di bagian akhir.

## 1. Memulai

```ts
import { FootballEngine } from './src/football/engine';

const engine = new FootballEngine({
  seed: 42,                 // sama seed = pertandingan sama (deterministik)
  refereeMode: 'manual',    // 'auto' = engine memutuskan sendiri; 'manual' = wasit (pemain) memutuskan
  halfLengthSeconds: 300,   // detik nyata per babak (default 300 = 2 × 5 menit)
  difficulty: 'hard',       // kecerdasan AI kedua tim
  teamNames: ['Garuda', 'Harimau'],
  formations: ['4-3-3', '4-4-2'], // '4-4-2' | '4-3-3' | '4-2-3-1' | '3-5-2'
  halfTimeBreak: 4,         // detik jeda babak (mode auto)
  replaySeconds: 25,        // panjang ring buffer replay
  replayRate: 60,           // Hz rekaman replay
});

engine.on('incident', (i) => referee.onIncident(i));

// di loop requestAnimationFrame:
const alpha = engine.update(frameDtSeconds); // langkah tetap 120 Hz, mengembalikan alpha interpolasi
```

- `engine.update(dt)` — maju dengan waktu frame bebas; di dalamnya langkah tetap 1/120 s (maks 14 langkah/frame).
- `engine.step()` — tepat satu langkah 1/120 s (untuk tes / simulasi cepat headless).
- `engine.finished` — `true` setelah peluit akhir.
- `engine.prevFrame`, `engine.frame` — dua snapshot render terakhir; berikan ke `MatchView.interpolate(prev, cur, alpha)`.

### Koordinat & satuan
Meter, detik, radian. **x** sepanjang lapangan (0 = garis tengah), **z** selebar lapangan, **y** ke atas.
Lapangan 11v11: 105 × 68 m. Tim 0 menyerang **+x** di babak pertama; tim bertukar sisi di babak kedua —
selalu baca `MatchState.teams[t].attackDir`. `facing` = `atan2(z, x)`.

## 2. Mode wasit

| | `auto` | `manual` |
|---|---|---|
| Deteksi insiden | ya (event `incident`, status sudah diputuskan) | ya (status `open`) |
| Foul / offside / handball | engine meniup & memberi restart (+kartu, advantage) | **permainan jalan terus** sampai wasit memanggil `penalise` / `playAdvantage` / `dismiss`; kalau tidak ada keputusan, insiden `expired` setelah 8 s permainan atau saat restart berikutnya diambil |
| Gol | langsung disahkan | bola mati, fase `awaitingDecision` sampai `awardGoal` / `disallowGoal` |
| Bola keluar | restart otomatis | fase `awaitingDecision` sampai `confirmRestart` (boleh override, mis. korner ↔ tendangan gawang) |
| Kick-off | otomatis | menunggu `whistleKickoff()` |
| Akhir babak | otomatis saat waktu habis | event `periodDue`, menunggu `endPeriod()` |
| Kartu | otomatis dari beratnya pelanggaran | hanya lewat `showCard()` |

Engine **tidak pernah** membuat keputusan akhir di mode manual (dijaga tes "never decides by itself").
Di mode auto perintah wasit tetap diterima, jadi mode "assisted" bisa dibangun di atasnya.

## 3. Snapshot state

```ts
const s: MatchState = engine.getState();   // objek data biasa, bisa di-JSON-kan
```

| Field | Keterangan |
|---|---|
| `phase` | `kickoff` · `playing` · `stoppage` · `restart` · `awaitingDecision` · `goal` · `replay` · `halfTime` · `fullTime` |
| `refereeMode` | `auto` / `manual` |
| `clock` | `MatchClock` (lihat §4) |
| `teams[2]` | `TeamState`: nama, `attackDir`, skor, formasi, statistik (tembakan, operan, foul, korner, offside, penguasaan) |
| `players[22]` | `PlayerState` |
| `ball` | `BallState` |
| `possession` | tim yang menguasai bola atau `null` |
| `pendingRestart` | restart yang sedang disiapkan (`RestartDecision`) |
| `openIncidents` | insiden yang menunggu keputusan (manual) |
| `pitch` | geometri lapangan |

`getState()` mengalokasi objek baru — panggil 5–20 Hz untuk UI/AI wasit, bukan per frame render.
Untuk posisi per frame gunakan `engine.frame` (Float32Array, tanpa alokasi; offset di `PF` pada `src/football/frames.ts`).

### PlayerState
`id, team, index (0 = kiper), number, name, role ('GK'|'DEF'|'MID'|'FWD'), isGoalkeeper, pos {x,y,z}, vel {x,z},
facing, speed, action, actionTime, hasBall, stamina, yellowCards, sentOff, inOffsidePosition`.

`action`: `locomotion, shot, pass, tackle, slide, stumble, dive, hold, throw, celebrate, header, skill, dejected, gkReady, fallen`.
`inOffsidePosition` hanya geometri Law 11.1 (bukan pelanggaran).

### BallState
`pos, vel, spin, speed, heldBy, controlledBy, lastTouchPlayer, lastTouchTeam, outOfPlay`.

## 4. MatchClock

```ts
const c = engine.getClock();
// { half: 1|2, minute, second, addedMinutes, addedElapsed, regulationOver, periodDue, running, simTime, halfLengthSeconds }
```
- `minute` 0–45 di babak 1, 45–90 di babak 2 (bagian regulasi). Saat `regulationOver`, tampilkan
  `45+⌈addedElapsed⌉` / `90+…`.
- `addedMinutes` ditentukan engine saat regulasi habis, dari waktu yang hilang (min 1, maks 6). Event `regulationOver`.
- `periodDue` = regulasi + tambahan habis. Event `periodDue`. Mode manual: panggil `endPeriod()`.
- Jam berjalan setengah kecepatan saat bola mati (perilaku Open Clutch XI), sehingga babak pendek tidak habis oleh restart.

## 5. Insiden (deteksi, bukan keputusan)

Semua insiden punya:
```ts
{ id, time /*detik simulasi*/, minute, half, at {x,z}, replayWindow {from,to}, status }
```
`status`: `open` (menunggu wasit) · `penalised` (dihukum / gol disahkan / restart diberikan) · `advantage` ·
`dismissed` (tidak ada pelanggaran / gol dianulir) · `expired` (tidak diputuskan).
`suggestion` = keputusan yang akan diambil engine di mode auto (pembanding untuk penilaian Referee Engine).

| Tipe | Isi penting |
|---|---|
| `FoulEvent` | `kind: tackle | slideTackle | trip | push | secondTouch`, `offenderId`, `victimId`, `facts {slide, fromBehind (-1 depan … +1 belakang), tacklerSpeed, ballPlayedFirst, insidePenaltyArea}`, `context {promisingAttack, dogso, advantagePossible}`, `suggestion {restart, severity: careless|reckless|excessive, card}` |
| `OffsideEvent` | `playerId`, `passerId`, `passAt`, `playerXAtPass`, `offsideLineX`, `margin` (m, + = offside), `suggestion.restart` (tendangan bebas tidak langsung di titik keterlibatan) |
| `HandballEvent` | `playerId`, `facts {arm, ballHeight, armExtension 0–1, ballSpeed, distanceFromKick, deliberate, insidePenaltyArea}`, `likelyOffence`, `suggestion {restart, card}` |
| `CollisionEvent` | `playerA`, `playerB`, `impulse` (m/s), `playerDown`, `ballNearby` — fakta saja, `suggestion: null` |
| `GoalEvent` | `team`, `scorerId`, `ownGoal`, `checks {fromIndirectRestart, fromThrowIn, offsideInPhase, handballInPhase, foulInPhase}` (id insiden terbuka di fase serangan itu), `suggestion {valid, restartIfDisallowed}` |
| `BallOutEvent` | `line: touch | goal`, `lastTouchPlayer`, `suggestion.restart` |
| `FoulEvent` kind `holding` | menarik jersey / memegang; `holding {duration, slowdown, offBall, pulledDown}` |
| `DiveEvent` | diving: `playerId`, `facts {nearestId, nearestDistance, contact: false, lastContactAgo, insidePenaltyArea}`, saran IFK + kuning |
| `InjuryEvent` | pemain cedera tetap terbaring: `playerId`, `causeId`, `severity: knock | serious`, `suggestion.stopPlay` |
| `ConfrontationEvent` | keributan: `playerIds`, `violent`, `instigatorId`, `victimId`, saran kartu |
| `WhistleEvent` | wasit meniup peluit tanpa keputusan (`whistle()`), saran drop ball |

Catatan penting:
- Handball memakai **geometri lengan yang nyata di simulasi** (`Player.armL/armR/armUp`), dan pose lengan yang sama
  ditampilkan animasi, jadi replay memperlihatkan apa yang dideteksi. Kiper di kotak penaltinya sendiri tidak dideteksi.
- Pelanggaran `push` berasal dari benturan badan yang menjatuhkan lawan; `trip` dari tekel berdiri yang meleset
  mengenai kaki. Keduanya hanya aktif di aturan Standard (11v11).
- `CollisionEvent` hanya dilaporkan bila benturan cukup keras (≥ 3,5 m/s) atau ada pemain jatuh.

## 6. Perintah wasit — `engine.commands`

Semua mengembalikan `{ ok: boolean, reason?: string }`; penolakan juga memicu event `commandRejected`.

| Perintah | Kapan |
|---|---|
| `whistleKickoff()` | fase `kickoff` (setiap babak & setelah gol). Di `halfTime` memulai babak kedua. |
| `whistle()` | **kapan saja saat bola hidup.** Bola mati, `WhistleEvent` dibuka (id di `reason`). Lalu `penalise(id insiden)`, `showCard`, atau `confirmRestart(whistleId, restart?)` (default drop ball). |
| `setRefereePosition(x, z)` | posisi wasit (pemain) — supaya pemain bisa datang memprotes. Bukan keputusan. |
| `penalise(id, override?)` | foul/offside/handball yang `open` atau `advantage`. Menghentikan permainan dan memberi restart saran (atau `override`, mis. `{ kind: 'penalty' }`). Bisa juga saat bola mati menunggu keputusan (pelanggaran sebelumnya menang atas gol/bola keluar). |
| `playAdvantage(id)` | foul/handball `open` saat bola hidup. Kalau keuntungan tidak terjadi, panggil `penalise(id)` kemudian. |
| `dismiss(id)` | tidak ada pelanggaran. |
| `awardGoal(id)` / `disallowGoal(id, restart?)` | fase `awaitingDecision` untuk `GoalEvent`. |
| `confirmRestart(id, override?)` | fase `awaitingDecision` untuk `BallOutEvent`. |
| `stopPlay(restart, reason?)` | menghentikan permainan kapan saja (cedera, dll.). `kind: 'dropBall'` didukung. |
| `showCard(playerId, 'yellow'|'red', reason, restart?)` | kapan saja sebelum peluit akhir. Bila bola hidup, permainan dihentikan dulu. Kuning kedua = merah. |
| `endPeriod(force?)` | setelah `regulationOver` (atau `force`). Babak 1 → `halfTime`, babak 2 → `fullTime`. |

`RestartDecision = { kind: 'kickoff'|'throwIn'|'corner'|'goalKick'|'freeKick'|'penalty'|'dropBall', team, at?, indirect? }`.
Tanpa `at`, engine menempatkan restart sesuai Laws (titik penalti, busur sudut, kotak gawang…).

Contoh wasit sederhana (lihat juga bot di `src/football/harness/viewer.ts`):
```ts
engine.on('incident', (i) => queue.push(i));
// setelah engine.update(dt):
for (const i of queue.splice(0)) {
  if (i.status !== 'open') continue;
  if (i.type === 'goal') i.suggestion.valid ? engine.commands.awardGoal(i.id) : engine.commands.disallowGoal(i.id);
  else if (i.type === 'ballOut') engine.commands.confirmRestart(i.id);
  else if (i.type === 'foul' || i.type === 'offside') engine.commands.penalise(i.id);
}
```
Kirim perintah setelah `update()`, bukan dari dalam handler event, agar urutan langkah tetap deterministik.

## 7. Event lain — `engine.on(...)`

| Event | Payload |
|---|---|
| `incident` / `incidentResolved` | `IncidentEvent` |
| `phase` | `{ phase, prev }` |
| `regulationOver` | `{ half, addedMinutes }` |
| `periodDue` | `{ half }` |
| `goalAwarded` | `{ team, scorerId, ownGoal, score }` |
| `card` | `{ playerId, team, card, reason }` |
| `restartTaken` | `{ kind, team, takerId }` |
| `kick` | `{ playerId, kind, speed }` (untuk suara/kamera) |
| `whistle` | `{ kind: 'short'|'long'|'final' }` |
| `fullTime` | `{ score }` |
| `commandRejected` | `{ command, reason }` |
| `reaction` | `PlayerReaction { kind: appeal | protest | innocent | crowdReferee | confront | cardDismay | celebrateDecision, playerIds, team, intensity, incidentId, decisionCorrect }` — sudah terlihat di animasi; untuk suara/kamera/penilaian |

### Bukti tanpa membocorkan jawaban

`engine.evidence(id)` → `IncidentEvidence { id, type, time, minute, half, at, replayWindow, playerIds }`.
Tidak berisi `suggestion`, `likelyOffence`, `severity`, kartu, atau `contact`. Tampilkan **hanya ini** ke pemain;
pakai `IncidentEvent` lengkap (event `incident`) hanya untuk menilai keputusan setelahnya. `playerIds` diurutkan
menurut id sehingga urutannya tidak menunjukkan siapa pelanggarnya.

### Reaksi terhadap keputusan
Setelah keputusan (auto atau perintah wasit), engine membandingkan dengan fakta. Keputusan salah →
3–4 pemain tim yang dirugikan mendatangi `setRefereePosition` dan protes (`crowdReferee`, `decisionCorrect: false`);
keputusan benar → satu-dua keluhan kecil. Diving yang diberi tendangan bebas untuk tim penyelam (lewat `stopPlay`)
dihitung sebagai wasit tertipu.

## 8. Replay buffer — `engine.replay`

```ts
const r = engine.replay.range();           // { from, to } detik simulasi di ring buffer (default 25 s @ 60 Hz)
const f = new Frame(22);                   // dari src/football/frames.ts, buat sekali lalu pakai ulang
engine.replay.sample(t, f);                // interpolasi, tanpa alokasi
engine.replay.clips();                     // klip tersimpan per insiden: { key (=id insiden), from, to, ready, frames }
engine.replay.sampleClip(incidentId, t, f);
engine.replay.pin(key, from, to);          // simpan rentang sendiri
```
Engine otomatis menyimpan klip untuk setiap foul, offside, handball dan gol (4 s sebelum s/d 2 s sesudah,
6 slot, yang paling lama tidak dipakai diganti). Klip `ready` setelah permainan mencapai `to`.
Untuk menggambar replay: `view.interpolate(fA, fB, alpha)` lalu `view.render(...)` seperti frame live.
Memori: ±3,4 MB ring + ±4,3 MB klip (prealokasi, tidak tumbuh).

Layout `Frame`: `time`; `ball` = `[x, y, z, qx, qy, qz, qw, held, vx, vy, vz]`; `players` = 21 float per pemain
dengan offset `PF` (`X, Y, Z, Facing, Anim, AnimTime, Speed, …, ArmL, ArmR, ArmUp`).

## 9. Integrasi render

```ts
const view = new MatchView(engine.match, [homeIdentity, awayIdentity], QUALITY.medium, 'day', characters, { renderer, surface }, 'mixed');
scene.add(view.root);
// per frame:
view.interpolate(engine.prevFrame, engine.frame, alpha);
cameraRig.update(dt, { ball: view.ballPos, ballVel: view.ballVel, focus: null, attackDir: engine.match.world.attackDir(0), players: view.playerPos });
view.render(engine.prevFrame, engine.frame, alpha, dt, viewState, camera, excitement, 0);
```
Viewer uji lengkap: `npm run dev` lalu buka `/?seed=7&mode=manual&bot=1&quality=medium`.

## 10. Batasan V0.1 yang diketahui

- Drop ball disederhanakan menjadi tendangan bebas tidak langsung untuk tim yang ditunjuk.
- Tidak ada pergantian pemain; kiper tidak pernah dikartu merah (tidak ada kiper cadangan — warisan Open Clutch XI).
- Holding, menarik baju, simulasi (diving) belum dimodelkan.
- `deliberate` handball selalu `false` (AI tidak pernah sengaja memegang bola).
- Offside: satu sentuhan lawan mana pun mereset (penyederhanaan "deliberate play" Law 11).
- Lihat `QA_REPORT.md` untuk angka hasil uji dan masalah kualitas yang masih terbuka.

## Riwayat perubahan
- **0.1.0** — versi awal kontrak.
- **0.3.0** — tipe insiden `dive`, `injury`, `confrontation`, `whistle`; foul `holding`; `OffsideEvent.involvement`;
  perintah `whistle()` dan `setRefereePosition()`; `engine.evidence(id)`; event `reaction`. Semua tambahan, tidak ada yang dihapus.
- Catatan: simulasi deterministik per mesin JavaScript (Node dan Chrome bisa berbeda di bit terakhir fungsi matematika).
