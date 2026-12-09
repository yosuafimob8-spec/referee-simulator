/*
 * Referee Simulator — Football Engine ⇄ Referee Engine contract.
 *
 * This file is the ONLY surface the Referee Engine, career, camera and UI modules (GPT) should depend on.
 * It holds plain data types — no classes, no Three.js, no DOM — so either side can change its internals
 * without breaking the other. The implementation lives in src/football/engine.ts (FootballEngine).
 *
 * Units and axes: metres, seconds, radians. x runs along the pitch length (0 = halfway line),
 * z across the width (0 = centre), y is up. Team 0 attacks +x in the first half, team 1 attacks −x;
 * the teams swap ends at half-time (MatchState.attackDir says which way each team attacks now).
 *
 * Copyright (c) 2026 Referee Simulator contributors.
 * SPDX-License-Identifier: EPL-2.0
 */

export type TeamSide = 0 | 1;
export type Vec2Like = { x: number; z: number };
export type Vec3Like = { x: number; y: number; z: number };

/** Who decides: the engine (auto) or the player-referee through RefereeCommands (manual). */
export type RefereeMode = 'auto' | 'manual';

export type MatchPhase =
  | 'kickoff' // waiting for the kick-off to be taken
  | 'playing' // ball in play
  | 'stoppage' // play stopped, restart being set up
  | 'restart' // players in position, restart about to be taken
  | 'awaitingDecision' // manual mode: the ball is dead and the engine waits for the referee (goal / out of play)
  | 'goal' // celebration after a goal the referee (or engine in auto) awarded
  | 'replay'
  | 'halfTime'
  | 'fullTime';

export type RestartKind = 'kickoff' | 'throwIn' | 'corner' | 'goalKick' | 'freeKick' | 'penalty' | 'dropBall';

/** A restart the referee awards (or the engine proposes). */
export interface RestartDecision {
  kind: RestartKind;
  team: TeamSide;
  /** Where the restart is taken. Omit to let the engine place it from the Laws (penalty spot, corner arc...). */
  at?: Vec2Like;
  /** Free kicks only: indirect (Law 13). */
  indirect?: boolean;
}

export type CardColor = 'yellow' | 'red';

// ---------------------------------------------------------------------------------------------------------
// Clock
// ---------------------------------------------------------------------------------------------------------

export interface MatchClock {
  /** 1 or 2 (0 before kick-off of the first half). */
  half: 0 | 1 | 2;
  /** Displayed match minute, 0–45 in the first half, 45–90 in the second (regulation part only). */
  minute: number;
  /** Seconds within the displayed minute (0–59). */
  second: number;
  /** Minutes of added time shown for this half (decided when regulation ends; 0 before). */
  addedMinutes: number;
  /** Minutes played into added time (0 when still in regulation). */
  addedElapsed: number;
  /** True when regulation time of this half is over (the period may end at the next opportunity). */
  regulationOver: boolean;
  /** True when regulation + added time is over: the referee should blow for half-time / full time. */
  periodDue: boolean;
  /** Is the match clock currently running (it runs at half speed in stoppages, like OCXI). */
  running: boolean;
  /** Real (simulation) seconds since kick-off of the match. */
  simTime: number;
  /** Real seconds that one half lasts (engine option). */
  halfLengthSeconds: number;
}

// ---------------------------------------------------------------------------------------------------------
// State snapshots
// ---------------------------------------------------------------------------------------------------------

export type PlayerRole = 'GK' | 'DEF' | 'MID' | 'FWD';

/** What the player's body is doing (stable string names of the engine's animation states). */
export type PlayerAction =
  | 'locomotion'
  | 'shot'
  | 'pass'
  | 'tackle'
  | 'slide'
  | 'stumble'
  | 'dive'
  | 'hold'
  | 'throw'
  | 'celebrate'
  | 'header'
  | 'skill'
  | 'dejected'
  | 'gkReady'
  | 'fallen';

export interface PlayerState {
  id: number;
  team: TeamSide;
  /** Index within the team (0 = goalkeeper). */
  index: number;
  number: number;
  name: string;
  role: PlayerRole;
  isGoalkeeper: boolean;
  pos: Vec3Like;
  vel: Vec2Like;
  /** Facing angle (radians, 0 = +x, counter-clockwise towards +z). */
  facing: number;
  speed: number;
  action: PlayerAction;
  /** Seconds since the current action started. */
  actionTime: number;
  hasBall: boolean;
  /** 0..1 */
  stamina: number;
  yellowCards: number;
  sentOff: boolean;
  /** In an offside position right now (Law 11.1 geometry only; not an offence by itself). */
  inOffsidePosition: boolean;
}

