// Referee Simulator — retarget GameplayFootball football motion (via soccerviewer's clips.glb) onto the
// Quaternius player skeleton used by the game, and write public/assets/anims_football.glb.
//
//   node tools/retarget-gf.mjs [--report]
//
// Source: tools/third_party/soccerviewer/clips.glb — GameplayFootball assets (Bastiaan Konings Schuiling),
// public domain (Unlicense), converted to glTF by soccerviewer (Andrew Rowlinson, MIT). See
// tools/third_party/soccerviewer/THIRD_PARTY_NOTICES.md.
//
// Method (delta retargeting with rest-pose alignment):
//   1. Sample each source clip at 30 fps; compute every GF joint's world rotation (including the Z-up→Y-up root).
//   2. Delta D(t) = W(t) · W_rest⁻¹ per joint, expressed in the target rig's frame (R0 aligns facing/up/left).
//   3. Target bone world rotation = D(t) · A · W_rest(target), where A rotates the target's rest bone direction
//      onto the source's rest bone direction (the rigs differ: GF rests with arms down, Quaternius in a T/A pose).
//   4. Local = parentWorld⁻¹ · world, down the target hierarchy (unmapped bones keep their rest local rotation).
//   5. Pelvis height follows the source (scaled by hip height); horizontal root motion is removed: the
//      simulation moves the player, the clip only poses the body.
//   6. Left-footed variants are produced by mirroring the deltas across the body's sagittal plane
//      (D' = M·D·M with left/right joints swapped), which keeps every rotation proper.
//
// SPDX-License-Identifier: EPL-2.0

import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';

const SRC = 'tools/third_party/soccerviewer/clips.glb';
const TARGET = 'public/assets/player.glb';
const OUT = 'public/assets/anims_football.glb';
const FPS = 30;

/**
 * Clips to retarget. `name` is the game's clip name; `src` the GameplayFootball clip; `contact` the fraction of
 * the clip where foot/head/hand meets the ball (from soccerviewer's visually verified table, MIT);
 * `mirror` also makes a mirrored `_L` version (the source clip is then the `_R` one if the right foot strikes).
 * `keepY` keeps the pelvis height track (falls, slides, jumps, dives).
 */
const CLIPS = [
  { name: 'gf_pass', src: 'pass/idle/000', contact: 0.6, mirror: true, foot: true },
  { name: 'gf_pass_walk', src: 'pass/walk/000', contact: 0.54, mirror: true, foot: true },
  { name: 'gf_pass_sprint', src: 'pass/sprint/000', contact: 0.53, mirror: true, foot: true },
  { name: 'gf_shot', src: 'shot/idle/020', contact: 0.5, mirror: true, foot: true },
  { name: 'gf_shot_walk', src: 'shot/walk/010_short', contact: 0.32, mirror: true, foot: true },
  { name: 'gf_shot_sprint', src: 'shot/sprint/030', contact: 0.33, mirror: true, foot: true },
  { name: 'gf_lob', src: 'highpass/idle/000_long', contact: 0.5, mirror: true, foot: true },
  { name: 'gf_lob_walk', src: 'highpass/walk/000', contact: 0.32, mirror: true, foot: true },
  { name: 'gf_header', src: 'pass/idle/nonbase/000_header', contact: 0.5, keepY: true },
  { name: 'gf_header_jump', src: 'pass/idle/nonbase/000_header_jump_forwards', contact: 0.5, keepY: true },
  { name: 'gf_trap', src: 'trap/idle/000_IB000', contact: 0.5, mirror: true },
  { name: 'gf_trap_walk', src: 'trap/walk/000_D000_IB090', contact: 0.62, mirror: true },
  { name: 'gf_chest', src: 'trap/idle/highballs/000_chest', contact: 0.55, keepY: true },
  { name: 'gf_tackle', src: 'interfere/idle/000_front', contact: 0.4, mirror: true },
  { name: 'gf_tackle_reach', src: 'interfere/sprint/000_reach', contact: 0.55, mirror: true },
  { name: 'gf_slide', src: 'sliding/sprint/000', contact: 0.45, mirror: true, keepY: true },
  { name: 'gf_trip_hard', src: 'trip/trip_t3/sprint/000', contact: 0.15, keepY: true },
  { name: 'gf_trip_soft', src: 'trip/trip_t1/sprint/000_sidebump', contact: 0.2, keepY: true },
  { name: 'gf_getup_front', src: 'movement_special/idle/special/000_stand_up_from_front', contact: 0, keepY: true },
  { name: 'gf_getup_back', src: 'movement_special/idle/special/000_stand_up_from_back', contact: 0, keepY: true },
  { name: 'gf_gk_ground', src: 'deflect/idle/000_ground_holdball', contact: 0.6, keepY: true },
  { name: 'gf_gk_knee', src: 'deflect/idle/000_kneeheight_holdball', contact: 0.6, keepY: true },
  { name: 'gf_gk_trunk', src: 'deflect/idle/000_trunk_holdball', contact: 0.6, keepY: true },
  { name: 'gf_gk_high', src: 'deflect/idle/000_high_holdball', contact: 0.6, keepY: true },
  { name: 'gf_gk_dive', src: 'deflect/idle/090_ground_deflect_far', contact: 0.45, keepY: true, mirror: true, side: true },
  { name: 'gf_gk_dive_high', src: 'deflect/idle/090_midheight_deflect_far', contact: 0.45, keepY: true, mirror: true, side: true },
  { name: 'gf_gk_throw', src: 'pass/idle/special/000_throw', contact: 0.45 },
  { name: 'gf_throwin', src: 'highpass/idle/special/000_throw', contact: 0.5 },
  { name: 'gf_celebrate', src: 'celebration/happy_normal/000', contact: 0 },
  { name: 'gf_dejected', src: 'celebration/sad_normal/000', contact: 0 },
  { name: 'gf_showcard', src: 'special/000_showcard', contact: 0.5 },
];

