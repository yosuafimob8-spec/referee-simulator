/*
 * Football motion-capture clips (Referee Simulator): the asset holds every clip the footballer drives, and
 * contact timing lands the recorded foot/head contact exactly on the simulation's contact moment.
 * SPDX-License-Identifier: EPL-2.0
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { contactClipTime } from '../src/animation/characters/footballer';
import { KICK_TIMING } from '../src/football/config';

const glb = readFileSync('public/assets/anims_football.glb');
const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as { animations: Array<{ name: string }> };
const names = new Set(json.animations.map((a) => a.name));

describe('football clips', () => {
  it('contains every clip the footballer asks for, both feet / both sides', () => {
    const needed = ['gf_header', 'gf_header_jump', 'gf_trip_hard', 'gf_trip_soft', 'gf_getup_front', 'gf_throwin', 'gf_gk_throw'];
    for (const base of ['gf_shot', 'gf_shot_walk', 'gf_shot_sprint', 'gf_pass', 'gf_pass_walk', 'gf_pass_sprint', 'gf_tackle', 'gf_tackle_reach', 'gf_slide', 'gf_gk_dive', 'gf_gk_dive_high'])
      for (const side of ['L', 'R']) needed.push(`${base}_${side}`);
    for (const n of needed) expect(names.has(n), n).toBe(true);
  });

  it('maps the simulation contact moment onto the recorded contact frame', () => {
    const dur = 0.57,
      frac = 0.5;
    expect(contactClipTime(KICK_TIMING.shotContact, KICK_TIMING.shotContact, dur, frac)).toBeCloseTo(dur * frac, 6);
    expect(contactClipTime(0, KICK_TIMING.shotContact, dur, frac)).toBeGreaterThanOrEqual(0);
    // Monotonic and clamped to the clip.
    let prev = -1;
    for (let t = 0; t < 1; t += 0.01) {
      const c = contactClipTime(t, KICK_TIMING.shotContact, dur, frac);
      expect(c).toBeGreaterThanOrEqual(prev);
      expect(c).toBeLessThan(dur);
      prev = c;
    }
  });
});