export interface BallState {
  pos: Vec3Like;
  vel: Vec3Like;
  spin: Vec3Like;
  speed: number;
  /** Player holding the ball in the hands (keeper, throw-in taker), or null. */
  heldBy: number | null;
  /** Player in close control (dribbling) or holding it, or null. */
  controlledBy: number | null;
  lastTouchPlayer: number | null;
  lastTouchTeam: TeamSide | null;
  /** Ball wholly over a boundary line (Law 9). */
  outOfPlay: boolean;
}

export interface TeamState {
  side: TeamSide;
  name: string;
  /** +1 or −1: direction this team attacks along x right now. */
  attackDir: 1 | -1;
  score: number;
  formation: string;
  stats: {
    shots: number;
    shotsOnTarget: number;
    passes: number;
    passesCompleted: number;
    tackles: number;
    fouls: number;
    corners: number;
    /** 0..1 share of possession so far. */
    possession: number;
    offsides: number;
  };
}

export interface MatchState {
  phase: MatchPhase;
  refereeMode: RefereeMode;
  clock: MatchClock;
  teams: [TeamState, TeamState];
  players: PlayerState[];
  ball: BallState;
  /** Team considered in possession, or null when the ball is loose. */
  possession: TeamSide | null;
  /** The restart being set up or waiting to be taken, if any. */
  pendingRestart: RestartDecision | null;
  /** Incidents detected but not yet decided (manual mode), oldest first. */
  openIncidents: IncidentEvent[];
  /** Pitch geometry. */
  pitch: { length: number; width: number; goalWidth: number; goalHeight: number; penaltyAreaDepth: number; penaltyAreaWidth: number; penaltySpot: number };
}

// ---------------------------------------------------------------------------------------------------------
// Incidents (detection only — never decisions)
// ---------------------------------------------------------------------------------------------------------

/** Common to every incident the engine detects. `suggestion` is what the engine would rule in auto mode. */
interface IncidentBase {
  /** Unique, increasing id. Commands refer to incidents by this id. */
  id: number;
  /** Simulation time (s) and clock at detection. */
  time: number;
  minute: number;
  half: 0 | 1 | 2;
  at: Vec2Like;
  /** ReplayBuffer time window that shows the incident (start, end in simulation seconds). */
  replayWindow: { from: number; to: number };
  /** 'open' until the referee decides (manual) or the engine applies its suggestion (auto). */
  status: 'open' | 'penalised' | 'advantage' | 'dismissed' | 'expired';
}

export type FoulKind = 'tackle' | 'slideTackle' | 'trip' | 'push' | 'holding' | 'secondTouch';
export type FoulSeverity = 'careless' | 'reckless' | 'excessive';

export interface FoulEvent extends IncidentBase {
  type: 'foul';
  kind: FoulKind;
  offenderId: number;
  victimId: number | null;
  offenderTeam: TeamSide;
  /** The physical facts the Laws judge (Law 12). */
  facts: { slide: boolean; fromBehind: number; tacklerSpeed: number; ballPlayedFirst: boolean; insidePenaltyArea: boolean };
  /** Promising attack / denied obvious goal-scoring opportunity flags (engine estimates). */
  context: { promisingAttack: boolean; dogso: boolean; advantagePossible: boolean };
  suggestion: { restart: RestartDecision; severity: FoulSeverity; card: CardColor | null };
  /** Holding / shirt pull only: how long, how much the opponent was slowed (m/s), and whether away from the ball. */
  holding?: { duration: number; slowdown: number; offBall: boolean; pulledDown: boolean };
}

/** Simulation (diving): a player went down without contact. */
export interface DiveEvent extends IncidentBase {
  type: 'dive';
  playerId: number;
  team: TeamSide;
  /** The opponent he went down "against", how close that opponent came, and seconds since any real contact. */
  facts: { nearestId: number; nearestDistance: number; contact: false; lastContactAgo: number; insidePenaltyArea: boolean };
  suggestion: { restart: RestartDecision; card: CardColor };
}

/** A player is injured and stays down (after a hard foul or collision). */
export interface InjuryEvent extends IncidentBase {
  type: 'injury';
  playerId: number;
  team: TeamSide;
  /** Incident that caused it, if any. */
  causeId: number | null;
  severity: 'knock' | 'serious';
  suggestion: { stopPlay: boolean };
}

/** Players squaring up after a stoppage; `violent` when someone shoved an opponent (violent conduct). */
export interface ConfrontationEvent extends IncidentBase {
  type: 'confrontation';
  playerIds: number[];
  instigatorId: number | null;
  violent: boolean;
  victimId: number | null;
  suggestion: { cards: Array<{ playerId: number; card: CardColor }> };
}

/** The referee blew the whistle with no decision yet (`RefereeCommands.whistle`): the ball is dead. */
export interface WhistleEvent extends IncidentBase {
  type: 'whistle';
  suggestion: { restart: RestartDecision };
}