/** GameplayFootball joint → Quaternius bone. */
const MAP = {
  body: 'pelvis',
  middle: 'spine_01',
  neck: 'neck_01',
  left_shoulder: 'upperarm_l',
  left_elbow: 'lowerarm_l',
  right_shoulder: 'upperarm_r',
  right_elbow: 'lowerarm_r',
  left_thigh: 'thigh_l',
  left_knee: 'calf_l',
  left_ankle: 'foot_l',
  right_thigh: 'thigh_r',
  right_knee: 'calf_r',
  right_ankle: 'foot_r',
};
/** Child used for a joint's rest direction (null = reuse the parent's alignment). */
const SRC_CHILD = { body: 'middle', middle: 'neck', neck: null, left_shoulder: 'left_elbow', left_elbow: null, right_shoulder: 'right_elbow', right_elbow: null, left_thigh: 'left_knee', left_knee: 'left_ankle', left_ankle: null, right_thigh: 'right_knee', right_knee: 'right_ankle', right_ankle: null };
const DST_CHILD = { pelvis: 'spine_01', spine_01: 'neck_01', neck_01: 'Head', upperarm_l: 'lowerarm_l', lowerarm_l: 'hand_l', upperarm_r: 'lowerarm_r', lowerarm_r: 'hand_r', thigh_l: 'calf_l', calf_l: 'foot_l', foot_l: null, thigh_r: 'calf_r', calf_r: 'foot_r', foot_r: null };
const SWAP = (j) => (j.startsWith('left_') ? 'right_' + j.slice(5) : j.startsWith('right_') ? 'left_' + j.slice(6) : j);

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

// ---------------------------------------------------------------------------------------------------------
// Rig helpers
// ---------------------------------------------------------------------------------------------------------

function rigFrom(doc) {
  const nodes = new Map();
  const parent = new Map();
  for (const n of doc.getRoot().listNodes()) {
    if (!nodes.has(n.getName())) nodes.set(n.getName(), n);
    for (const c of n.listChildren()) parent.set(c, n);
  }
  return { nodes, parent };
}

function restWorld(rig, name) {
  // World matrix of the rest pose (node TRS) up the hierarchy.
  let n = rig.nodes.get(name);
  const m = new THREE.Matrix4();
  const chain = [];
  while (n) {
    chain.unshift(n);
    n = rig.parent.get(n);
  }
  for (const k of chain) m.multiply(localMatrix(k.getTranslation(), k.getRotation(), k.getScale()));
  return m;
}
const localMatrix = (t, r, s) => new THREE.Matrix4().compose(new THREE.Vector3(...t), new THREE.Quaternion(...r), new THREE.Vector3(...s));
const quatOf = (m) => {
  const p = new THREE.Vector3(),
    q = new THREE.Quaternion(),
    s = new THREE.Vector3();
  m.decompose(p, q, s);
  return q;
};
const posOf = (m) => new THREE.Vector3().setFromMatrixPosition(m);

