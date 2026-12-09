/*
 * Retargeting clips to a body on another rig (Referee Simulator, the realistic MakeHuman footballer): with
 * different bone axes and a different rest pose, every retargeted bone still points where the reference
 * bone points, in any pose of the clip.
 * SPDX-License-Identifier: EPL-2.0
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bakeAnimations, BakedAction, PoseSampler, retargetRig } from '../src/animation/characters/clipSampler';

const CHAIN = ['root', 'pelvis', 'spine_01', 'thigh_l', 'calf_l', 'foot_l', 'ball_l'];
const PARENT: Record<string, string | null> = { root: null, pelvis: 'root', spine_01: 'pelvis', thigh_l: 'pelvis', calf_l: 'thigh_l', foot_l: 'calf_l', ball_l: 'foot_l' };

/** Build a skeleton from world joint positions and world bone orientations, under a (scaled) armature. */
function rig(pos: Record<string, THREE.Vector3>, rot: (name: string) => THREE.Quaternion, armatureScale = 1): THREE.Object3D {
  const scene = new THREE.Group();
  const arm = new THREE.Object3D();
  arm.name = 'Armature';
  arm.scale.setScalar(armatureScale);
  scene.add(arm);
  const bones = new Map<string, THREE.Bone>();
  for (const n of CHAIN) {
    const b = new THREE.Bone();
    b.name = n;
    const parent = PARENT[n] ? bones.get(PARENT[n]!)! : arm;
    parent.add(b);
    scene.updateMatrixWorld(true);
    // Local transform giving the requested world position and orientation.
    const world = new THREE.Matrix4().compose(pos[n].clone().divideScalar(1), rot(n), new THREE.Vector3(1, 1, 1));
    const pw = new THREE.Matrix4().copy(parent.matrixWorld);
    const local = pw.invert().multiply(world);
    local.decompose(b.position, b.quaternion, b.scale);
    bones.set(n, b);
  }
  scene.updateMatrixWorld(true);
  return scene;
}

const refPos: Record<string, THREE.Vector3> = {
  root: new THREE.Vector3(0, 0, 0),
  pelvis: new THREE.Vector3(0, 0.95, 0),
  spine_01: new THREE.Vector3(0, 1.1, 0),
  thigh_l: new THREE.Vector3(0.1, 0.93, 0),
  calf_l: new THREE.Vector3(0.1, 0.5, 0),
  foot_l: new THREE.Vector3(0.1, 0.08, 0),
  ball_l: new THREE.Vector3(0.1, 0.02, 0.14),
};
// The other body: taller, legs splayed (a different rest pose), and arbitrary bone axes.
const bodyPos: Record<string, THREE.Vector3> = {
  root: new THREE.Vector3(0, 0, 0),
  pelvis: new THREE.Vector3(0, 1.0, 0.01),
  spine_01: new THREE.Vector3(0, 1.17, 0.0),
  thigh_l: new THREE.Vector3(0.11, 0.98, 0),
  calf_l: new THREE.Vector3(0.2, 0.53, 0.03),
  foot_l: new THREE.Vector3(0.26, 0.09, -0.01),
  ball_l: new THREE.Vector3(0.27, 0.02, 0.15),
};
const seeded = (k: number) => {
  let s = k;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};
const rnd = seeded(7);
const randomQuat = () => new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6));
const bodyAxes = new Map(CHAIN.map((n) => [n, randomQuat()]));

function clip(): THREE.AnimationClip {
  const times = [0, 0.5, 1];
  const tracks = ['pelvis', 'spine_01', 'thigh_l', 'calf_l', 'foot_l'].map((n) => {
    const v: number[] = [];
    for (let i = 0; i < 3; i++) v.push(...randomQuat().toArray());
    return new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, v);
  });
  tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times, [0, 0.95, 0, 0.05, 0.8, 0.02, 0, 0.95, 0]));
  return new THREE.AnimationClip('test', 1, tracks);
}

