/*
 * Referee Simulator — Football Engine viewer (development / QA harness).
 *
 * Shows an AI vs AI match through the Football Engine API. This is NOT the referee UI (that belongs to the
 * Referee Engine / UI team): it has a debug overlay and, in manual mode, a scripted "bot referee" so the
 * engine can be watched end to end. URL parameters:
 *   seed=7 mode=auto|manual half=300 quality=low|medium|high|ultra tod=day|dusk|night speed=1
 *   bot=0|1 (manual mode: let the bot referee decide) hud=0|1 bench=1 (records FPS/heap for QA scripts)
 *   squad=men|mixed|women (men = the realistic MakeHuman body) · served as qa.html (index.html is the game)
 *
 * Copyright (c) 2026 Referee Simulator contributors.
 * SPDX-License-Identifier: EPL-2.0
 */

import * as THREE from 'three';
import { FootballEngine } from '../engine';
import { Renderer, QUALITY } from '../../render/renderer';
import { MatchView } from '../../render/matchView';
import { loadSurfaceTextures } from '../../render/environment';
import type { TimeOfDay } from '../../render/stadium';
import { CameraRig } from '../../camera/camera';
import { loadCharacterAssets } from '../../animation/characters/assets';
import { NATIONS } from '../nations';
import type { IncidentEvent } from '../../shared/footballApi';
import type { Quality } from '../../shared/settings';
import type { SquadMix } from '../../animation/characters/squad';

