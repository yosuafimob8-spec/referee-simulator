/*
 * Referee Simulator — FootballEngine: the facade the Referee Engine, camera, career and UI use.
 *
 * Owns a Match (Open Clutch XI simulation, extended), steps it at a fixed 120 Hz, records the replay
 * buffer and translates everything into the plain data types of src/shared/footballApi.ts.
 *
 *   const engine = new FootballEngine({ seed: 7, refereeMode: 'manual', halfLengthSeconds: 300 });
 *   engine.on('incident', (i) => referee.consider(i));
 *   engine.update(frameDt);               // or engine.step() for exactly one fixed step
 *   engine.commands.penalise(id);         // the referee's decisions
 *   const s = engine.getState();          // snapshot for UI / referee AI
 *
 * Copyright (c) 2026 Referee Simulator contributors.
 * SPDX-License-Identifier: EPL-2.0
 */

import { Match, MatchOptions, Phase } from './match';
import { Anim, Player } from './player';
import { Difficulty, SIM_DT, TeamId } from './config';
import { FixedStepClock, Frame } from './frames';
import { IncidentReplayBuffer } from './replayBuffer';
import { inOffsidePosition } from './rules';
import { Emitter } from '../shared/core/events';
import type {
  BallState,
  CardColor,
  CommandResult,
  EngineNotifications,
  IncidentEvent,
  IncidentEvidence,
  MatchClock,
  MatchPhase,
  MatchState,
  PlayerAction,
  PlayerState,
  RefereeCommands,
  RefereeMode,
  RestartDecision,
  TeamState,
} from '../shared/footballApi';

export interface FootballEngineOptions {
  seed?: number;
  refereeMode?: RefereeMode;
  /** Real seconds per half (default 300 = 2 × 5 minutes). */
  halfLengthSeconds?: number;
  difficulty?: Difficulty;
  teamNames?: [string, string];
  formations?: [string, string];
  halfTimeBreak?: number;
  /** Replay buffer length in seconds (default 25) and recording rate (default 60 Hz). */
  replaySeconds?: number;
  replayRate?: number;
  /** Goal replays of the presentation layer (engine-side celebration timing). Default 'off'. */
  goalReplays?: 'off' | 'best' | 'all';
}

const ACTIONS: Record<number, PlayerAction> = {
  [Anim.Locomotion]: 'locomotion',
  [Anim.Kick]: 'shot',
  [Anim.Pass]: 'pass',
  [Anim.Tackle]: 'tackle',
  [Anim.Slide]: 'slide',
  [Anim.Stumble]: 'stumble',
  [Anim.Dive]: 'dive',
  [Anim.Hold]: 'hold',
  [Anim.Throw]: 'throw',
  [Anim.Celebrate]: 'celebrate',
  [Anim.Header]: 'header',
  [Anim.Skill]: 'skill',
  [Anim.Dejected]: 'dejected',
  [Anim.GkReady]: 'gkReady',
  [Anim.Fallen]: 'fallen',
};

/** Engine phases the API exposes (penalty-shootout phases are not used by the referee game). */
function apiPhase(p: Phase): MatchPhase {
  switch (p) {
    case 'penReady':
    case 'penRunup':
    case 'penFlight':
    case 'penResult':
      return 'playing';
    default:
      return p;
  }
}

export class FootballEngine {
  readonly match: Match;
  readonly events = new Emitter<EngineNotifications>();
  readonly replay: IncidentReplayBuffer;
  readonly commands: RefereeCommands;
  private readonly clock = new FixedStepClock(SIM_DT);
  private stepIndex = 0;
  private recordEvery: number;
  /** Render frames: the last two steps (the renderer interpolates between them). */
  readonly prevFrame: Frame;
  readonly frame: Frame;

  constructor(opts: FootballEngineOptions = {}) {
    const half = opts.halfLengthSeconds ?? 300;
    const mo: MatchOptions = {
      mode: 'match',
      format: '11v11',
      difficulty: opts.difficulty ?? 'hard',
      duration: half * 2,
      seed: opts.seed ?? 1,
      replays: opts.goalReplays ?? 'off',
      aiOnly: true,
      teamNames: opts.teamNames ?? ['Home', 'Away'],
      halves: 2,
      halfTimeBreak: opts.halfTimeBreak ?? 4,
      addedTime: true,
      refereeMode: opts.refereeMode ?? 'auto',
      formations: opts.formations,
      rules: 'standard',
    };
    this.match = new Match(mo);
    const n = this.match.world.players.length;
    this.replay = new IncidentReplayBuffer(n, { seconds: opts.replaySeconds, rate: opts.replayRate });
    this.recordEvery = Math.max(1, Math.round(1 / SIM_DT / this.replay.sampleRate));
    this.prevFrame = new Frame(n);
    this.frame = new Frame(n);
    this.frame.capture(this.match);
    this.prevFrame.copyFrom(this.frame);
    this.wire();
    this.commands = this.makeCommands();
  }

  on<K extends keyof EngineNotifications>(type: K, fn: (e: EngineNotifications[K]) => void): () => void {
    return this.events.on(type, fn);
  }