/** Orthonormal basis (columns left, up, forward) from rest joint positions. */
function basis(left, up) {
  const l = left.clone().normalize();
  const u = up.clone().sub(l.clone().multiplyScalar(up.dot(l))).normalize();
  const f = new THREE.Vector3().crossVectors(l, u).normalize();
  return new THREE.Matrix4().makeBasis(l, u, f);
}

// ---------------------------------------------------------------------------------------------------------
// Load rigs
// ---------------------------------------------------------------------------------------------------------

const srcDoc = await io.read(SRC);
const dstDoc = await io.read(TARGET);
const S = rigFrom(srcDoc);
const T = rigFrom(dstDoc);

const sw = (n) => restWorld(S, n);
const tw = (n) => restWorld(T, n);
// Facing alignment: R0 maps source world directions into target world directions.
const sB = basis(posOf(sw('left_thigh')).sub(posOf(sw('right_thigh'))), posOf(sw('neck')).sub(posOf(sw('body'))));
const tB = basis(posOf(tw('thigh_l')).sub(posOf(tw('thigh_r'))), posOf(tw('neck_01')).sub(posOf(tw('pelvis'))));
const R0m = tB.clone().multiply(sB.clone().invert());
const R0 = quatOf(R0m);
const R0i = R0.clone().invert();
const tForward = new THREE.Vector3().setFromMatrixColumn(tB, 2);
const tLeft = new THREE.Vector3().setFromMatrixColumn(tB, 0);
const srcHip = posOf(sw('body')).applyQuaternion(R0).y - Math.min(posOf(sw('left_ankle')).applyQuaternion(R0).y, posOf(sw('right_ankle')).applyQuaternion(R0).y);
const dstHip = posOf(tw('pelvis')).y - Math.min(posOf(tw('foot_l')).y, posOf(tw('foot_r')).y);
const hipScale = dstHip / srcHip;

// Rest world rotations and alignment per mapped target bone.
const srcRestQ = {},
  dstRestQ = {},
  align = {};
for (const [sj, tb] of Object.entries(MAP)) {
  srcRestQ[sj] = quatOf(sw(sj));
  dstRestQ[tb] = quatOf(tw(tb));
}
for (const [sj, tb] of Object.entries(MAP)) {
  const sc = SRC_CHILD[sj],
    tc = DST_CHILD[tb];
  if (!sc || !tc) continue;
  const sd = posOf(sw(sc)).sub(posOf(sw(sj))).applyQuaternion(R0).normalize();
  const td = posOf(tw(tc)).sub(posOf(tw(tb))).normalize();
  align[tb] = new THREE.Quaternion().setFromUnitVectors(td, sd);
}
// Joints without a usable child inherit the parent's alignment.
align.neck_01 ??= align.spine_01;
align.lowerarm_l ??= align.upperarm_l;
align.lowerarm_r ??= align.upperarm_r;
align.foot_l = align.calf_l;
align.foot_r = align.calf_r;
align.pelvis = new THREE.Quaternion(); // the hips keep their own orientation; only the delta applies
align.spine_01 = new THREE.Quaternion();
align.neck_01 = new THREE.Quaternion();

// Target hierarchy order (parents before children) for the bones we drive.
const targetOrder = [];
(function walk(n) {
  if (n.getName()) targetOrder.push(n);
  for (const c of n.listChildren()) walk(c);
})(T.nodes.get('root'));
const tParentWorldRest = (n) => {
  const p = T.parent.get(n);
  return p ? restWorld(T, p.getName()) : new THREE.Matrix4();
};

// ---------------------------------------------------------------------------------------------------------
// Sampling the source
// ---------------------------------------------------------------------------------------------------------

