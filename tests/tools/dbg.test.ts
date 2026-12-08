import { it } from 'vitest';
import { FootballEngine } from '../../src/football/engine';
import { offsideLine } from '../../src/football/rules';
it('dbg recv depth', () => {
  const e = new FootballEngine({ seed: 1000, halfLengthSeconds: 300 });
  const m = e.match; const w = m.world; const recv: number[] = []; const fwdDepth: number[] = [];
  m.events.on('kick', (k) => {
    const lk = w.lastKick; if (!lk || lk.receiver === null) return;
    const p = w.players[k.playerId]; const r = w.players[lk.receiver]; const dir = w.attackDir(p.team);
    const line = Math.max(w.ball.pos.x * dir, offsideLine(w.players, p.team, dir));
    if (r.pos.x * dir > 0) recv.push(+(r.pos.x * dir - line).toFixed(1));
  });
  let t = 0;
  while (!e.finished) { e.step(); t++;
    if (m.phase === 'playing' && t % 120 === 0) for (const p of w.players) if (p.role === 'FWD') { const dir = w.attackDir(p.team); const line = offsideLine(w.players, p.team, dir); fwdDepth.push(+(p.pos.x*dir - line).toFixed(0)); } }
  recv.sort((a,b)=>a-b); const h: Record<string, number> = {}; for (const d of fwdDepth) h[d] = (h[d]??0)+1;
  console.log('RECV', JSON.stringify(recv.slice(-25)), 'n', recv.length); console.log('FWD', JSON.stringify(h));
});
