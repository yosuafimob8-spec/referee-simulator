/*
 * Referee Simulator — headless match soak harness (QA).
 * Plays full AI-vs-AI 11v11 matches through the public FootballEngine API and measures football
 * (goals, shots, fouls, offsides, handballs), robustness (NaN, exceptions, stuck players / ball / phases)
 * and cost (simulation speed, AI time, heap).
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { FootballEngine } from '../../src/football/engine';
import { Anim } from '../../src/football/player';
import { SIM_PROFILE } from '../../src/football/match';
import type { IncidentEvent, RefereeMode } from '../../src/shared/footballApi';

export interface SoakResult {
  seed: number;
  mode: RefereeMode;
  formations: [string, string];
  styles: [string, string];
  score: [number, number];
  halves: number;
  finished: boolean;
  simSeconds: number;
  wallMs: number;
  speedX: number;
  aiMsPerSimSecond: number;
  shots: number;
  shotsOnTarget: number;
  passes: number;
  passCompletion: number;
  fouls: Record<string, number>;
  foulsTotal: number;
  penalties: number;
  yellow: number;
  red: number;
  offsides: number;
  handballs: number;
  handballOffences: number;
  collisions: number;
  dives: number;
  injuries: number;
  confrontations: number;
  violentConduct: number;
  reactions: Record<string, number>;
  corners: number;
  throwIns: number;
  goalKicks: number;
  freeKicks: number;
  goalsDisallowed: number;
  nanSteps: number;
  exceptions: string[];
  /** Longest continuous "wants to move but can't" episode of any player (s). */
  maxStuckPlayer: number;
  stuckEpisodes: number;
  /** Longest time the ball was loose and still during play (s). */
  maxBallIdle: number;
  /** Longest single non-playing phase (s), excluding half-time. */
  maxDeadPhase: number;
  deadSeconds: number;
  /** Seconds each animation state was shown (sum over players), for animation coverage. */
  animSeconds: Record<string, number>;
  heapStartMB: number;
  heapEndMB: number;
  incidentsByType: Record<string, number>;
}

const ANIM_NAMES = Object.keys(Anim).filter((k) => isNaN(Number(k)));