function sampler(anim) {
  const tracks = new Map();
  let dur = 0;
  for (const ch of anim.listChannels()) {
    const s = ch.getSampler();
    const input = s.getInput().getArray();
    const output = s.getOutput().getArray();
    dur = Math.max(dur, input[input.length - 1]);
    tracks.set(ch.getTargetNode().getName() + ':' + ch.getTargetPath(), { input, output, size: ch.getTargetPath() === 'rotation' ? 4 : 3 });
  }
  const at = (key, t, fallback) => {
    const tr = tracks.get(key);
    if (!tr) return fallback;
    const { input, output, size } = tr;
    let i = 0;
    while (i < input.length - 2 && input[i + 1] < t) i++;
    const t0 = input[i],
      t1 = input[Math.min(input.length - 1, i + 1)];
    const u = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
    const a = output.slice(i * size, i * size + size);
    const b = output.slice(Math.min(input.length - 1, i + 1) * size, Math.min(input.length - 1, i + 1) * size + size);
    if (size === 4) return new THREE.Quaternion(...a).slerp(new THREE.Quaternion(...b), u).toArray();
    return a.map((v, k) => v + (b[k] - v) * u);
  };
  return { dur, at };
}

/** Source world rotations / positions of every joint at time t. */
function sourcePose(smp, t) {
  const world = {};
  const pos = {};
  (function walk(n, parentM) {
    const name = n.getName();
    const tr = smp.at(name + ':translation', t, n.getTranslation());
    const rq = smp.at(name + ':rotation', t, n.getRotation());
    const m = parentM.clone().multiply(localMatrix(tr, rq, n.getScale()));
    world[name] = quatOf(m);
    pos[name] = posOf(m);
    for (const c of n.listChildren()) walk(c, m);
  })(S.nodes.get('grf_zup_to_yup'), new THREE.Matrix4());
  return { world, pos };
}

// Mirror across the target's sagittal plane (normal = left axis).
const mirrorQ = (q) => {
  const v = new THREE.Vector3(q.x, q.y, q.z);
  const r = v.clone().sub(tLeft.clone().multiplyScalar(2 * v.dot(tLeft))); // reflected vector
  return new THREE.Quaternion(-r.x, -r.y, -r.z, q.w);
};
const mirrorV = (v) => v.clone().sub(tLeft.clone().multiplyScalar(2 * v.dot(tLeft)));

// ---------------------------------------------------------------------------------------------------------
// Retarget
// ---------------------------------------------------------------------------------------------------------

const srcAnims = new Map(srcDoc.getRoot().listAnimations().map((a) => [a.getName(), a]));
const out = new Document();
const buffer = out.createBuffer();
const outNodes = new Map();
// Copy the target skeleton (names and rest TRS) so the clips bind by name.
(function copy(n, parentOut) {
  const o = out.createNode(n.getName()).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale());
  outNodes.set(n.getName(), o);
  if (parentOut) parentOut.addChild(o);
  for (const c of n.listChildren()) copy(c, o);
  return o;
})(T.nodes.get('root'));
out.createScene('anims').addChild(outNodes.get('root'));

const report = [];
const restPelvisWorld = posOf(tw('pelvis'));
const restSrcBody = posOf(sw('body')).applyQuaternion(R0);

