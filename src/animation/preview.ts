/*
 * Animation contact sheet (QA tool): one clip, several moments side by side, on the game's real character.
 * /anim.html?clip=gf_shot_R&n=6&view=side   (contact frame marked in the label)
 * SPDX-License-Identifier: EPL-2.0
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const q = new URLSearchParams(location.search);
const clipName = q.get('clip') ?? 'gf_shot_R';
const n = Number(q.get('n') ?? 6);
const view = q.get('view') ?? 'side';
const W = innerWidth,
  H = innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(W, H);
document.getElementById('c')!.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1d2533);
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(3, 6, 4);
scene.add(sun);
const grid = new THREE.GridHelper(40, 40, 0x556677, 0x334455);
scene.add(grid);
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const [body, anims, base] = await Promise.all([loader.loadAsync('./assets/player.glb'), loader.loadAsync('./assets/anims_football.glb'), loader.loadAsync('./assets/anims.glb')]);
const clip = [...anims.animations, ...base.animations].find((c) => c.name === clipName);
const label = document.getElementById('l')!;
if (!clip) {
  label.textContent = `no clip ${clipName}: ` + anims.animations.map((c) => c.name).join(' ');
  throw new Error('missing clip');
}
const contact = (clip.userData?.contact as number | undefined) ?? 0.5;
const spacing = 1.6;
const lines: string[] = [];
for (let i = 0; i < n; i++) {
  const t = (i / (n - 1)) * clip.duration * 0.999;
  const o = SkeletonUtils.clone(body.scene);
  o.position.x = (i - (n - 1) / 2) * spacing;
  scene.add(o);
  const mixer = new THREE.AnimationMixer(o);
  const a = mixer.clipAction(clip);
  a.play();
  a.time = t;
  mixer.update(0);
  // a ball at the contact moment, in front of the right/left foot
  if (Math.abs(t / clip.duration - contact) < 0.5 / (n - 1)) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    ball.position.set(o.position.x, 0.11, 0.35);
    scene.add(ball);
  }
  lines.push(`${i}: t=${t.toFixed(2)} (${((t / clip.duration) * 100).toFixed(0)}%)`);
}
label.textContent = `${clipName}  dur ${clip.duration.toFixed(2)}s  contact ${(contact * 100).toFixed(0)}%  view ${view}\n` + lines.join('   ');
const cam = new THREE.PerspectiveCamera(28, W / H, 0.1, 100);
const span = n * spacing;
if (view === "front") cam.position.set(0, 1.1, span * 0.95);
else if (view === 'top') cam.position.set(0, span * 1.8, 0.01);
else cam.position.set(0, 1.1, span * 0.95); // side-ish (character faces +z)
if (view === 'side') {
  // look from the character's right side: characters face +z, so put the camera on +x… rotate rows instead
  scene.children.forEach((c) => {
    if ((c as THREE.Object3D).type === 'Group' || (c as THREE.Mesh).isMesh) c.rotation.y = c === grid ? 0 : -Math.PI / 2;
  });
}
cam.lookAt(0, 0.9, 0);
renderer.render(scene, cam);
(window as unknown as { __ready: boolean }).__ready = true;
