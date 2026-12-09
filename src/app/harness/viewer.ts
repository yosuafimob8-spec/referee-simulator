/*
 * Referee Simulator — Football Engine viewer (development / QA harness).
 *
 * Shows an AI vs AI match through the Football Engine API. This is NOT the referee UI (that belongs to the
 * Referee Engine / UI team): it has a debug overlay and, in manual mode, a scripted "bot referee" so the
 * engine can be watched end to end. URL parameters:
 *   seed=7 mode=auto|manual half=300 quality=low|medium|high|ultra tod=day|dusk|night speed=1
 *   bot=0|1 (manual mode: let the bot referee decide) hud=0|1 bench=1 (records FPS/heap for QA scripts)
 *
 * Copyright (c) 2026 Referee Simulator contributors.
 * SPDX-License-Identifier: EPL-2.0
 */

import * as THREE from 'three';
import { HumanReferee } from '../../referee/liveController';
import { FootballEngine } from '../../football/engine';
import { Renderer, QUALITY } from '../../render/renderer';
import { MatchView } from '../../render/matchView';
import { loadSurfaceTextures } from '../../render/environment';
import type { TimeOfDay } from '../../render/stadium';
import { CameraRig } from '../../camera/camera';
import { bodyFor } from '../../animation/characters/squad';
import { loadCharacterAssets } from '../../animation/characters/assets';
import { NATIONS } from '../../football/nations';
import type { IncidentEvent } from '../../shared/footballApi';
import type { Quality } from '../../shared/settings';

const q = new URLSearchParams(location.search || location.hash.slice(1));
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const seed = num('seed', Math.floor(Math.random() * 100000));
const squad = 'men' as const;
const useCandidate=q.get('model')==='makehuman';
const human = !q.has('mode') || (q.get('mode') === 'manual' && q.get('bot') === '0');
const mode = human || q.get('mode') === 'manual' ? 'manual' : 'auto';
const half = num('half', 300);
const quality = (q.get('quality') as Quality) || (matchMedia('(pointer: coarse)').matches ? 'low' : 'medium');
const tod = (q.get('tod') as TimeOfDay) || 'day';
const speed = num('speed', 1);
const bot = !human && q.get('bot') !== '0';
const showHud = q.get('hud') !== '0';
const bench = q.get('bench') === '1';

interface QAStats {
  ready: boolean;
  frames: number;
  frameMs: number[];
  heapMB: number[];
  drawCalls: number;
  triangles: number;
  phase: string;
  score: [number, number];
  minute: number;
  errors: string[];
  incidents: number;
  finished: boolean;
  cam: number[];
  malePlayers: number;
  candidatePlayers: number;
  incidentTypes: Record<string,number>;
  simTime: number;
}
const qa: QAStats = { ready: false, frames: 0, frameMs: [], heapMB: [], drawCalls: 0, triangles: 0, phase: '', score: [0, 0], minute: 0, errors: [], incidents: 0, finished: false, cam: [], malePlayers: 0, candidatePlayers:0, incidentTypes: {}, simTime: 0 };
(window as unknown as { __engineQA: QAStats }).__engineQA = qa;
window.addEventListener('error', (e) => qa.errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => qa.errors.push(String((e as PromiseRejectionEvent).reason)));

