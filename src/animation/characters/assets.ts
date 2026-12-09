/*
 * Copyright (c) 2026 Christopher Guindon
 *
 * This program and the accompanying materials are made available
 * under the terms of the Eclipse Public License 2.0,
 * which is available at https://www.eclipse.org/legal/epl-2.0/.
 *
 * SPDX-License-Identifier: EPL-2.0
 */

import { AnimationBank, Retarget, bakeAnimations, retargetRig } from './clipSampler';
import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * The CC0 base bodies. `m` and `f` are the Quaternius bodies (same skeleton, different proportions); `mh` is
 * the realistic MakeHuman-derived male footballer (its own rig, retargeted at load; see
 * tools/third_party/makehuman/THIRD_PARTY_NOTICES.md). Purely visual: see {@link BodyAssets}.
 */
export type BodyType = 'm' | 'f' | 'mh';

/**
 * Skeleton landmarks of one body in its bind pose (metres): where the kit shader's garment boundaries
 * belong. Measured from the bones at load time, so a new body never needs hand-tuned numbers.
 */
export interface BodyFit {
  /** Heights: 0, ankle, knee, hip, shoulder, neck, top of the head. Increasing. */
  heights: [number, number, number, number, number, number, number];
  /** Sideways distance of the shoulder joint from the body's centre line. */
  shoulderX: number;
  /**
   * Height (in the reference body's space) of the small chest number and crest. A body-shape choice, not
   * a measurement: on a body with a bust they sit higher, on the upper chest, where kit badges belong.
   */
  chestBadgeY: number;
}

/**
 * One base body: its model, its skin textures (each body has its own UV layout) and its landmarks.
 * Appearance only — the simulation never knows which body a player is drawn with.
 */
export interface BodyAssets {
  type: BodyType;
  gltf: GLTF;
  skins: { light: THREE.Texture; dark: THREE.Texture };
  fit: BodyFit;
  /**
   * Bodies on another rig (`mh`): clip retargeting computed once at load, the uniform scale that gives them
   * the reference body's height, and the joint indices the kit shader needs (keeper gloves and sleeves).
   * Their garments are separate pieces marked per vertex (`_region`) instead of painted on the skin.
   */
  rig?: {
    retarget: Retarget;
    scale: number;
    joints: { handL: number; handR: number; lowerL: number; lowerR: number; upperL: number; upperR: number };
    /** The CC0 hairstyles refitted to this head: rigged to its head joint, in its bind space. */
    hair: Map<string, THREE.BufferGeometry>;
  };
}

/**
 * Character asset library: CC0 Quaternius base characters, hairstyles and animation clips
 * (see docs/governance/third-party-assets.md). Loaded once at boot and shared by every player instance.
 */
export interface CharacterAssets {
  /** The reference body: the animations are baked against it, and the kit shader is calibrated to it. */
  body: GLTF;
  /** Every available body. `f` is missing if its file failed to load; players then use `m`. */
  bodies: { m: BodyAssets; f?: BodyAssets; mh?: BodyAssets };
  hair: Map<string, THREE.SkinnedMesh>;
  clips: Map<string, THREE.AnimationClip>;
  /** Clips baked for the lightweight pose sampler (see clipSampler.ts). */
  bank: AnimationBank;
  /** Reference body skins (kept for code that predates multiple bodies). */
  skins: { light: THREE.Texture; dark: THREE.Texture };
  /** For each locomotion loop: clip time (s) at which the left foot is furthest forward. */
  leftFootForward: Map<string, number>;
}

/** Running clips blended by speed, slowest first. Their timing follows the simulation's gait phase. */
export const LOCOMOTION_CLIPS = ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop'] as const;

const base = (import.meta.env?.BASE_URL ?? './') + 'assets/';
/**
 * Model file name. Builds for hosts that cannot serve .glb (e.g. a claude.ai artifact) are made with
 * VITE_GLTF_JSON=1 and ship each model as embedded-buffer glTF JSON (scripts/glb-to-json.mjs).
 */
const wrapped = !!import.meta.env?.VITE_GLTF_JSON;
async function loadModel(loader: GLTFLoader, url: string, onProgress?: (e: ProgressEvent) => void): Promise<GLTF> {
  if (!wrapped) return loader.loadAsync(url, onProgress);
  const res = await fetch(url + '.json');
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const b64 = ((await res.json()) as { glb: string }).glb;
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return loader.parseAsync(bin.buffer, '');
}

/**
 * Load and prepare every character asset once at boot: both bodies, hairstyles and clips (baked for the
 * pose sampler). The reference body is required; the second body is optional (see {@link CharacterAssets}).
 * @param onProgress - called with the overall download fraction, 0–1, for the loading bar
 */