export function runSoak(seed: number, mode: RefereeMode, halfLengthSeconds: number, formations: [string, string]): SoakResult {
  const gc = (globalThis as { gc?: () => void }).gc;
  gc?.();
  const heapStart = process.memoryUsage().heapUsed;
  const e = new FootballEngine({ seed, refereeMode: mode, halfLengthSeconds, formations, halfTimeBreak: 2 });
  const m = e.match;
  const w = m.world;
  const r: SoakResult = {
    seed,
    mode,
    formations: [m.brains[0].formation.name, m.brains[1].formation.name],
    styles: [m.brains[0].style.name, m.brains[1].style.name],
    score: [0, 0],
    halves: 0,
    finished: false,
    simSeconds: 0,
    wallMs: 0,
    speedX: 0,
    aiMsPerSimSecond: 0,
    shots: 0,
    shotsOnTarget: 0,
    passes: 0,
    passCompletion: 0,
    fouls: {},
    foulsTotal: 0,
    penalties: 0,
    yellow: 0,
    red: 0,
    offsides: 0,
    handballs: 0,
    handballOffences: 0,
    collisions: 0,
    dives: 0,
    injuries: 0,
    confrontations: 0,
    violentConduct: 0,
    reactions: {},
    corners: 0,
    throwIns: 0,
    goalKicks: 0,
    freeKicks: 0,
    goalsDisallowed: 0,
    nanSteps: 0,
    exceptions: [],
    maxStuckPlayer: 0,
    stuckEpisodes: 0,
    maxBallIdle: 0,
    maxDeadPhase: 0,
    deadSeconds: 0,
    animSeconds: {},
    heapStartMB: heapStart / 1048576,
    heapEndMB: 0,
    incidentsByType: {},
  };
  const queue: IncidentEvent[] = [];
  e.on('incident', (i) => {
    r.incidentsByType[i.type] = (r.incidentsByType[i.type] ?? 0) + 1;
    if (i.type === 'foul') r.fouls[i.kind] = (r.fouls[i.kind] ?? 0) + 1;
    if (i.type === 'offside') r.offsides++;
    if (i.type === 'handball') {
      r.handballs++;
      if (i.likelyOffence) r.handballOffences++;
    }
    if (i.type === 'collision') r.collisions++;
    if (i.type === 'dive') r.dives++;
    if (i.type === 'injury') r.injuries++;
    if (mode === 'manual') queue.push(i);
  });
  e.on('card', (c) => (c.card === 'yellow' ? r.yellow++ : r.red++));
  e.on('reaction', (x) => (r.reactions[x.kind] = (r.reactions[x.kind] ?? 0) + 1));
  m.events.on('incident', (i) => {
    if (i.type === 'confrontation') {
      r.confrontations++;
      if (i.violent) r.violentConduct++;
    }
  });
  e.on('incidentResolved', (i) => {
    if (i.type === 'confrontation') {
      r.confrontations++;
      if (i.violent) r.violentConduct++;
    }
  });
  e.on('restartTaken', (x) => {
    if (x.kind === 'penalty') r.penalties++;
    if (x.kind === 'throwIn') r.throwIns++;
    if (x.kind === 'goalKick') r.goalKicks++;
    if (x.kind === 'freeKick') r.freeKicks++;
  });
  e.on('incidentResolved', (i) => {
    if (i.type === 'goal' && i.status === 'dismissed') r.goalsDisallowed++;
  });
  m.events.on('incident', (i) => {
    if (i.type === 'goal' && i.status === 'dismissed') r.goalsDisallowed++;
  });

  const stuck = new Float32Array(w.players.length);
  let ballIdle = 0;
  let phaseDead = 0;
  SIM_PROFILE.enabled = true;
  SIM_PROFILE.aiMs = 0;
  const t0 = performance.now();
  const dt = 1 / 120;
  const maxSteps = Math.round((halfLengthSeconds * 2 + 600) * 120);
  let steps = 0;
  try {
    while (!e.finished && steps < maxSteps) {
      e.step();
      steps++;
      // --- referee bot for manual mode (decides like the engine would, after a human-like delay) ---
      if (mode === 'manual') {
        if (steps % 30 === 0) e.commands.setRefereePosition(m.officials.referee.x, m.officials.referee.z);
        const ph = m.phase;
        if ((ph === 'kickoff' && m.phaseTime > 0.8) || (ph === 'halfTime' && m.phaseTime > 2)) m.refWhistleKickoff();
        if (ph === 'playing' && e.getClock().periodDue) m.refEndPeriod();
        for (let k = queue.length - 1; k >= 0; k--) {
          const i = queue[k];
          if (i.status !== 'open') {
            queue.splice(k, 1);
            continue;
          }
          if (w.time - i.time < 0.6) continue; // reaction time
          queue.splice(k, 1);
          if (i.type === 'goal') (i.suggestion.valid ? e.commands.awardGoal(i.id) : e.commands.disallowGoal(i.id)).ok;
          else if (i.type === 'ballOut') e.commands.confirmRestart(i.id);
          else if (i.type === 'foul') {
            if (i.context.advantagePossible && i.suggestion.restart.kind !== 'penalty') e.commands.playAdvantage(i.id);
            else e.commands.penalise(i.id);
            if (i.suggestion.card) e.commands.showCard(i.offenderId, i.suggestion.card, 'foul');
          } else if (i.type === 'offside') e.commands.penalise(i.id);
          else if (i.type === 'handball') (i.likelyOffence ? e.commands.penalise(i.id) : e.commands.dismiss(i.id)).ok;
          else if (i.type === 'dive') {
            e.commands.penalise(i.id);
            e.commands.showCard(i.playerId, 'yellow', 'simulation');
          } else if (i.type === 'injury') {
            if (i.suggestion.stopPlay) e.commands.penalise(i.id);
          } else if (i.type === 'confrontation') {
            for (const k of i.suggestion.cards) e.commands.showCard(k.playerId, k.card, 'violent conduct');
            e.commands.dismiss(i.id);
          }
        }
      }
      // --- health checks ---
      const b = w.ball.pos;
      let bad = !Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.z);
      const playing = m.phase === 'playing';
      for (const p of w.players) {
        if (!Number.isFinite(p.pos.x) || !Number.isFinite(p.pos.z) || !Number.isFinite(p.y)) bad = true;
        if (playing && !p.sentOff) {
          const name = ANIM_NAMES[p.anim] ?? String(p.anim);
          r.animSeconds[name] = (r.animSeconds[name] ?? 0) + dt;
          const wants = p.intent > 0.5 && p.anim === Anim.Locomotion;
          if (wants && p.speed < 0.3) {
            stuck[p.id] += dt;
            if (stuck[p.id] > r.maxStuckPlayer) r.maxStuckPlayer = stuck[p.id];
          } else {
            if (stuck[p.id] > 2) r.stuckEpisodes++;
            stuck[p.id] = 0;
          }
        }
      }
      if (bad) r.nanSteps++;
      if (playing && w.controllerId === null && w.ball.heldBy === null && w.ball.speed < 0.2) {
        ballIdle += dt;
        r.maxBallIdle = Math.max(r.maxBallIdle, ballIdle);
      } else ballIdle = 0;
      if (!playing && m.phase !== 'halfTime' && m.phase !== 'fullTime') {
        phaseDead = m.phaseTime;
        r.deadSeconds += dt;
        r.maxDeadPhase = Math.max(r.maxDeadPhase, phaseDead);
      }
    }
  } catch (err) {
    r.exceptions.push(String((err as Error)?.stack ?? err).slice(0, 600));
  }
  SIM_PROFILE.enabled = false;
  r.wallMs = performance.now() - t0;
  r.simSeconds = steps * dt;
  r.speedX = r.simSeconds / (r.wallMs / 1000);
  r.aiMsPerSimSecond = SIM_PROFILE.aiMs / Math.max(1, r.simSeconds);
  r.finished = e.finished;
  r.halves = m.half;
  r.score = [m.score[0], m.score[1]];
  const s = m.stats;
  r.shots = s[0].shots + s[1].shots;
  r.shotsOnTarget = s[0].shotsOnTarget + s[1].shotsOnTarget;
  r.passes = s[0].passes + s[1].passes;
  r.passCompletion = (s[0].passesCompleted + s[1].passesCompleted) / Math.max(1, r.passes);
  r.corners = s[0].corners + s[1].corners;
  r.foulsTotal = Object.values(r.fouls).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(r.animSeconds)) r.animSeconds[k] = Math.round(r.animSeconds[k]);
  gc?.();
  r.heapEndMB = process.memoryUsage().heapUsed / 1048576;
  return r;
}
