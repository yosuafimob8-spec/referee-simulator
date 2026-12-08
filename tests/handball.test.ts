/*
 * Handball geometry (Referee Simulator).
 * SPDX-License-Identifier: EPL-2.0
 */
import { describe, expect, it } from 'vitest';
import { makeMatch, clearPitch, runFor } from './helpers';
import { SIM_DT } from '../src/football/config';
import type { Match } from '../src/football/match';
import type { Player } from '../src/football/player';

/** Step while holding the defender in his blocking stance (the AI would otherwise turn to chase). */
function hold(m: Match, def: Player, seconds: number): void {
  for (let i = 0; i < seconds / SIM_DT; i++) {
    def.pos.set(10, 0);
    def.vel.set(0, 0);
    def.facing = Math.PI;
    m.step(SIM_DT, null);
  }
}
import type { HandballEvent } from '../src/shared/footballApi';

function setup(armSpread: number, ballY: number, lateral: number, refereeMode: 'auto' | 'manual' = 'manual') {
  const m = makeMatch({ format: '11v11', aiOnly: true, rules: 'standard', refereeMode, seed: 77 });
  // Skip the kick-off: put the match in play.
  runFor(m, 0.1);
  m.refWhistleKickoff();
  runFor(m, 3, null, () => m.phase === 'playing');
  const w = m.world;
  const def = w.players.find((p) => p.team === 1 && p.role === 'DEF')!;
  const att = w.players.find((p) => p.team === 0 && p.role === 'FWD')!;
  clearPitch(m, [def.id, att.id]);
  def.place(10, 0, Math.PI); // facing −x, towards the shooter
  att.place(2, 20, 0);
  def.blockStance = 99;
  def.armHabit = armSpread;
  def.armL = def.armR = armSpread;
  w.clearPossession();
  // Ball flies at the defender's side, at arm height, from 4 m (a blocked shot / cross).
  w.ball.pos.set(6, ballY, lateral);
  w.ball.vel.set(22, 0.9, 0);
  w.ball.spin.set(0, 0, 0);
  w.lastTouchId = att.id;
  w.lastTouchTeam = 0;
  const hb: HandballEvent[] = [];
  m.events.on('incident', (i) => i.type === 'handball' && hb.push(i));
  return { m, def, hb };
}

describe('handball detection', () => {
  it('ball against a spread arm is a handball incident with the facts, open in manual mode', () => {
    // Defender faces −x: his left side is −z… so a ball at z = +0.7 meets his right arm.
    const { m, def, hb } = setup(1, 1.3, 0.7);
    hold(m, def, 0.6);
    expect(hb.length).toBe(1);
    expect(hb[0].facts.armExtension).toBeGreaterThan(0.6);
    expect(hb[0].likelyOffence).toBe(true);
    expect(hb[0].status).toBe('open');
    expect(m.phase).toBe('playing'); // manual: no automatic whistle
  });

  it('arms by the side: the ball hits the body, no handball', () => {
    const { m, def, hb } = setup(0, 1.2, 0.2);
    def.blockStance = 0;
    hold(m, def, 0.6);
    expect(hb.length).toBe(0);
  });

  it('auto mode penalises an offence', () => {
    const { m, def, hb } = setup(1, 1.3, 0.7, 'auto');
    hold(m, def, 0.6);
    expect(hb.length).toBe(1);
    expect(hb[0].status).toBe('penalised');
    expect(['stoppage', 'restart']).toContain(m.phase);
  });
});
