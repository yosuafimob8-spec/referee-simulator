/*
 * Football Engine API contract tests (Referee Simulator).
 * SPDX-License-Identifier: EPL-2.0
 */

import { describe, expect, it } from 'vitest';
import { FootballEngine } from '../src/football/engine';
import type { IncidentEvent } from '../src/shared/footballApi';

/** Run until `pred` or `maxSeconds` of simulation. */
function runUntil(e: FootballEngine, maxSeconds: number, pred: () => boolean = () => false): void {
  const steps = Math.round(maxSeconds * 120);
  for (let i = 0; i < steps; i++) {
    e.step();
    if (pred()) return;
  }
}

describe('FootballEngine — auto mode', () => {
  it('plays two halves with half-time, change of ends, added time and full time', () => {
    const e = new FootballEngine({ seed: 3, halfLengthSeconds: 60, halfTimeBreak: 1 });
    const phases: string[] = [];
    const reg: Array<{ half: number; added: number }> = [];
    e.on('phase', (p) => phases.push(p.phase));
    e.on('regulationOver', (r) => reg.push({ half: r.half, added: r.addedMinutes }));
    const dir0 = e.match.world.attackDir(0);
    let dirSecond = 0;
    e.on('phase', (p) => {
      if (p.phase === 'kickoff' && e.match.half === 2) dirSecond = e.match.world.attackDir(0);
    });
    runUntil(e, 400, () => e.finished);
    expect(e.finished).toBe(true);
    expect(phases).toContain('halfTime');
    expect(reg.map((r) => r.half)).toEqual([1, 2]);
    expect(reg.every((r) => r.added >= 1 && r.added <= 6)).toBe(true);
    expect(dirSecond).toBe(-dir0);
    const c = e.getClock();
    expect(c.half).toBe(2);
    expect(c.minute).toBe(90);
  });

  it('exposes a consistent state snapshot', () => {
    const e = new FootballEngine({ seed: 5, halfLengthSeconds: 60 });
    runUntil(e, 10);
    const s = e.getState();
    expect(s.players).toHaveLength(22);
    expect(s.players.filter((p) => p.isGoalkeeper)).toHaveLength(2);
    expect(new Set(s.players.map((p) => p.id)).size).toBe(22);
    for (const p of s.players) {
      expect(Number.isFinite(p.pos.x) && Number.isFinite(p.pos.z)).toBe(true);
      expect(Math.abs(p.pos.x)).toBeLessThan(s.pitch.length / 2 + 4);
    }
    expect(s.teams[0].attackDir).toBe(-s.teams[1].attackDir);
    expect(JSON.parse(JSON.stringify(s)).phase).toBe(s.phase); // plain data, serialisable
  });
});