async function main(): Promise<void> {
  const stage = document.getElementById('stage')!;
  const hud = document.getElementById('hud')!;
  const log = document.getElementById('log')!;
  if (!showHud) {
    hud.style.display = 'none';
    log.style.display = 'none';
  }
  const renderer = new Renderer(stage);
  const engine = new FootballEngine({ seed, refereeMode: mode, halfLengthSeconds: half, formations: pickFormations(seed) });
  const m = engine.match;
  const cam = new CameraRig(m.pitch, stage.clientWidth / Math.max(1, stage.clientHeight));
  renderer.applyQuality(quality, cam.camera);
  const [characters, surface] = await Promise.all([
    loadCharacterAssets(undefined,useCandidate).catch((e) => {
      console.warn('characters unavailable', e);
      return null;
    }),
    loadSurfaceTextures().catch(() => null),
  ]);
  const a = NATIONS[seed % NATIONS.length];
  let b = NATIONS[(seed * 7 + 3) % NATIONS.length];
  if (b.id === a.id) b = NATIONS[(seed + 1) % NATIONS.length];
  m.options.teamNames[0] = a.name;
  m.options.teamNames[1] = b.name;
  if (human && !characters) throw Error('Model karakter 3D gagal dimuat; pertandingan tidak dimulai.');
  const view = new MatchView(m, [a, b], { ...QUALITY[quality] }, tod, characters, { renderer: renderer.renderer, surface }, squad);
  qa.candidatePlayers=view.candidateCount;
  if(useCandidate&&qa.candidatePlayers!==20)throw Error('Expected 20 experimental outfield models, got '+qa.candidatePlayers);
  qa.malePlayers = m.world.players.filter(p=>bodyFor(squad,p.team,p.index)==='m').length;
  renderer.scene.add(view.root);
  const env = view.env;
  renderer.scene.environment = env?.envMap ?? null;
  renderer.scene.environmentIntensity = env?.envIntensity ?? 1;
  renderer.scene.fog = new THREE.FogExp2(tod === 'day' ? 0xb9cde6 : tod === 'dusk' ? 0x5a4a5e : 0x0d1424, tod === 'day' ? 0.0016 : 0.0025);
  renderer.setBloom(tod === 'day' ? 0.1 : 0.25);
  renderer.setGrade(tod);
  renderer.setExposure(tod === 'day' ? 0.85 : 1.1);
  renderer.renderer.compile(renderer.scene, cam.camera);
  document.getElementById('loading')!.remove();
  window.addEventListener('resize', () => {
    renderer.resize();
    cam.setAspect(stage.clientWidth / Math.max(1, stage.clientHeight));
  });

  const lines: string[] = [];
  const say = (s: string) => {
    lines.unshift(s);
    if (lines.length > 14) lines.pop();
    log.textContent = lines.join('\n');
  };
  const queue: IncidentEvent[] = [];
  engine.on('incident', (i) => {
    qa.incidents++;
    qa.incidentTypes[i.type]=(qa.incidentTypes[i.type]??0)+1;
    if (!human && i.type !== 'collision') say(`${i.minute.toFixed(0).padStart(2)}' #${i.id} ${i.type}${describe(i)} [${i.status}]`);
    if (mode === 'manual' && bot) queue.push(i);
  });
  engine.on('incidentResolved', (i) => say(`    #${i.id} → ${i.status}`));
  engine.on('goalAwarded', (g) => say(`GOAL ${m.teamName(g.team)} ${g.score[0]}-${g.score[1]}`));
  engine.on('card', (c) => say(`${c.card.toUpperCase()} card #${c.playerId}`));
  engine.on('phase', (p) => (qa.phase = p.phase));

  const referee = human ? new HumanReferee(engine, view, cam.camera, stage, q.get('assist')!=='0') : null;
  if (human) { hud.style.display = 'none'; log.style.display = 'none'; }
  let last = performance.now();
  let fpsAcc = 0,
    fpsN = 0,
    fps = 0;
  let celebrate = 0;
  const frame = (now: number) => {
    // rAF timestamps can precede performance.now() taken before the first frame: never a negative dt.
    const elapsed = Math.max(0, (now-last)/1000);
    const dt = Math.min(.1,elapsed);
    const simDt = Math.min(.25,elapsed);
    last = now;
    try {
      referee?.beforeStep();
      const alpha = referee?.simulationPaused ? 1 : engine.update(simDt * speed);
      if (mode === 'manual' && bot) botReferee(engine, queue);
      const reviewFrame = referee?.reviewFrame(dt);
      const prev = reviewFrame ?? engine.prevFrame;
      const next = reviewFrame ?? engine.frame;
      const blend = reviewFrame ? 1 : alpha;
      view.hideOfficialsForReview = !!reviewFrame;
      view.interpolate(prev, next, blend);
      celebrate = m.phase === 'goal' ? celebrate + dt : 0;
      if (!referee) cam.update(dt, {
        ball: view.ballPos,
        ballVel: view.ballVel,
        focus: null,
        attackDir: m.world.attackDir(0),
        subject: m.lastScorer !== null && m.phase === 'goal' ? view.playerPos[m.lastScorer] : null,
        players: view.playerPos,
      });
      if (referee) { if (referee.reviewing) referee.updateReviewCamera(); else referee.updateCamera(dt); }
      view.render(prev, next, blend, dt, { humanId: null, passTarget: null, penAim: null, time: now / 1000, showIndicator: false }, cam.camera, m.phase === 'goal' ? 0.8 : 0.1, 0);
      if (q.get('raw') === '1') renderer.renderer.render(renderer.scene, cam.camera);
      else renderer.render(cam.camera);
      referee?.drawCard(renderer.renderer,dt);
    } catch (err) {
      qa.errors.push(String((err as Error)?.stack ?? err));
      throw err;
    }
    // Stats.
    fpsAcc += elapsed;
    fpsN++;
    if (fpsAcc > 0.5) {
      fps = fpsN / fpsAcc;
      fpsAcc = 0;
      fpsN = 0;
    }
    referee?.refresh(dt);
    qa.frames++;
    if (bench) {
      qa.frameMs.push(elapsed * 1000);
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      if (mem && qa.frames % 60 === 0) qa.heapMB.push(mem.usedJSHeapSize / 1048576);
    }
    const info = renderer.renderer.info.render;
    qa.drawCalls = info.calls;
    qa.triangles = info.triangles;
    const c = engine.getClock();
    qa.score = [m.score[0], m.score[1]];
    qa.minute = c.half === 2 ? 45 + c.minute - 45 : c.minute;
    qa.finished = engine.finished;
    qa.simTime = c.simTime;
    qa.ready = true;
    qa.cam = [cam.camera.position.x, cam.camera.position.y, cam.camera.position.z, cam.camera.up.y, cam.camera.quaternion.x, cam.camera.quaternion.y, cam.camera.quaternion.z, cam.camera.quaternion.w, cam.camera.fov, cam.camera.projectionMatrix.elements[5], cam.camera.aspect, view.root.matrixWorld.elements[5], renderer.scene.matrixWorld.elements[5], cam.camera.near, cam.camera.far];
    if (!human && showHud && qa.frames % 6 === 0) {
      const st = m.stats;
      hud.textContent =
        `${m.teamName(0)} ${m.score[0]} – ${m.score[1]} ${m.teamName(1)}   ${c.minute}'${c.regulationOver ? ` +${Math.ceil(c.addedElapsed)} (${c.addedMinutes})` : ''}  H${c.half}\n` +
        `phase ${m.phase}  mode ${mode}${mode === 'manual' ? (bot ? ' (bot ref)' : ' (no ref: engine waits)') : ''}  seed ${seed}\n` +
        `${m.brains[0].formation.name} v ${m.brains[1].formation.name}  shots ${st[0].shots}-${st[1].shots}  fouls ${st[0].fouls}-${st[1].fouls}  off ${m.offsideCount[0]}-${m.offsideCount[1]}\n` +
        `${fps.toFixed(0)} fps  ${info.calls} draws  ${(info.triangles / 1000).toFixed(0)}k tris  ${quality}`;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function pickFormations(s: number): [string, string] {
  const f = ['4-4-2', '4-3-3', '4-2-3-1', '3-5-2'];
  return [f[s % 4], f[(s >> 2) % 4]];
}

function describe(i: IncidentEvent): string {
  switch (i.type) {
    case 'foul':
      return ` ${i.kind} #${i.offenderId}${i.suggestion.card ? ' ' + i.suggestion.card : ''}`;
    case 'offside':
      return ` #${i.playerId} ${i.margin.toFixed(2)} m`;
    case 'handball':
      return ` #${i.playerId} ext ${i.facts.armExtension.toFixed(2)}${i.likelyOffence ? ' OFFENCE?' : ''}`;
    case 'goal':
      return ` team ${i.team}${i.suggestion.valid ? '' : ' (invalid?)'}`;
    case 'ballOut':
      return ` → ${i.suggestion.restart.kind}`;
    default:
      return '';
  }
}

/** Development-only referee: applies the engine's suggestions after a short delay. */
function botReferee(engine: FootballEngine, queue: IncidentEvent[]): void {
  const m = engine.match;
  const t = m.world.time;
  if ((m.phase === 'kickoff' && m.phaseTime > 1) || (m.phase === 'halfTime' && m.phaseTime > 3)) engine.commands.whistleKickoff();
  if (m.phase === 'playing' && engine.getClock().periodDue) engine.commands.endPeriod();
  for (let k = queue.length - 1; k >= 0; k--) {
    const i = queue[k];
    if (i.status !== 'open') {
      queue.splice(k, 1);
      continue;
    }
    if (t - i.time < 0.7) continue;
    queue.splice(k, 1);
    if (i.type === 'goal') (i.suggestion.valid ? engine.commands.awardGoal(i.id) : engine.commands.disallowGoal(i.id)).ok;
    else if (i.type === 'ballOut') engine.commands.confirmRestart(i.id);
    else if (i.type === 'foul') {
      engine.commands.penalise(i.id);
      if (i.suggestion.card) engine.commands.showCard(i.offenderId, i.suggestion.card, 'foul');
    } else if (i.type === 'offside') engine.commands.penalise(i.id);
    else if (i.type === 'handball') (i.likelyOffence ? engine.commands.penalise(i.id) : engine.commands.dismiss(i.id)).ok;
  }
}

main().catch((e) => {
  qa.errors.push(String(e?.stack ?? e));
  const l = document.getElementById('loading');
  if (l) l.textContent = `Error: ${e?.message ?? e}`;
  console.error(e);
});
