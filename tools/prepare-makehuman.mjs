// Referee Simulator — prepare the CC0 MakeHuman-derived footballer for the game.
//
//   node tools/prepare-makehuman.mjs
//
// Input:  tools/third_party/makehuman/player-01{,-match,-low}.glb (CC0 1.0; see THIRD_PARTY_NOTICES.md)
// Output: public/assets/player_mh.glb, one file with three levels of detail on one skeleton.
//
// For each LOD, the body and the kit pieces (shirt, shorts, socks, boots, collar) are joined into one skinned
// mesh named `Body_LOD<k>`, so a player costs one draw call. A custom vertex attribute `_REGION` records
// which piece each vertex came from:
//
//   0 skin · 1 shirt · 2 shorts · 3 socks · 4 boots · 6 trim (collar, cuffs, sock bands) · 7 hair (the dark
//   painted crop on the body's vertex colours)
//
// The game's kit shader colours each region per team (src/animation/characters/kitMaterial.ts). The upstream
// baked kit textures (fictional sponsor, number and club) are therefore dropped. Eyes and eyebrows stay as
// separate small meshes, for the nearest LOD only. Bones are renamed to the game's rig contract
// (Root→root, head→Head). Normals, UVs and weights are quantised (positions stay in metres: the kit
// shader reads bind-pose positions) and everything is meshopt-compressed.
//
// SPDX-License-Identifier: EPL-2.0

import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, dedup, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const DIR = 'tools/third_party/makehuman/';
const FILES = ['player-01.glb', 'player-01-match.glb', 'player-01-low.glb'];
const OUT = 'public/assets/player_mh.glb';
const REGION = { 'player-01-body': 0, kit_shirt: 1, kit_shorts: 2, kit_socks: 3, kit_boots: 4, kit_collar: 6, kit_cuff_l: 6, kit_cuff_r: 6, sock_trim_l: 6, sock_trim_r: 6 };
// (The high LOD's separate boot-sole slabs, `Cube*`, are not skinned to the feet: they are left out.)
const RENAME = { Root: 'root', head: 'Head' };

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const docs = [];
for (const f of FILES) docs.push(await io.read(DIR + f));
const base = docs[0];
const root = base.getRoot();
const buffer = root.listBuffers()[0];
const skin = root.listSkins()[0];
const jointNames = skin.listJoints().map((j) => j.getName());
const ib0 = skin.getInverseBindMatrices().getArray();

// Every LOD must use the same joints in the same order with the same bind pose: the joined meshes of all
// LODs are then bound to the base skeleton.
for (let k = 1; k < docs.length; k++) {
  const s = docs[k].getRoot().listSkins()[0];
  const names = s.listJoints().map((j) => j.getName());
  if (names.join() !== jointNames.join()) throw new Error(`${FILES[k]}: joints differ from ${FILES[0]}`);
  const ib = s.getInverseBindMatrices().getArray();
  for (let i = 0; i < ib.length; i++) if (Math.abs(ib[i] - ib0[i]) > 1e-4) throw new Error(`${FILES[k]}: bind pose differs`);
}

/** Read an attribute as plain numbers (dequantising normalised integers). */
function read(acc) {
  const a = acc.getArray();
  if (!acc.getNormalized()) return Array.from(a);
  const max = a instanceof Uint8Array ? 255 : a instanceof Uint16Array ? 65535 : a instanceof Int16Array ? 32767 : a instanceof Int8Array ? 127 : 1;
  return Array.from(a, (v) => Math.max(-1, v / max));
}