// Parameters from the query string, or from the #hash (hosts such as a claude.ai artifact pass only a hash).
const q = new URLSearchParams(location.search || location.hash.slice(1));
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const seed = num('seed', Math.floor(Math.random() * 100000));
const mode = q.get('mode') === 'manual' ? 'manual' : 'auto';
const half = num('half', 300);
const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const quality = (q.get('quality') as Quality) || (touch ? 'low' : 'medium');
const tod = (q.get('tod') as TimeOfDay) || 'day';
const speed = num('speed', 1);
const bot = q.get('bot') !== '0';
/** QA: a bot referee that waves away every foul (to record players protesting a wrong decision). */
const badRef = q.get('badref') === '1';
const showHud = q.get('hud') !== '0';
const bench = q.get('bench') === '1';
const closeCam = Math.min(0.7, Math.max(0, num('close', 0)));
const closeCopy = new THREE.PerspectiveCamera();
/** QA close-up of one player (?inspect=<playerId>&orbit=<deg>&dist=<m>): model and animation review. */
const inspect = q.has('inspect') ? num('inspect', 0) : -1;
const orbit = (num('orbit', 30) * Math.PI) / 180;
const inspectDist = num('dist', 3.2);
const squad = (['men', 'mixed', 'women'].includes(q.get('squad') ?? '') ? q.get('squad') : 'men') as SquadMix;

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
  simMs: number[];
  viewMs: number[];
  renderMs: number[];
  gpuMem: Array<[number, number]>;
}
const qa: QAStats = { ready: false, frames: 0, frameMs: [], heapMB: [], drawCalls: 0, triangles: 0, phase: '', score: [0, 0], minute: 0, errors: [], incidents: 0, finished: false, cam: [], simMs: [], viewMs: [], renderMs: [], gpuMem: [] };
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
  if (q.get('cam') === 'dynamic' || q.get('cam') === 'tactical' || q.get('cam') === 'broadcast') cam.mode = q.get('cam') as 'dynamic';
  const [characters, surface] = await Promise.all([
    loadCharacterAssets().catch((e) => {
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
  const view = new MatchView(m, [a, b], { ...QUALITY[quality] }, tod, characters, { renderer: renderer.renderer, surface }, squad);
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
    if (i.type !== 'collision') say(`${i.minute.toFixed(0).padStart(2)}' #${i.id} ${i.type}${describe(i)} [${i.status}]`);
    if (mode === 'manual') queue.push(i);
  });
  engine.on('incidentResolved', (i) => say(`    #${i.id} → ${i.status}`));
  engine.on('goalAwarded', (g) => say(`GOAL ${m.teamName(g.team)} ${g.score[0]}-${g.score[1]}`));
  engine.on('card', (c) => say(`${c.card.toUpperCase()} card #${c.playerId}`));
  engine.on('phase', (p) => (qa.phase = p.phase));

  // QA capture mode (?capture=1): no rAF loop; the recorder calls __skipTo(t) (simulate without drawing)
  // and __frame() (advance exactly 1/30 s and draw), so videos play at real speed whatever the render speed.
  const capture = q.get('capture') === '1';
  const focus = { x: 0, z: 0, on: false };
  (window as unknown as Record<string, unknown>).__skipTo = (t: number) => {
    while (m.world.time < t && !engine.finished) {
      engine.step();
      if (mode === 'manual' && bot) botReferee(engine, queue);
    }
    cam.cut();
    return m.world.time;
  };
  (window as unknown as Record<string, unknown>).__focus = (x: number, z: number) => {
    focus.x = x;
    focus.z = z;
    focus.on = true;
  };
  (window as unknown as Record<string, unknown>).__incidents = () =>
    engine.incidents().map((i) => ({ id: i.id, type: i.type, time: i.time, at: i.at, status: i.status, kind: i.type === 'foul' ? i.kind : '' }));
  let last = performance.now();
  let fpsAcc = 0,
    fpsN = 0,
    fps = 0;
  let celebrate = 0;
  const frame = (now: number, fixedDt?: number) => {
    // rAF timestamps can precede performance.now() taken before the first frame: never a negative dt.
    const dt = fixedDt ?? Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    try {
      renderer.renderer.info.autoReset = false;
      renderer.renderer.info.reset();
      const t0 = performance.now();
      const alpha = engine.update(dt * speed);
      const t1 = performance.now();
      if (mode === 'manual' && bot) botReferee(engine, queue);
      view.interpolate(engine.prevFrame, engine.frame, alpha);
      celebrate = m.phase === 'goal' ? celebrate + dt : 0;
      const fp = focus.on ? new THREE.Vector3(focus.x, 0, focus.z) : null;
      cam.update(dt, {
        ball: fp ? fp.lerp(view.ballPos, 0.35) : view.ballPos,
        ballVel: view.ballVel,
        focus: null,
        attackDir: m.world.attackDir(0),
        subject: m.lastScorer !== null && m.phase === 'goal' ? view.playerPos[m.lastScorer] : null,
        players: view.playerPos,
      });
      // QA recordings only (?close=0.4): render from a copy pulled towards the aim point (gestures readable);
      // the camera rig itself is untouched, so its smoothing is unaffected.
      let viewCam: THREE.PerspectiveCamera = cam.camera;
      if (inspect >= 0 && view.playerPos[inspect]) {
        const p = view.playerPos[inspect];
        const pl = m.world.players[inspect];
        const a = (pl?.facing ?? 0) + orbit;
        closeCopy.copy(cam.camera);
        closeCopy.fov = 40;
        closeCopy.updateProjectionMatrix();
        closeCopy.position.set(p.x + Math.cos(a) * inspectDist, 1.25, p.z + Math.sin(a) * inspectDist);
        closeCopy.lookAt(p.x, 0.95, p.z);
        viewCam = closeCopy;
      } else if (closeCam > 0) {
        closeCopy.copy(cam.camera);
        closeCopy.position.lerp(cam.aim, closeCam);
        closeCopy.lookAt(cam.aim);
        viewCam = closeCopy;
      }
      const t2 = performance.now();
      view.render(engine.prevFrame, engine.frame, alpha, dt, { humanId: null, passTarget: null, penAim: null, time: now / 1000, showIndicator: false }, viewCam, m.phase === 'goal' ? 0.8 : 0.1, 0);
      const t3 = performance.now();
      if (q.get('raw') === '1') renderer.renderer.render(renderer.scene, viewCam);
      else renderer.render(viewCam);
      if (bench) {
        qa.simMs.push(t1 - t0);
        qa.viewMs.push(t3 - t1 - (t2 - t2));
        qa.renderMs.push(performance.now() - t3);
      }
    } catch (err) {
      qa.errors.push(String((err as Error)?.stack ?? err));
      throw err;
    }
    // Stats.
    fpsAcc += dt;
    fpsN++;
    if (fpsAcc > 0.5) {
      fps = fpsN / fpsAcc;
      fpsAcc = 0;
      fpsN = 0;
    }
    qa.frames++;
    if (bench) {
      qa.frameMs.push(dt * 1000);
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      if (mem && qa.frames % 60 === 0) qa.heapMB.push(mem.usedJSHeapSize / 1048576);
      if (qa.frames % 120 === 0) qa.gpuMem.push([renderer.renderer.info.memory.geometries, renderer.renderer.info.memory.textures]);
    }
    const info = renderer.renderer.info.render;
    qa.drawCalls = info.calls;
    qa.triangles = info.triangles;
    const c = engine.getClock();
    qa.score = [m.score[0], m.score[1]];
    qa.minute = c.half === 2 ? 45 + c.minute - 45 : c.minute;
    qa.finished = engine.finished;
    qa.ready = true;
    qa.cam = [cam.camera.position.x, cam.camera.position.y, cam.camera.position.z, cam.camera.up.y, cam.camera.quaternion.x, cam.camera.quaternion.y, cam.camera.quaternion.z, cam.camera.quaternion.w, cam.camera.fov, cam.camera.projectionMatrix.elements[5], cam.camera.aspect, view.root.matrixWorld.elements[5], renderer.scene.matrixWorld.elements[5], cam.camera.near, cam.camera.far];
    if (showHud && qa.frames % 6 === 0) {
      const st = m.stats;
      hud.textContent =
        `${m.teamName(0)} ${m.score[0]} – ${m.score[1]} ${m.teamName(1)}   ${c.minute}'${c.regulationOver ? ` +${Math.ceil(c.addedElapsed)} (${c.addedMinutes})` : ''}  H${c.half}\n` +
        `phase ${m.phase}  mode ${mode}${mode === 'manual' ? (bot ? ' (bot ref)' : ' (no ref: engine waits)') : ''}  seed ${seed}\n` +
        `${m.brains[0].formation.name} v ${m.brains[1].formation.name}  shots ${st[0].shots}-${st[1].shots}  fouls ${st[0].fouls}-${st[1].fouls}  off ${m.offsideCount[0]}-${m.offsideCount[1]}\n` +
        `${fps.toFixed(0)} fps  ${info.calls} draws  ${(info.triangles / 1000).toFixed(0)}k tris  ${quality}`;
    }
    if (!capture) requestAnimationFrame(frame);
  };
  if (capture) {
    (window as unknown as Record<string, unknown>).__frame = () => {
      frame(performance.now(), 1 / 30);
      return m.world.time;
    };
    qa.ready = true;
  } else requestAnimationFrame(frame);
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
    else if (i.type === 'foul' && badRef) engine.commands.dismiss(i.id);
    else if (i.type === 'foul') {
      engine.commands.penalise(i.id);
      if (i.suggestion.card) engine.commands.showCard(i.offenderId, i.suggestion.card, 'foul');
    } else if (i.type === 'offside') engine.commands.penalise(i.id);
    else if (i.type === 'handball') (i.likelyOffence ? engine.commands.penalise(i.id) : engine.commands.dismiss(i.id)).ok;
    else if (i.type === 'dive') {
      engine.commands.penalise(i.id);
      engine.commands.showCard(i.playerId, 'yellow', 'simulation');
    } else if (i.type === 'injury' && i.suggestion.stopPlay) engine.commands.penalise(i.id);
    else if (i.type === 'confrontation') {
      for (const k of i.suggestion.cards) engine.commands.showCard(k.playerId, k.card, 'violent conduct');
      engine.commands.dismiss(i.id);
    }
  }
  if (m.phase === 'playing' || m.phase === 'awaitingDecision') engine.commands.setRefereePosition(m.officials.referee.x, m.officials.referee.z);
}

main().catch((e) => {
  qa.errors.push(String(e?.stack ?? e));
  const l = document.getElementById('loading');
  if (l) l.textContent = `Error: ${e?.message ?? e}`;
  console.error(e);
});