export async function loadCharacterAssets(onProgress?: (f: number) => void): Promise<CharacterAssets> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const files = ['player.glb', 'hair.glb', 'anims.glb', 'player_f.glb'];
  const progress = new Array(files.length).fill(0);
  const report = () => onProgress?.(progress.reduce((a, b) => a + b, 0) / files.length);
  const load = (f: string, i: number) =>
    loadModel(loader, base + f, (e) => {
        if (e.total) {
          progress[i] = e.loaded / e.total;
          report();
        }
      })
      .then((g) => {
        progress[i] = 1;
        report();
        return g;
      });
  const texLoader = new THREE.TextureLoader();
  const loadTex = (f: string) =>
    texLoader.loadAsync(base + f).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false; // glTF UV convention
      t.anisotropy = 4;
      return t;
    });
  // The second body is optional: if it fails to load, every player uses the reference body and the
  // match still starts (the same "every asset has a fallback" rule as the rest of the game).
  const optional = <T>(p: Promise<T>): Promise<T | null> =>
    p.catch((err: unknown) => {
      console.warn('Optional character asset failed to load; using the reference body instead.', err);
      return null;
    });
  // Football motion capture (retargeted GameplayFootball clips, public domain). Optional: without it the
  // footballers fall back to Open Clutch XI's procedural kicks, tackles and headers.
  const football = optional(loadModel(loader, base + 'anims_football.glb'));
  // The realistic body (optional too: without it, squads fall back to the Quaternius bodies).
  const realistic = optional(loadModel(loader, base + 'player_mh.glb'));
  const [body, hairGltf, anims, light, dark, bodyF, lightF, darkF] = await Promise.all([
    load(files[0], 0),
    load(files[1], 1),
    load(files[2], 2),
    loadTex('skin_light.webp'),
    loadTex('skin_dark.webp'),
    optional(load(files[3], 3)),
    optional(loadTex('skin_f_light.webp')),
    optional(loadTex('skin_f_dark.webp')),
  ]);
  progress[3] = 1;
  // hair.glb merges five hairstyle files, and each brought its own glTF scene. `gltf.scene` is only the
  // default (first) one, so reading just that found the buzz cut alone: every player given another style
  // got no hair at all, and the buzz cut is so close-cropped it looks bald too.
  const hair = new Map<string, THREE.SkinnedMesh>();
  for (const scene of hairGltf.scenes) {
    scene.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) hair.set(o.name, o as THREE.SkinnedMesh);
    });
  }
  // Each merged hairstyle brought its own copy of the skeleton, and the loader renames duplicate bones to
  // keep names unique ("Head_1", "spine_01_2"). Footballers bind hair to their own bones *by name*, so
  // those renamed bones matched nothing: the hair stayed on its own skeleton, standing at the centre spot,
  // and every player except those with the first hairstyle looked bald. Record each hair bone's real name.
  const bodyBones = new Set<string>();
  body.scene.traverse((o) => {
    if ((o as THREE.Bone).isBone) bodyBones.add(o.name);
  });
  for (const mesh of hair.values()) mesh.userData.boneNames = mesh.skeleton.bones.map((b) => canonicalBoneName(b.name, bodyBones));
  const clips = new Map<string, THREE.AnimationClip>();
  for (const c of anims.animations) clips.set(c.name, c);
  const fb = await football;
  if (fb) for (const c of fb.animations) clips.set(c.name, c);
  const leftFootForward = analyseGait(body, clips);
  const bank = bakeAnimations(body.scene, clips);
  const bodies: CharacterAssets['bodies'] = { m: { type: 'm', gltf: body, skins: { light, dark }, fit: measureBody(body) } };
  if (bodyF && lightF && darkF) bodies.f = { type: 'f', gltf: bodyF, skins: { light: lightF, dark: darkF }, fit: measureBody(bodyF, 1.395) };
  const mh = await realistic;
  if (mh) {
    try {
      bodies.mh = prepareRigBody(mh, body, bank, { light, dark }, hair);
    } catch (err) {
      console.warn('Realistic body could not be prepared; using the reference body instead.', err);
    }
  }
  return { body, bodies, hair, clips, bank, skins: { light, dark }, leftFootForward };
}

/**
 * The real name of a bone that the glTF loader may have renamed to keep names unique (it appends
 * `_<n>`). Only strips the suffix when the result is a bone of the body, so genuine names such as
 * `spine_01` are left alone.
 */
export function canonicalBoneName(name: string, bodyBones: ReadonlySet<string>): string {
  if (bodyBones.has(name)) return name;
  const stripped = name.replace(/_\d+$/, '');
  return bodyBones.has(stripped) ? stripped : name;
}

/**
 * A body on another rig (the MakeHuman footballer): its retargeting, its scale to the reference height,
 * its landmarks in its own bind (mesh) space, and the joints the kit shader reads.
 */
