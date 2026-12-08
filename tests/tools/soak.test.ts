/*
 * 20+ full matches with different seeds (QA). Run: SOAK=1 npx vitest run tests/tools/soak.test.ts
 * Writes qa/soak-results.json. SOAK_HALF sets the half length in seconds (default 300).
 * SPDX-License-Identifier: EPL-2.0
 */

import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { runSoak, SoakResult } from './soak';

const enabled = !!process.env.SOAK;
const FORMS = ['4-4-2', '4-3-3', '4-2-3-1', '3-5-2'];

describe.skipIf(!enabled)('soak: full AI vs AI matches', () => {
  it('20 auto + 5 manual (referee bot) matches complete cleanly', () => {
    const half = Number(process.env.SOAK_HALF ?? 300);
    const n = Number(process.env.SOAK_N ?? 20);
    const results: SoakResult[] = [];
    for (let i = 0; i < n; i++) {
      const seed = 1000 + i * 7919;
      results.push(runSoak(seed, 'auto', half, [FORMS[i % 4], FORMS[(i * 3 + 1) % 4]]));
    }
    for (let i = 0; i < Number(process.env.SOAK_MANUAL ?? 5); i++) {
      const seed = 50000 + i * 104729;
      results.push(runSoak(seed, 'manual', half, [FORMS[(i + 2) % 4], FORMS[i % 4]]));
    }
    mkdirSync('qa', { recursive: true });
    writeFileSync('qa/soak-results.json', JSON.stringify({ halfLengthSeconds: half, node: process.version, results }, null, 1));
    for (const r of results) {
      expect(r.exceptions, `seed ${r.seed}`).toEqual([]);
      expect(r.nanSteps, `seed ${r.seed}`).toBe(0);
      expect(r.finished, `seed ${r.seed}`).toBe(true);
      expect(r.halves, `seed ${r.seed}`).toBe(2);
    }
  });
});