  get refereeMode(): RefereeMode {
    return this.match.refereeMode;
  }

  /** Advance by a variable frame time with fixed 120 Hz steps; returns the interpolation alpha for rendering. */
  update(dt: number): number {
    const { alpha } = this.clock.advance(Math.min(dt, 0.25), () => {
      this.step();
    });
    return alpha;
  }

  /** Exactly one fixed simulation step (1/120 s). */
  step(): void {
    const m = this.match;
    if (m.phase === 'replay') m.endReplay();
    this.prevFrame.copyFrom(this.frame);
    m.step(SIM_DT, null);
    this.frame.capture(m);
    if (++this.stepIndex % this.recordEvery === 0) this.replay.record(m);
  }

  get finished(): boolean {
    return this.match.phase === 'fullTime';
  }

  // -------------------------------------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------------------------------------

  private wire(): void {
    const m = this.match;
    const e = this.events;
    m.events.on('incident', (i) => {
      if (i.type === 'foul' || i.type === 'offside' || i.type === 'handball' || i.type === 'goal' || i.type === 'dive' || i.type === 'confrontation') this.replay.pin(i.id, i.replayWindow.from, i.replayWindow.to);
      e.emit('incident', i);
    });
    m.events.on('incidentResolved', (i) => e.emit('incidentResolved', i));
    m.events.on('reaction', (r) => e.emit('reaction', r));
    m.events.on('phase', (p) => e.emit('phase', { phase: apiPhase(p.phase), prev: apiPhase(p.prev) }));
    m.events.on('regulationOver', (r) => e.emit('regulationOver', r));
    m.events.on('periodDue', (r) => e.emit('periodDue', r));
    m.events.on('goal', (g) => e.emit('goalAwarded', { team: g.team, scorerId: g.scorerId, ownGoal: g.ownGoal, score: g.score }));
    m.events.on('card', (c) => e.emit('card', { playerId: c.playerId, team: c.team, card: c.card, reason: '' }));
    m.events.on('restartTaken', (r) => e.emit('restartTaken', { kind: r.kind, team: r.team, takerId: r.takerId }));
    m.events.on('kick', (k) => e.emit('kick', { playerId: k.playerId, kind: k.kind, speed: k.speed }));
    m.events.on('whistle', (w) => e.emit('whistle', w));
    m.events.on('fullTime', (f) => e.emit('fullTime', { score: f.score }));
    m.events.on('decision', (d) => {
      if (d.text.startsWith('Referee command')) {
        const [, command, reason] = /^Referee command (\S+) refused: (.*)$/.exec(d.text) ?? [];
        if (command) e.emit('commandRejected', { command, reason });
      }
    });
  }

  private makeCommands(): RefereeCommands {
    const m = this.match;
    const wrap = (r: { ok: boolean; reason?: string }): CommandResult => r;
    return {
      whistleKickoff: () => wrap(m.refWhistleKickoff()),
      whistle: () => wrap(m.refWhistle()),
      setRefereePosition: (x: number, z: number) => wrap(m.refSetRefereePosition(x, z)),
      penalise: (id: number, override?: Partial<RestartDecision>) => wrap(m.refPenalise(id, override)),
      playAdvantage: (id: number) => wrap(m.refPlayAdvantage(id)),
      dismiss: (id: number) => wrap(m.refDismiss(id)),
      awardGoal: (id: number) => wrap(m.refAwardGoal(id)),
      disallowGoal: (id: number, restart?: RestartDecision) => wrap(m.refDisallowGoal(id, restart)),
      confirmRestart: (id: number, override?: RestartDecision) => wrap(m.refConfirmRestart(id, override)),
      stopPlay: (restart: RestartDecision, reason?: string) => wrap(m.refStopPlay(restart, reason)),
      showCard: (playerId: number, card: CardColor, reason: string, restart?: RestartDecision) => wrap(m.refShowCard(playerId, card, reason, restart)),
      endPeriod: (force?: boolean) => wrap(m.refEndPeriod(force)),
    };
  }

  // -------------------------------------------------------------------------------------------------------
  // State snapshots
  // -------------------------------------------------------------------------------------------------------

  getClock(): MatchClock {
    const m = this.match;
    const hl = m.halfLength;
    const half = m.half;
    const minute = m.minute;
    const regMinute = Math.min(minute, half === 2 ? 90 : 45);
    const over = m.clock >= m.regulationEnd - 1e-9;
    const addedElapsed = over ? ((m.clock - m.regulationEnd) / hl) * 45 : 0;
    const shown = over ? regMinute : minute;
    return {
      half,
      minute: Math.floor(shown),
      second: Math.floor((shown % 1) * 60),
      addedMinutes: m.addedMinutes,
      addedElapsed,
      regulationOver: over,
      periodDue: over && m.clock >= m.periodEnd - 1e-9,
      running: m.phase === 'playing' || m.phase === 'stoppage' || m.phase === 'restart' || m.phase === 'awaitingDecision',
      simTime: m.world.time,
      halfLengthSeconds: hl,
    };
  }