/** Join the body and kit pieces of one LOD into a single primitive with a `_REGION` attribute. */
function joined(doc) {
  const pos = [], nor = [], uv = [], jnt = [], wgt = [], reg = [], idx = [];
  let triangles = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    const region = REGION[mesh.getName()];
    if (region === undefined) continue;
    for (const p of mesh.listPrimitives()) {
      const P = read(p.getAttribute('POSITION')), N = read(p.getAttribute('NORMAL')), T = read(p.getAttribute('TEXCOORD_0'));
      const J = read(p.getAttribute('JOINTS_0')), W = read(p.getAttribute('WEIGHTS_0'));
      const C = p.getAttribute('COLOR_0');
      const col = C ? read(C) : null, cs = C ? C.getElementSize() : 0;
      const n = P.length / 3, off = pos.length / 3;
      pos.push(...P);
      nor.push(...N);
      uv.push(...T);
      jnt.push(...J);
      wgt.push(...W);
      for (let i = 0; i < n; i++) {
        // The body's crop of hair is painted near-black in its vertex colours (skin is ~0.30, 0.16, 0.09).
        const dark = region === 0 && col && col[i * cs] + col[i * cs + 1] + col[i * cs + 2] < 0.12;
        reg.push(dark ? 7 : region);
      }
      const I = p.getIndices() ? Array.from(p.getIndices().getArray()) : [...Array(n).keys()];
      for (const i of I) idx.push(i + off);
      triangles += I.length / 3;
    }
  }
  return { pos, nor, uv, jnt, wgt, reg, idx, triangles };
}

const mat = base.createMaterial('footballer').setMetallicFactor(0).setRoughnessFactor(0.7).setDoubleSided(false);
// The skin's fine pore normal map tiles anywhere, so it can serve the whole joined mesh (the kit shader
// softens it on fabric and adds its own weave).
const skinMat = root.listMaterials().find((m) => m.getName() === 'skin');
if (skinMat?.getNormalTexture()) mat.setNormalTexture(skinMat.getNormalTexture()).setNormalScale(skinMat.getNormalScale());

// The node that parents the skinned meshes (the armature object), to hang the new LOD meshes under.
const meshParent = root.listNodes().find((n) => n.getMesh()?.getName() === 'player-01-body').getParentNode();
const sceneOf = root.listScenes()[0];
const report = [];
docs.forEach((doc, k) => {
  const d = joined(doc);
  const acc = (type, arr, Ctor) => base.createAccessor().setType(type).setArray(new Ctor(arr)).setBuffer(buffer);
  const prim = base
    .createPrimitive()
    .setMaterial(mat)
    .setIndices(acc('SCALAR', d.idx, Uint32Array))
    .setAttribute('POSITION', acc('VEC3', d.pos, Float32Array))
    .setAttribute('NORMAL', acc('VEC3', d.nor, Float32Array))
    .setAttribute('TEXCOORD_0', acc('VEC2', d.uv, Float32Array))
    .setAttribute('JOINTS_0', acc('VEC4', d.jnt, Uint16Array))
    .setAttribute('WEIGHTS_0', acc('VEC4', d.wgt, Float32Array))
    .setAttribute('_REGION', acc('SCALAR', d.reg, Float32Array));
  const mesh = base.createMesh(`Body_LOD${k}`).addPrimitive(prim);
  const node = base.createNode(`Body_LOD${k}`).setMesh(mesh).setSkin(skin);
  if (meshParent) meshParent.addChild(node);
  else sceneOf.addChild(node);
  report.push(`LOD${k}: ${d.triangles} triangles, ${d.pos.length / 3} vertices`);
});

// Remove the original pieces (the joined LODs replace them), keep eyes and eyebrows for LOD0.
for (const node of root.listNodes()) {
  const m = node.getMesh();
  if (!m || m.getName().startsWith('Body_LOD')) continue;
  if (REGION[m.getName()] !== undefined || m.getName().startsWith('Cube')) {
    node.dispose();
    continue;
  }
  if (m.getName().startsWith('Sphere')) {
    node.setName('Eyebrows');
    m.setName('Eyebrows');
  }
}
for (const n of root.listNodes()) if (RENAME[n.getName()]) n.setName(RENAME[n.getName()]);
// The upstream procedural clips are not used: the game retargets its own.
for (const a of root.listAnimations()) a.dispose();
// Eyebrows share one material named "eyebrow"; the game recolours it per player.
for (const m of root.listMaterials()) if (m.getName() === 'eyebrow') m.setName('Eyebrows');

await base.transform(prune(), dedup(), reorder({ encoder: MeshoptEncoder }), quantize({ pattern: /^(NORMAL|TEXCOORD_0|WEIGHTS_0)$/, quantizeNormal: 10 }));
base.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(OUT, base);
const bytes = (await import('node:fs')).statSync(OUT).size;
console.log(report.join('\n'));
console.log(`${OUT}: ${(bytes / 1024).toFixed(0)} KB`);