export interface OffsideEvent extends IncidentBase {
  type: 'offside';
  /** The player who became involved while in an offside position. */
  playerId: number;
  team: TeamSide;
  /** Team-mate who last played the ball, and where the ball was then. */
  passerId: number | null;
  passAt: Vec2Like;
  /** Offside position at the moment the ball was played: x of the player and of the second-last defender. */
  playerXAtPass: number;
  offsideLineX: number;
  /** Margin in metres beyond the line (positive = offside). */
  margin: number;
  /** How the player became involved (Law 11.2): played the ball, or challenged for it within playing distance. */
  involvement: 'played' | 'challenged';
  suggestion: { restart: RestartDecision };
}

export interface HandballEvent extends IncidentBase {
  type: 'handball';
  playerId: number;
  team: TeamSide;
  /** Which arm, ball height and arm extension (0 natural silhouette … 1 fully extended). */
  facts: { arm: 'left' | 'right'; ballHeight: number; armExtension: number; ballSpeed: number; distanceFromKick: number; deliberate: boolean; insidePenaltyArea: boolean; goalkeeperInOwnArea: boolean };
  /** Engine's reading of Law 12.1 (unnaturally bigger = offence). */
  likelyOffence: boolean;
  suggestion: { restart: RestartDecision | null; card: CardColor | null };
}

export interface CollisionEvent extends IncidentBase {
  type: 'collision';
  playerA: number;
  playerB: number;
  /** Closing speed along the contact normal (m/s). */
  impulse: number;
  /** Did either player go down (stumble / fall)? */
  playerDown: number | null;
  /** Ball within playing distance of either player at contact. */
  ballNearby: boolean;
  /** Collisions are always facts, never offences by themselves; the referee may still penalise (push / charge). */
  suggestion: null;
}

export interface GoalEvent extends IncidentBase {
  type: 'goal';
  team: TeamSide;
  scorerId: number | null;
  ownGoal: boolean;
  /** Ball crossed the line between the posts and under the bar. */
  crossedLine: true;
  /** Facts that could make the goal invalid; the referee decides. */
  checks: { fromIndirectRestart: boolean; fromThrowIn: boolean; offsideInPhase: number | null; handballInPhase: number | null; foulInPhase: number | null };
  suggestion: { valid: boolean; restartIfDisallowed: RestartDecision | null };
}

export interface BallOutEvent extends IncidentBase {
  type: 'ballOut';
  line: 'touch' | 'goal';
  lastTouchPlayer: number | null;
  suggestion: { restart: RestartDecision };
}

export type IncidentEvent =
  | FoulEvent
  | OffsideEvent
  | HandballEvent
  | CollisionEvent
  | GoalEvent
  | BallOutEvent
  | DiveEvent
  | InjuryEvent
  | ConfrontationEvent
  | WhistleEvent;

/**
 * What the referee may be shown about an incident: who, where, when and the replay window — never the
 * engine's reading of it (suggestion, likelyOffence, contact flags, severity). Use this for anything the
 * player-referee sees; keep the full IncidentEvent for scoring the decision afterwards.
 */
export interface IncidentEvidence {
  id: number;
  type: IncidentEvent['type'];
  time: number;
  minute: number;
  half: 0 | 1 | 2;
  at: Vec2Like;
  replayWindow: { from: number; to: number };
  /** Players involved (offender/victim, offside player and passer, …), without saying who did what wrong. */
  playerIds: number[];
}

/** Players' visible reactions (the animation already shows them; this is for sound, camera and scoring). */
export type ReactionKind = 'appeal' | 'protest' | 'innocent' | 'crowdReferee' | 'confront' | 'cardDismay' | 'celebrateDecision';
export interface PlayerReaction {
  kind: ReactionKind;
  playerIds: number[];
  team: TeamSide;
  /** 0..1: how strongly (a wrong decision draws a bigger protest). */
  intensity: number;
  /** Incident the reaction is about, if any. */
  incidentId: number | null;
  /** For reactions to a decision: whether the decision matched the facts (the engine's reading). */
  decisionCorrect: boolean | null;
}

// ---------------------------------------------------------------------------------------------------------
// Notifications that are not incidents
// ---------------------------------------------------------------------------------------------------------