  getPlayer(p: Player): PlayerState {
    const m = this.match;
    const w = m.world;
    return {
      id: p.id,
      team: p.team,
      index: p.index,
      number: p.number,
      name: p.name,
      role: p.role,
      isGoalkeeper: p.isGK,
      pos: { x: p.pos.x, y: p.y, z: p.pos.z },
      vel: { x: p.vel.x, z: p.vel.z },
      facing: p.facing,
      speed: p.speed,
      action: ACTIONS[p.anim] ?? 'locomotion',
      actionTime: p.animTime,
      hasBall: w.controllerId === p.id || w.ball.heldBy === p.id,
      stamina: p.stamina,
      yellowCards: m.cards.get(p.id)?.yellow ?? 0,
      sentOff: p.sentOff,
      inOffsidePosition: !p.sentOff && inOffsidePosition(p, w.players, w.ball.pos.x, w.attackDir(p.team)),
    };
  }

  getBall(): BallState {
    const w = this.match.world;
    const b = w.ball;
    const L2 = w.pitch.length / 2,
      W2 = w.pitch.width / 2,
      r = 0.11;
    return {
      pos: { x: b.pos.x, y: b.pos.y, z: b.pos.z },
      vel: { x: b.vel.x, y: b.vel.y, z: b.vel.z },
      spin: { x: b.spin.x, y: b.spin.y, z: b.spin.z },
      speed: b.speed,
      heldBy: b.heldBy,
      controlledBy: w.controllerId ?? b.heldBy,
      lastTouchPlayer: w.lastTouchId,
      lastTouchTeam: w.lastTouchTeam,
      outOfPlay: Math.abs(b.pos.x) > L2 + r || Math.abs(b.pos.z) > W2 + r,
    };
  }

  getState(): MatchState {
    const m = this.match;
    const w = m.world;
    const total = m.stats[0].possession + m.stats[1].possession;
    const team = (t: TeamId): TeamState => {
      const s = m.stats[t];
      return {
        side: t,
        name: m.teamName(t),
        attackDir: w.attackDir(t),
        score: m.score[t],
        formation: m.brains[t].formation.name,
        stats: {
          shots: s.shots,
          shotsOnTarget: s.shotsOnTarget,
          passes: s.passes,
          passesCompleted: s.passesCompleted,
          tackles: s.tackles,
          fouls: s.fouls,
          corners: s.corners,
          possession: total > 0 ? s.possession / total : 0.5,
          offsides: m.offsideCount[t],
        },
      };
    };
    const r = m.phase === 'stoppage' ? m.pendingRestart : m.restart;
    const pending: RestartDecision | null =
      r && (m.phase === 'stoppage' || m.phase === 'restart' || m.phase === 'kickoff') ? { kind: r.type, team: r.team, at: { x: r.x, z: r.z }, indirect: r.indirect } : null;
    const p = w.pitch;
    return {
      phase: apiPhase(m.phase),
      refereeMode: m.refereeMode,
      clock: this.getClock(),
      teams: [team(0), team(1)],
      players: w.players.map((pl) => this.getPlayer(pl)),
      ball: this.getBall(),
      possession: w.possessionTeam,
      pendingRestart: pending,
      openIncidents: m.openIncidents.slice(),
      pitch: {
        length: p.length,
        width: p.width,
        goalWidth: p.goalWidth,
        goalHeight: p.goalHeight,
        penaltyAreaDepth: p.penaltyAreaDepth,
        penaltyAreaWidth: p.penaltyAreaWidth,
        penaltySpot: p.penaltySpot,
      },
    };
  }

  /**
   * What the player-referee may see about an incident: who, where, when, the replay window — never the
   * engine's reading (suggestion, likelyOffence, severity, contact). Use `incidents()` only to score decisions.
   */
  evidence(id: number): IncidentEvidence | null {
    const i = this.match.findIncident(id);
    if (!i) return null;
    const ids: number[] = [];
    switch (i.type) {
      case 'foul':
        ids.push(i.offenderId);
        if (i.victimId !== null) ids.push(i.victimId);
        break;
      case 'offside':
        ids.push(i.playerId);
        if (i.passerId !== null) ids.push(i.passerId);
        break;
      case 'handball':
      case 'dive':
        ids.push(i.playerId);
        if (i.type === 'dive') ids.push(i.facts.nearestId);
        break;
      case 'injury':
        ids.push(i.playerId);
        break;
      case 'collision':
        ids.push(i.playerA, i.playerB);
        break;
      case 'goal':
        if (i.scorerId !== null) ids.push(i.scorerId);
        break;
      case 'ballOut':
        if (i.lastTouchPlayer !== null) ids.push(i.lastTouchPlayer);
        break;
      case 'confrontation':
        ids.push(...i.playerIds);
        break;
      default:
        break;
    }
    // Shuffle-free but order-neutral: sorted ids, so the order doesn't reveal the offender.
    ids.sort((a, b) => a - b);
    return { id: i.id, type: i.type, time: i.time, minute: i.minute, half: i.half, at: { ...i.at }, replayWindow: { ...i.replayWindow }, playerIds: ids };
  }

  /** Every incident detected so far (decided or not), oldest first. */
  incidents(): readonly IncidentEvent[] {
    return this.match.incidents;
  }
}
