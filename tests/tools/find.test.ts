import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { FootballEngine } from '../../src/football/engine';
it('find incidents', () => {
  const out: any[] = [];
  for (const seed of [3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41]) {
    const f = ['4-4-2', '4-3-3', '4-2-3-1', '3-5-2']; const e = new FootballEngine({ seed, halfLengthSeconds: 300, formations: [f[seed % 4], f[(seed >> 2) % 4]] });
    const reacts: any[] = [];
    e.on('reaction', (r) => reacts.push({ t: e.match.world.time, kind: r.kind, n: r.playerIds.length, correct: r.decisionCorrect }));
    while (!e.finished) e.step();
    for (const i of e.incidents()) if (i.type !== 'collision' && i.type !== 'ballOut') out.push({ seed, id: i.id, type: i.type, kind: (i as any).kind ?? (i as any).involvement ?? '', t: +i.time.toFixed(1), x: +i.at.x.toFixed(1), z: +i.at.z.toFixed(1), status: i.status, extra: i.type === 'handball' ? (i as any).facts.armExtension.toFixed(2) : i.type === 'confrontation' ? String((i as any).violent) : i.type === 'foul' ? (i as any).suggestion.card ?? '' : '' });
    out.push(...reacts.filter((r) => r.kind === 'crowdReferee' || r.kind === 'confront').map((r) => ({ seed, type: 'reaction', ...r })));
  }
  writeFileSync('qa/incident-index2.json', JSON.stringify(out, null, 0).replace(/},{/g, '},\n{'));
});
