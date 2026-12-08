/*
 * Offside incident detection (Referee Simulator).
 * SPDX-License-Identifier: EPL-2.0
 */
import { describe, expect, it } from 'vitest';
import { makeMatch, clearPitch, runFor } from './helpers';
import type { OffsideEvent } from '../src/shared/footballApi';

function scenario(refereeMode: 'auto' | 'manual', attackerX: number) {
  const m = makeMatch({ format: '11v11', aiOnly: true, rules: 'standard', refereeMode, seed: 5, duration: 600 });
  runFor(m, 0.1);
  m.refWhistleKickoff();
  runFor(m, 4, null, () => m.phase === 'playing');
  const w = m.world;
  const dir = w.attackDir(0);
  const passer = w.players.find((p) => p.team === 0 && p.role === 'MID')!;
  const fwd = w.players.find((p) => p.team === 0 && p.role === 'FWD')!;
  const defs = w.players.filter((p) => p.team === 1 && p.role === 'DEF');
  const gk = w.players.find((p) => p.team === 1 && p.isGK)!;
  clearPitch(m, [passer.id, fwd.id, defs[0].id, defs[1].id, gk.id]);
  // Everyone else (both teams) far back in team 0's half, out of the offside picture.
  for (const p of w.players) if (![passer.id, fwd.id, defs[0].id, defs[1].id, gk.id].includes(p.id)) p.place(-dir * 40, (p.id % 2 ? 1 : -1) * 30, 0);
  passer.place(dir * 5, 0, dir > 0 ? 0 : Math.PI);
  defs[0].place(dir * 20, -6, dir > 0 ? Math.PI : 0);
  defs[1].place(dir * 20, 6, dir > 0 ? Math.PI : 0);
  gk.place(dir * 51, 0, dir > 0 ? Math.PI : 0);
  fwd.place(dir * attackerX, 0, dir > 0 ? 0 : Math.PI);
  w.ball.reset(passer.footX(0.5), passer.footZ(0.5));
  w.clearPossession();
  const off: OffsideEvent[] = [];
  m.events.on('incident', (i) => i.type === 'offside' && off.push(i));
  // Pass straight to the forward.
  w.applyKick(passer, { kind: 'pass', power: 0.6, dir: { x: dir, z: 0 }, target: { x: fwd.pos.x, z: 0 }, receiver: fwd.id, error: 0 }, false);
  runFor(m, 3, null, () => off.length > 0);
  return { m, off, dir };
}

describe('offside incidents', () => {
  it('a forward 4 m beyond the second-last defender who receives the pass is offside (facts recorded)', () => {
    const { off, dir } = scenario('manual', 24);
    expect(off.length).toBe(1);
    expect(off[0].margin).toBeGreaterThan(3);
    expect(off[0].offsideLineX * dir).toBeCloseTo(20, 0);
    expect(off[0].status).toBe('open');
  });
  it('level or behind the line is not offside', () => {
    const { off } = scenario('manual', 18);
    expect(off.length).toBe(0);
  });
  it('auto mode awards the indirect free kick', () => {
    const { m, off } = scenario('auto', 24);
    expect(off[0]?.status).toBe('penalised');
    expect(['stoppage', 'restart']).toContain(m.phase);
  });
});
