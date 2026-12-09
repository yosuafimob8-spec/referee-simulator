/*
 * Referee Simulator — incident replay buffer.
 *
 * A fixed-size ring of render frames (the same compact Frame snapshots the renderer interpolates) plus a
 * small pool of "pinned" clips that keep an incident reviewable after the ring has moved on. Everything
 * is preallocated: recording and sampling allocate nothing, so it can run every frame on a phone.
 *
 * Copyright (c) 2026 Referee Simulator contributors.
 * SPDX-License-Identifier: EPL-2.0
 */

import { Frame, PF, P_STRIDE } from './frames';
import type { Match } from './match';
import type { ReplayBufferApi, ReplayClipInfo } from '../shared/footballApi';

interface PinSlot {
  key: number;
  from: number;
  to: number;
  /** Waiting for the ring to reach `to`. */
  pending: boolean;
  frames: Frame[];
  count: number;
  lastUsed: number;
}

export class IncidentReplayBuffer implements ReplayBufferApi {
  readonly sampleRate: number;
  readonly capacitySeconds: number;
  private ring: Frame[] = [];
  private head = 0;
  private count = 0;
  private pins: PinSlot[] = [];
  private useCounter = 0;

  constructor(
    readonly playerCount: number,
    opts: { seconds?: number; rate?: number; pinSlots?: number; pinSeconds?: number } = {},
  ) {
    this.sampleRate = opts.rate ?? 60;
    this.capacitySeconds = opts.seconds ?? 25;
    const n = Math.ceil(this.capacitySeconds * this.sampleRate);
    for (let i = 0; i < n; i++) this.ring.push(new Frame(playerCount));
    const pinFrames = Math.ceil((opts.pinSeconds ?? 7) * this.sampleRate);
    for (let i = 0; i < (opts.pinSlots ?? 6); i++) {
      const frames: Frame[] = [];
      for (let k = 0; k < pinFrames; k++) frames.push(new Frame(playerCount));
      this.pins.push({ key: -1, from: 0, to: 0, pending: false, frames, count: 0, lastUsed: 0 });
    }
  }

  /** Record the current state (call at `sampleRate`; the engine does this). */
  record(m: Match): void {
    const cap = this.ring.length;
    this.ring[this.head].capture(m);
    this.head = (this.head + 1) % cap;
    this.count = Math.min(cap, this.count + 1);
    const now = m.world.time;
    for (const p of this.pins) if (p.pending && now >= p.to) this.completePin(p);
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    for (const p of this.pins) {
      p.key = -1;
      p.pending = false;
      p.count = 0;
    }
  }

  private at(i: number): Frame {
    // i = 0 oldest … count-1 newest
    const cap = this.ring.length;
    return this.ring[(this.head - this.count + i + cap * 2) % cap];
  }

  range(): { from: number; to: number } {
    if (this.count === 0) return { from: 0, to: 0 };
    return { from: this.at(0).time, to: this.at(this.count - 1).time };
  }

  /** Interpolated state at simulation time `t` from the live ring. False when `t` isn't recorded. */
  sample(t: number, out: Frame): boolean {
    return this.sampleFrom((i) => this.at(i), this.count, t, out);
  }

  /** Keep [from, to] for incident `key` (completes once play reaches `to`). Evicts the least recently used clip. */
  pin(key: number, from: number, to: number): boolean {
    const maxSpan = this.pins[0]?.frames.length ?? 0;
    if (maxSpan === 0) return false;
    let slot = this.pins.find((p) => p.key === key);
    if (!slot) {
      slot = this.pins.reduce((a, b) => (a.key === -1 ? a : b.key === -1 ? b : a.lastUsed <= b.lastUsed ? a : b));
    }
    slot.key = key;
    slot.from = Math.max(from, to - (maxSpan - 1) / this.sampleRate);
    slot.to = to;
    slot.count = 0;
    slot.pending = true;
    slot.lastUsed = ++this.useCounter;
    const r = this.range();
    if (this.count > 0 && r.to >= to) this.completePin(slot);
    return true;
  }

  private completePin(p: PinSlot): void {
    p.pending = false;
    p.count = 0;
    for (let i = 0; i < this.count && p.count < p.frames.length; i++) {
      const f = this.at(i);
      if (f.time < p.from - 1e-6 || f.time > p.to + 1e-6) continue;
      p.frames[p.count++].copyFrom(f);
    }
  }

  clips(): ReplayClipInfo[] {
    return this.pins
      .filter((p) => p.key !== -1)
      .map((p) => ({ key: p.key, from: p.from, to: p.to, ready: !p.pending && p.count > 1, frames: p.count }));
  }

  /** Interpolated state of a pinned clip at time `t`. */
  sampleClip(key: number, t: number, out: Frame): boolean {
    const p = this.pins.find((s) => s.key === key);
    if (!p || p.pending || p.count < 2) return false;
    p.lastUsed = ++this.useCounter;
    return this.sampleFrom((i) => p.frames[i], p.count, t, out);
  }

  /** Bytes held by the buffer (for the QA memory budget). */
  get bytes(): number {
    const perFrame = (11 + this.playerCount * P_STRIDE) * 4;
    return (this.ring.length + this.pins.reduce((n, p) => n + p.frames.length, 0)) * perFrame;
  }

  private sampleFrom(get: (i: number) => Frame, n: number, t: number, out: Frame): boolean {
    if (n === 0) return false;
    const first = get(0).time,
      last = get(n - 1).time;
    if (t < first - 1e-6 || t > last + 1e-6) return false;
    // Binary search for the frame at or before t.
    let lo = 0,
      hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (get(mid).time <= t) lo = mid;
      else hi = mid - 1;
    }
    const a = get(lo);
    const b = get(Math.min(n - 1, lo + 1));
    const span = b.time - a.time;
    const k = span > 1e-6 ? (t - a.time) / span : 0;
    out.time = t;
    for (let i = 0; i < a.ball.length; i++) out.ball[i] = a.ball[i] + (b.ball[i] - a.ball[i]) * k;
    const A = a.players,
      B = b.players,
      O = out.players;
    for (let i = 0; i < A.length; i++) O[i] = A[i] + (B[i] - A[i]) * k;
    // Discrete fields take the earlier frame's value (no blending of animation ids or flags).
    for (let pi = 0; pi < this.playerCount; pi++) {
      const o = pi * P_STRIDE;
      O[o + PF.Anim] = A[o + PF.Anim];
      O[o + PF.Flags] = A[o + PF.Flags];
      O[o + PF.Gesture] = A[o + PF.Gesture];
      O[o + PF.Mood] = A[o + PF.Mood];
      O[o + PF.KickFoot] = A[o + PF.KickFoot];
      O[o + PF.TouchFoot] = A[o + PF.TouchFoot];
      O[o + PF.HoldTarget] = A[o + PF.HoldTarget];
      if (A[o + PF.Anim] !== B[o + PF.Anim]) O[o + PF.AnimTime] = A[o + PF.AnimTime];
      // Facing wraps at ±π: take the short way round.
      let df = B[o + PF.Facing] - A[o + PF.Facing];
      if (df > Math.PI) df -= Math.PI * 2;
      else if (df < -Math.PI) df += Math.PI * 2;
      O[o + PF.Facing] = A[o + PF.Facing] + df * k;
    }
    out.ball[7] = a.ball[7];
    return true;
  }
}