export interface EngineNotifications {
  incident: IncidentEvent;
  /** An open incident changed status (decided by the referee, or expired). */
  incidentResolved: IncidentEvent;
  phase: { phase: MatchPhase; prev: MatchPhase };
  /** Regulation time of the half is over (with the added time the engine estimates). */
  regulationOver: { half: 1 | 2; addedMinutes: number };
  /** Regulation + added time over. Auto mode ends the period itself; manual mode waits for endPeriod(). */
  periodDue: { half: 1 | 2 };
  goalAwarded: { team: TeamSide; scorerId: number | null; ownGoal: boolean; score: [number, number] };
  card: { playerId: number; team: TeamSide; card: CardColor; reason: string };
  restartTaken: { kind: RestartKind; team: TeamSide; takerId: number };
  /** Presentation hooks (sound/camera): kicks, touches and whistles the engine itself produced. */
  kick: { playerId: number; kind: string; speed: number };
  whistle: { kind: 'short' | 'long' | 'final' };
  fullTime: { score: [number, number] };
  /** Players react visibly (appeals, protests, crowding the referee, confrontations, card reactions). */
  reaction: PlayerReaction;
  /** A RefereeCommand was refused (wrong phase, unknown incident...). */
  commandRejected: { command: string; reason: string };
}

// ---------------------------------------------------------------------------------------------------------
// Commands (the referee's decisions)
// ---------------------------------------------------------------------------------------------------------

export interface CommandResult {
  ok: boolean;
  reason?: string;
}

/**
 * Everything the referee can decide. In manual mode these are the ONLY way play is stopped for an offence,
 * a goal is awarded, a card is shown or a period ends. In auto mode they are still accepted (the engine's own
 * decisions are applied first), which lets an assisted mode override the engine.
 */
export interface RefereeCommands {
  /** Kick-off (start of each half and after a goal) — manual mode waits for this whistle. */
  whistleKickoff(): CommandResult;
  /**
   * Blow the whistle now, before deciding what for. The ball is dead (phase `awaitingDecision`) and a
   * WhistleEvent is opened: then call `penalise(id)` on an open incident, `showCard`, or
   * `confirmRestart(whistleId, restart)` (default: drop ball). Returns the WhistleEvent id in `reason`.
   */
  whistle(): CommandResult;
  /** Stop play for an incident and award its suggested restart (or `override`). */
  penalise(incidentId: number, override?: Partial<RestartDecision>): CommandResult;
  /** Play advantage on a foul/handball incident. If the advantage does not materialise call penalise() later. */
  playAdvantage(incidentId: number): CommandResult;
  /** Explicitly let play continue / dismiss an incident (no offence). */
  dismiss(incidentId: number): CommandResult;
  /** Goal decisions (manual mode only: the ball is dead in 'awaitingDecision' until one of these). */
  awardGoal(incidentId: number): CommandResult;
  disallowGoal(incidentId: number, restart?: RestartDecision): CommandResult;
  /** Ball-out decisions: confirm the suggested restart or award another (e.g. corner instead of goal kick). */
  confirmRestart(incidentId: number, override?: RestartDecision): CommandResult;
  /** Stop play at any moment with a restart of the referee's choice (e.g. injury → drop ball). */
  stopPlay(restart: RestartDecision, reason?: string): CommandResult;
  /** Show a card. If the ball is in play, play is stopped with `restart` (or a drop ball). */
  showCard(playerId: number, card: CardColor, reason: string, restart?: RestartDecision): CommandResult;
  /** End the current half (half-time / full time). Only when MatchClock.regulationOver is true unless `force`. */
  endPeriod(force?: boolean): CommandResult;
  /** Where the (player) referee stands, so players can come to protest / crowd him. Not a decision. */
  setRefereePosition(x: number, z: number): CommandResult;
}

// ---------------------------------------------------------------------------------------------------------
// Replay buffer
// ---------------------------------------------------------------------------------------------------------

/**
 * One recorded moment, in the renderer's compact layout (see src/football/frames.ts: `PF` offsets and
 * `P_STRIDE` floats per player; ball = x y z qx qy qz qw held vx vy vz). Pass it to MatchView.showFrame()
 * to draw it, or read positions directly for analysis (e.g. offside lines at the moment of a pass).
 */
export interface ReplayFrameLike {
  time: number;
  readonly ball: Float32Array;
  readonly players: Float32Array;
}

export interface ReplayClipInfo {
  /** Incident id the clip belongs to. */
  key: number;
  from: number;
  to: number;
  /** False until play has reached `to` (the clip is still being recorded). */
  ready: boolean;
  frames: number;
}

export interface ReplayBufferApi {
  readonly sampleRate: number;
  readonly capacitySeconds: number;
  /** Oldest / newest simulation time available in the live ring. */
  range(): { from: number; to: number };
  /** Interpolated state at simulation time `t` into `out` (no allocation). False when not recorded. */
  sample(t: number, out: ReplayFrameLike): boolean;
  /** Keep [from, to] for incident `key` beyond the ring's horizon (the engine pins every reviewable incident). */
  pin(key: number, from: number, to: number): boolean;
  clips(): ReplayClipInfo[];
  sampleClip(key: number, t: number, out: ReplayFrameLike): boolean;
}