function bonesOf(scene: THREE.Object3D): Map<string, THREE.Object3D> {
  const m = new Map<string, THREE.Object3D>();
  scene.traverse((o) => {
    if ((o as THREE.Bone).isBone) m.set(o.name, o);
  });
  return m;
}

describe('retargeting to another rig', () => {
  it('keeps every bone pointing where the reference bone points, whatever the axes and rest pose', () => {
    const ref = rig(refPos, () => new THREE.Quaternion());
    const body = rig(bodyPos, (n) => bodyAxes.get(n)!, 1);
    const bank = bakeAnimations(ref, new Map([['test', clip()]]));
    const retarget = retargetRig(bank, ref, body);
    const refBones = bonesOf(ref),
      bodyBones = bonesOf(body);
    const refSampler = new PoseSampler(bank, bank.quatBones.map((n) => refBones.get(n)), bank.posBones.map((n) => refBones.get(n)));
    const bodySampler = new PoseSampler(bank, bank.quatBones.map((n) => bodyBones.get(n)), bank.posBones.map((n) => bodyBones.get(n)), retarget);
    const action = new BakedAction(bank.clips.get('test')!);
    action.enabled = true;
    action.weight = 1;
    const dir = (m: Map<string, THREE.Object3D>, a: string, b: string) =>
      m.get(b)!.getWorldPosition(new THREE.Vector3()).sub(m.get(a)!.getWorldPosition(new THREE.Vector3())).normalize();
    let checked = 0;
    for (const t of [0.1, 0.37, 0.5, 0.81]) {
      action.time = t;
      refSampler.apply([action]);
      bodySampler.apply([action]);
      ref.updateMatrixWorld(true);
      body.updateMatrixWorld(true);
      for (const [a, b] of [['pelvis', 'spine_01'], ['thigh_l', 'calf_l'], ['calf_l', 'foot_l'], ['foot_l', 'ball_l']]) {
        const angle = dir(refBones, a, b).angleTo(dir(bodyBones, a, b));
        expect(angle, `${a}→${b} at t=${t}`).toBeLessThan(1e-3);
        checked++;
      }
      // The pelvis drops with the clip, scaled by hip height.
      const refDrop = 0.95 - refBones.get('pelvis')!.getWorldPosition(new THREE.Vector3()).y;
      const bodyDrop = 1.0 - bodyBones.get('pelvis')!.getWorldPosition(new THREE.Vector3()).y;
      expect(bodyDrop).toBeCloseTo((refDrop * 0.98) / 0.93, 3);
    }
    expect(checked).toBe(16);
  });

  it('ships the realistic body: one file, three LODs, the joints the game needs, CC0 notice present', async () => {
    const { readFileSync, existsSync } = await import('node:fs');
    const glb = readFileSync('public/assets/player_mh.glb');
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as {
      nodes: Array<{ name?: string }>;
      meshes: Array<{ name: string; primitives: Array<{ attributes: Record<string, number> }> }>;
    };
    const meshes = new Set(json.meshes.map((m) => m.name));
    for (const n of ['Body_LOD0', 'Body_LOD1', 'Body_LOD2']) expect(meshes.has(n), n).toBe(true);
    for (const m of json.meshes.filter((x) => x.name.startsWith('Body_LOD'))) expect(m.primitives[0].attributes._REGION).toBeDefined();
    const nodes = new Set(json.nodes.map((n) => n.name));
    for (const n of ['root', 'pelvis', 'spine_01', 'neck_01', 'Head', 'upperarm_l', 'lowerarm_r', 'hand_l', 'thigh_r', 'calf_l', 'foot_r', 'ball_l'])
      expect(nodes.has(n), n).toBe(true);
    expect(existsSync('tools/third_party/makehuman/THIRD_PARTY_NOTICES.md')).toBe(true);
    expect(readFileSync('tools/third_party/makehuman/UPSTREAM_ASSETS_README.md', 'utf8')).toContain('CC0 1.0');
  });
});