function prepareRigBody(gltf: GLTF, ref: GLTF, bank: AnimationBank, skins: BodyAssets['skins'], hairs: Map<string, THREE.SkinnedMesh>): BodyAssets {
  const mesh = gltf.scene.getObjectByName('Body_LOD0') as THREE.SkinnedMesh | undefined;
  if (!mesh?.isSkinnedMesh) throw new Error('player_mh.glb has no Body_LOD0');
  const retarget = retargetRig(bank, ref.scene, gltf.scene);
  const h = (g: GLTF) => new THREE.Box3().setFromObject(g.scene).max.y;
  const names = mesh.skeleton.bones.map((b) => b.name);
  const j = (n: string) => {
    const i = names.indexOf(n);
    if (i < 0) throw new Error(`player_mh.glb: missing joint ${n}`);
    return i;
  };
  // The kit shader takes a hand and the 15 finger joints after it as the glove.
  for (const side of ['l', 'r']) if (!names[j(`hand_${side}`) + 15]?.startsWith('thumb_03')) throw new Error('player_mh.glb: unexpected finger joint order');
  // Hairstyles: each is rigged to the reference head alone. Move it from that head's bind position to this
  // head's (scaled by head height, without rotating it: both heads face +Z, +Y up), and rig it to this head.
  const head = j('Head');
  const headTop = (g: THREE.BufferGeometry) => {
    g.computeBoundingBox();
    return g.boundingBox!.max.y;
  };
  const myHead = new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[head].clone().invert());
  const myScale = headTop(mesh.geometry) - myHead.y;
  const hair = new Map<string, THREE.BufferGeometry>();
  for (const [style, src] of hairs) {
    const hairBones: string[] = (src.userData.boneNames as string[] | undefined) ?? src.skeleton.bones.map((b) => b.name);
    const hi = hairBones.indexOf('Head');
    if (hi < 0) continue;
    const refHead = new THREE.Vector3().setFromMatrixPosition(src.skeleton.boneInverses[hi].clone().invert()).applyMatrix4(new THREE.Matrix4().copy(src.bindMatrix).invert());
    const refBody = ref.scene.getObjectByName('Body_LOD0') as THREE.SkinnedMesh | undefined;
    const refScale = refBody ? headTop(refBody.geometry) - refHead.y : myScale;
    const k = myScale / refScale;
    const g = src.geometry.clone();
    g.applyMatrix4(src.bindMatrix);
    g.translate(-refHead.x, -refHead.y, -refHead.z);
    g.scale(k, k, k);
    g.translate(myHead.x, myHead.y, myHead.z);
    const n = g.getAttribute('position').count;
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4).map((_, i) => (i % 4 === 0 ? head : 0)), 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
    hair.set(style, g);
  }
  return {
    type: 'mh',
    gltf,
    skins,
    fit: measureBody(gltf, 1.315, mesh),
    rig: {
      retarget,
      scale: h(ref) / h(gltf),
      joints: { handL: j('hand_l'), handR: j('hand_r'), lowerL: j('lowerarm_l'), lowerR: j('lowerarm_r'), upperL: j('upperarm_l'), upperR: j('upperarm_r') },
      hair,
    },
  };
}

/**
 * Bind-pose landmarks of a body, from its bones and mesh bounds (see {@link BodyFit}). Measured in the space
 * of `space` (the body mesh, whose bind positions the kit shader reads) when given, else in world space.
 */
export function measureBody(gltf: GLTF, chestBadgeY = 1.315, space?: THREE.Object3D): BodyFit {
  gltf.scene.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  const toSpace = space ? new THREE.Matrix4().copy(space.matrixWorld).invert() : null;
  const at = (bone: string): THREE.Vector3 => {
    const o = gltf.scene.getObjectByName(bone);
    if (!o) throw new Error(`Character body is missing the ${bone} bone`);
    o.getWorldPosition(p);
    return toSpace ? p.applyMatrix4(toSpace) : p;
  };
  let top = new THREE.Box3().setFromObject(gltf.scene).max.y;
  if (space && (space as THREE.Mesh).isMesh) {
    const g = (space as THREE.Mesh).geometry;
    g.computeBoundingBox();
    top = g.boundingBox!.max.y;
  }
  return {
    heights: [0, at('foot_l').y, at('calf_l').y, at('thigh_l').y, at('upperarm_l').y, at('neck_01').y, top],
    shoulderX: Math.abs(at('upperarm_l').x),
    chestBadgeY,
  };
}

/**
 * Sample each locomotion loop on a scratch skeleton and find when the left foot is furthest
 * in front of the right foot. Playback is then driven by the simulation's gait phase, so the
 * visible foot plants line up with dribble touches.
 */
function analyseGait(body: GLTF, clips: Map<string, THREE.AnimationClip>): Map<string, number> {
  const out = new Map<string, number>();
  const scene = body.scene.clone(true);
  const mixer = new THREE.AnimationMixer(scene);
  const footL = scene.getObjectByName('foot_l')!;
  const footR = scene.getObjectByName('foot_r')!;
  const pL = new THREE.Vector3(),
    pR = new THREE.Vector3();
  for (const name of LOCOMOTION_CLIPS) {
    const clip = clips.get(name);
    if (!clip || name === 'Idle_Loop') continue;
    const action = mixer.clipAction(clip);
    action.play();
    let best = -Infinity,
      bestT = 0;
    const n = 64;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * clip.duration;
      action.time = t;
      mixer.update(0);
      scene.updateMatrixWorld(true);
      footL.getWorldPosition(pL);
      footR.getWorldPosition(pR);
      const d = pL.z - pR.z; // model faces +z
      if (d > best) {
        best = d;
        bestT = t;
      }
    }
    action.stop();
    out.set(name, bestT);
  }
  mixer.stopAllAction();
  return out;
}