function retarget(spec, mirrored) {
  const a = srcAnims.get(spec.src);
  if (!a) throw new Error(`missing source clip ${spec.src}`);
  const smp = sampler(a);
  const frames = Math.max(2, Math.round(smp.dur * FPS) + 1);
  const times = new Float32Array(frames);
  const rot = new Map(); // bone -> Float32Array
  const pelvisT = new Float32Array(frames * 3);
  const drive = new Set(Object.values(MAP));
  for (const n of targetOrder) if (drive.has(n.getName())) rot.set(n.getName(), new Float32Array(frames * 4));
  let foot = { l: 0, r: 0 };
  let rootFirst = null,
    rootLast = null;
  for (let f = 0; f < frames; f++) {
    const t = Math.min(smp.dur, f / FPS);
    times[f] = t;
    const sp = sourcePose(smp, t);
    rootLast = sp.pos.player.clone();
    rootFirst ??= rootLast.clone();
    // Deltas in target frame.
    const delta = {};
    for (const sj of Object.keys(MAP)) {
      const from = mirrored ? SWAP(sj) : sj;
      const d = sp.world[from].clone().multiply(srcRestQ[from].clone().invert());
      let dt = R0.clone().multiply(d).multiply(R0i);
      if (mirrored) dt = mirrorQ(dt);
      delta[MAP[sj]] = dt;
    }
    // Target world rotations, then locals down the hierarchy.
    const worldQ = new Map();
    const worldP = new Map();
    for (const n of targetOrder) {
      const name = n.getName();
      const parent = T.parent.get(n);
      const pw = parent && worldQ.has(parent.getName()) ? worldQ.get(parent.getName()) : quatOf(tParentWorldRest(n));
      let w;
      if (delta[name]) {
        w = delta[name].clone().multiply(align[name] ?? new THREE.Quaternion()).multiply(dstRestQ[name]);
      } else {
        w = pw.clone().multiply(new THREE.Quaternion(...n.getRotation()));
      }
      worldQ.set(name, w);
      // World position (for the striking-foot check): parent position + parent rotation · local offset.
      const pp = parent && worldP.has(parent.getName()) ? worldP.get(parent.getName()) : posOf(tParentWorldRest(n));
      worldP.set(name, pp.clone().add(new THREE.Vector3(...n.getTranslation()).applyQuaternion(pw)));
      if (rot.has(name)) {
        const local = pw.clone().invert().multiply(w).normalize();
        rot.get(name).set([local.x, local.y, local.z, local.w], f * 4);
      }
    }
    // Striking foot: the foot furthest forward (and off the ground) at the contact frame.
    if (spec.foot && f === Math.round(spec.contact * smp.dur * FPS)) {
      const score = (b) => worldP.get(b).dot(tForward) + worldP.get(b).y * 0.5;
      foot = { l: score('foot_l'), r: score('foot_r') };
    }
    // Pelvis translation: vertical motion from the source (scaled), horizontal root motion removed.
    const srcBody = sp.pos.body.clone().applyQuaternion(R0i.clone().invert()); // already target-aligned below
    const bodyNow = sp.pos.body.clone().applyQuaternion(R0);
    const dy = spec.keepY ? (bodyNow.y - restSrcBody.y) * hipScale : 0;
    void srcBody;
    const world = restPelvisWorld.clone();
    world.y += dy;
    // Convert to the pelvis parent's local space.
    const pinv = tParentWorldRest(T.nodes.get('pelvis')).clone().invert();
    const local = world.applyMatrix4(pinv);
    pelvisT.set([local.x, local.y, local.z], f * 3);
  }
  // Keep the pelvis near the ground for clips that end lying down (the delta rotations tilt the body, the
  // vertical track drops it); nothing else to do here.
  const strike = foot.l > foot.r ? 'l' : 'r';
  // Foot clips are named by the striking foot; other mirrored clips by side (_R source, _L mirror).
  // Dives are named by the direction they travel (source root motion, before it is removed).
  let dispLeft = rootLast.clone().sub(rootFirst).applyQuaternion(R0);
  if (mirrored) dispLeft = mirrorV(dispLeft);
  const sideTag = spec.side ? (dispLeft.dot(tLeft) > 0 ? 'L' : 'R') : mirrored ? 'L' : 'R';
  const name = spec.mirror ? `${spec.name}_${spec.foot ? strike.toUpperCase() : sideTag}` : spec.name;
  const anim = out.createAnimation(name);
  const input = out.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer);
  for (const [bone, arr] of rot) {
    const s = out.createAnimationSampler().setInput(input).setOutput(out.createAccessor().setType('VEC4').setArray(arr).setBuffer(buffer)).setInterpolation('LINEAR');
    anim.addSampler(s).addChannel(out.createAnimationChannel().setTargetNode(outNodes.get(bone)).setTargetPath('rotation').setSampler(s));
  }
  const s = out.createAnimationSampler().setInput(input).setOutput(out.createAccessor().setType('VEC3').setArray(pelvisT).setBuffer(buffer)).setInterpolation('LINEAR');
  anim.addSampler(s).addChannel(out.createAnimationChannel().setTargetNode(outNodes.get('pelvis')).setTargetPath('translation').setSampler(s));
  anim.setExtras({ contact: spec.contact, duration: smp.dur, source: spec.src, mirrored });
  report.push({ name, src: spec.src, duration: +smp.dur.toFixed(3), contact: spec.contact, frames, strike: spec.foot ? strike : null, mirrored });
  return strike;
}

for (const spec of CLIPS) {
  retarget(spec, false);
  if (spec.mirror) retarget(spec, true);
}

await io.write(OUT, out);
writeFileSync('tools/retarget-report.json', JSON.stringify({ hipScale, clips: report, names: out.getRoot().listAnimations().map((a) => a.getName()) }, null, 1));
console.log(`wrote ${OUT}: ${out.getRoot().listAnimations().length} clips, hipScale ${hipScale.toFixed(3)}`);
if (process.argv.includes('--report')) console.log(report);
