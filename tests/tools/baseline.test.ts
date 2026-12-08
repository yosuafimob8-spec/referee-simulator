import { it } from 'vitest';
import { makeMatch } from '../helpers';
import { SIM_DT } from '../../src/football/config';
it('baseline 11v11', () => {
  for (const seed of [1, 2, 3]) {
    const m = makeMatch({ format: '11v11', aiOnly: true, duration: 480, seed, difficulty: 'hard' });
    let off = 0, cards = 0; const t0 = performance.now();
    m.events.on('offside', () => off++); m.events.on('card', () => cards++);
    let steps = 0;
    while (m.phase !== 'fullTime' && steps < 2e6) { m.step(SIM_DT, null); if (m.phase === 'replay') m.endReplay(); steps++; }
    const s = m.stats;
    console.log(`seed ${seed}: ${m.score} shots ${s[0].shots}/${s[1].shots} fouls ${s[0].fouls}/${s[1].fouls} off ${off} cards ${cards} passes ${s[0].passes}/${s[1].passes} simSec ${(steps*SIM_DT).toFixed(0)} wall ${(performance.now()-t0).toFixed(0)}ms`);
  }
});
