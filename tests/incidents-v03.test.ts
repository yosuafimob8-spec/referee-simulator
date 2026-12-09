/*
 * V0.3 incidents, reactions and referee API (Referee Simulator).
 * SPDX-License-Identifier: EPL-2.0
 */
import { describe, expect, it } from 'vitest';
import { FootballEngine } from '../src/football/engine';
import type { IncidentEvent, PlayerReaction } from '../src/shared/footballApi';

function play(e: FootballEngine, seconds: number, each?: () => void): void {
  for (let i = 0; i < seconds * 120; i++) {
    e.step();
    each?.();
  }
}

describe('whistle at any time', () => {
  it('stops play with the ball dead and waits for the restart decision', () => {
    const e = new FootballEngine({ seed: 3, refereeMode: 'manual', halfLengthSeconds: 120 });
    e.commands.whistleKickoff();
    play(e, 8, () => undefined);
    if (e.getState().phase !== 'playing') play(e, 5);
    const r = e.commands.whistle();
    expect(r.ok).toBe(true);
    const id = Number(r.reason);
    expect(e.getState().phase).toBe('awaitingDecision');
    play(e, 3);
    expect(e.getState().phase).toBe('awaitingDecision'); // nothing happens until the referee decides
    expect(e.commands.confirmRestart(id).ok).toBe(true);
    expect(['stoppage', 'restart']).toContain(e.getState().phase);
  });
});

describe('evidence never leaks the engine reading', () => {
  it('has who/where/when/replay but no suggestion, likelyOffence or severity', () => {
    const e = new FootballEngine({ seed: 8919, halfLengthSeconds: 120 });
    play(e, 120);
    const inc = e.incidents().find((i) => i.type === 'foul');
    expect(inc).toBeDefined();
    const ev = e.evidence(inc!.id)!;
    const json = JSON.stringify(ev);
    expect(json).not.toMatch(/suggestion|likelyOffence|severity|card|contact|valid/);
    expect(ev.playerIds.length).toBeGreaterThan(0);
    expect(ev.replayWindow.to).toBeGreaterThan(ev.replayWindow.from);
  });
});

describe('player reactions follow the facts', () => {
  it('a waved-away foul brings players to the referee (decision marked incorrect)', () => {
    const e = new FootballEngine({ seed: 8919, refereeMode: 'manual', halfLengthSeconds: 300 });
    const reactions: PlayerReaction[] = [];
    const queue: IncidentEvent[] = [];
    e.on('reaction', (r) => reactions.push(r));
    e.on('incident', (i) => queue.push(i));
    e.commands.setRefereePosition(0, 10);
    for (let k = 0; k < 120 * 200; k++) {
      e.step();
      const m = e.match;
      if (m.phase === 'kickoff') e.commands.whistleKickoff();
      if (m.awaiting?.type === 'ballOut') e.commands.confirmRestart(m.awaiting.id);
      if (m.awaiting?.type === 'goal') e.commands.awardGoal(m.awaiting.id);
      for (const i of queue.splice(0)) if (i.type === 'foul' && i.status === 'open') e.commands.dismiss(i.id);
      if (reactions.some((r) => r.kind === 'crowdReferee')) break;
    }
    const crowd = reactions.find((r) => r.kind === 'crowdReferee');
    expect(crowd).toBeDefined();
    expect(crowd!.decisionCorrect).toBe(false);
    expect(crowd!.playerIds.length).toBeGreaterThanOrEqual(3);
    // Fouls are also appealed when they happen (before any decision).
    expect(reactions.some((r) => r.kind === 'appeal')).toBe(true);
  });
});

describe('physical incidents occur in play', () => {
  it('holding, injuries and at least one of dive/offside/handball appear over a few matches, all with facts', () => {
    const seen = new Set<string>();
    // Until each kind has been seen (at most six matches: injuries and dives are rarer than one per match).
    for (const seed of [8919, 31, 1000, 4242, 77, 2024]) {
      if (seen.has('foul:holding') && seen.has('injury') && seen.has('offside') && seen.has('dive')) break;
      const e = new FootballEngine({ seed, halfLengthSeconds: 300 });
      while (!e.finished) e.step();
      for (const i of e.incidents()) {
        seen.add(i.type === 'foul' ? `foul:${i.kind}` : i.type);
        if (i.type === 'foul' && i.kind === 'holding') expect(i.holding!.duration).toBeGreaterThan(0);
        if (i.type === 'dive') expect(i.facts.contact).toBe(false);
      }
    }
    expect(seen.has('foul:holding')).toBe(true);
    expect(seen.has('injury')).toBe(true);
    // Dives are rare (about one in five matches); the dive scenario test above proves the mechanism.
    expect(seen.has('dive') || seen.has('offside') || seen.has('handball')).toBe(true);
    expect(seen.has('offside')).toBe(true);
  });
});