describe('FootballEngine — manual referee mode', () => {
  it('kick-off waits for the whistle', () => {
    const e = new FootballEngine({ seed: 2, refereeMode: 'manual', halfLengthSeconds: 60 });
    runUntil(e, 5);
    expect(e.getState().phase).toBe('kickoff');
    expect(e.commands.whistleKickoff().ok).toBe(true);
    runUntil(e, 3, () => e.getState().phase === 'playing');
    expect(e.getState().phase).toBe('playing');
  });

  it('never decides by itself: no goals, cards, restarts for offences or period ends without commands', () => {
    const e = new FootballEngine({ seed: 11, refereeMode: 'manual', halfLengthSeconds: 90 });
    const decided: IncidentEvent[] = [];
    let cards = 0,
      goals = 0;
    e.on('incident', (i) => {
      if (i.status !== 'open' && i.type !== 'collision') decided.push(i);
    });
    e.on('card', () => cards++);
    e.on('goalAwarded', () => goals++);
    e.commands.whistleKickoff();
    // Play long past the end of the half; the engine must keep waiting. Dead balls (which the engine
    // also leaves to the referee) are restarted by the test; offences are never acted on.
    for (let i = 0; i < 140 * 120; i++) {
      e.step();
      const a = e.match.awaiting;
      if (a && a.type === 'ballOut') e.commands.confirmRestart(a.id);
      else if (a && a.type === 'goal') e.commands.disallowGoal(a.id);
    }
    expect(decided).toEqual([]);
    expect(cards).toBe(0);
    expect(goals).toBe(0);
    expect(e.match.half).toBe(1);
    expect(e.finished).toBe(false);
    const st = e.getState();
    expect(['playing', 'stoppage', 'restart']).toContain(st.phase);
    expect(e.getClock().regulationOver).toBe(true);
    expect(e.commands.endPeriod().ok).toBe(true);
    expect(e.getState().phase).toBe('halfTime');
  });

  it('a referee bot can drive a whole match through the commands', () => {
    const e = new FootballEngine({ seed: 21, refereeMode: 'manual', halfLengthSeconds: 60, halfTimeBreak: 0.5 });
    let penalised = 0;
    e.on('incident', (i) => {
      // Decide on the next step (commands are not re-entrant inside event handlers by design of the bot).
      queue.push(i);
    });
    const queue: IncidentEvent[] = [];
    let steps = 0;
    while (!e.finished && steps < 120 * 600) {
      e.step();
      steps++;
      const ph = e.getState().phase;
      if (ph === 'kickoff' || ph === 'halfTime') e.commands.whistleKickoff();
      if (e.getClock().periodDue && ph === 'playing') e.commands.endPeriod();
      while (queue.length) {
        const i = queue.shift()!;
        if (i.status !== 'open') continue;
        if (i.type === 'goal') (i.suggestion.valid ? e.commands.awardGoal(i.id) : e.commands.disallowGoal(i.id)).ok;
        else if (i.type === 'ballOut') e.commands.confirmRestart(i.id);
        else if (i.type === 'foul' || i.type === 'offside') {
          if (e.commands.penalise(i.id).ok) penalised++;
          if (i.type === 'foul' && i.suggestion.card) e.commands.showCard(i.offenderId, i.suggestion.card, 'bot');
        } else if (i.type === 'handball') (i.likelyOffence ? e.commands.penalise(i.id) : e.commands.dismiss(i.id)).ok;
      }
    }
    expect(e.finished).toBe(true);
    expect(e.match.half).toBe(2);
    expect(penalised).toBeGreaterThanOrEqual(0);
  });

  it('rejects commands that do not fit the moment', () => {
    const e = new FootballEngine({ seed: 4, refereeMode: 'manual', halfLengthSeconds: 60 });
    expect(e.commands.penalise(999).ok).toBe(false);
    expect(e.commands.endPeriod().ok).toBe(false); // regulation not over
    expect(e.commands.awardGoal(1).ok).toBe(false);
  });
});

describe('Replay buffer', () => {
  it('records, samples without allocation and pins incident clips', () => {
    const e = new FootballEngine({ seed: 9, halfLengthSeconds: 120 });
    runUntil(e, 30);
    const r = e.replay.range();
    expect(r.to - r.from).toBeGreaterThan(20);
    const f = e.frame;
    const out = new (f.constructor as new (n: number) => typeof f)(22);
    expect(e.replay.sample((r.from + r.to) / 2, out)).toBe(true);
    expect(e.replay.sample(r.to + 5, out)).toBe(false);
    // Pin something in the past and something still being recorded.
    expect(e.replay.pin(1001, r.to - 4, r.to - 1)).toBe(true);
    expect(e.replay.clips().find((c) => c.key === 1001)?.ready).toBe(true);
    e.replay.pin(1002, r.to - 1, r.to + 1);
    expect(e.replay.clips().find((c) => c.key === 1002)?.ready).toBe(false);
    runUntil(e, 2);
    expect(e.replay.clips().find((c) => c.key === 1002)?.ready).toBe(true);
    expect(e.replay.sampleClip(1002, r.to, out)).toBe(true);
    expect(e.replay.bytes).toBeLessThan(8 * 1024 * 1024);
  });
});
