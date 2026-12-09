// SPDX-License-Identifier: EPL-2.0
// Original procedural, camera-local referee arm and card. No third-party model copied.
import * as THREE from 'three';
import type { CardColor } from '../shared/footballApi';
export const CARD_DURATION=2.65;
export function cardPose(t:number){const smooth=(v:number)=>{const n=Math.max(0,Math.min(1,v));return n*n*(3-2*n);};return smooth(t/.38)*(1-smooth((t-2.15)/.5));}
export class RefereeCardView {
 private scene=new THREE.Scene();
 private camera=new THREE.PerspectiveCamera(56,1,.025,5);
 private arm=new THREE.Group();
 private hand=new THREE.Group();
 private card:THREE.Mesh<THREE.BoxGeometry,THREE.MeshStandardMaterial>;
 private age=CARD_DURATION;
 private skin=new THREE.MeshStandardMaterial({color:0xb98159,roughness:.76});
 private sleeve=new THREE.MeshStandardMaterial({color:0x172638,roughness:.88});
 private joint=new THREE.SphereGeometry(1,12,8);
 constructor(){
  this.scene.add(new THREE.HemisphereLight(0xfff2db,0x697d91,2.1));
  const light=new THREE.DirectionalLight(0xfff5dd,2.0);light.position.set(-2,3,2);this.scene.add(light);
  this.scene.add(this.arm);
  const ell=(parent:THREE.Group,x:number,y:number,z:number,sx:number,sy:number,sz:number,material=this.skin)=>{const a=new THREE.Mesh(this.joint,material);a.position.set(x,y,z);a.scale.set(sx,sy,sz);parent.add(a);return a;};
  const segment=(parent:THREE.Group,a:THREE.Vector3,b:THREE.Vector3,ra:number,rb:number,mat:THREE.MeshStandardMaterial)=>{const delta=b.clone().sub(a);const g=new THREE.Mesh(new THREE.CylinderGeometry(rb,ra,delta.length(),12),mat);g.position.copy(a).add(b).multiplyScalar(.5);g.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());parent.add(g);};
  const V=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
  segment(this.arm,V(.21,-.46,.12),V(.115,-.21,.06),.067,.047,this.sleeve);
  segment(this.arm,V(.115,-.21,.06),V(.025,-.01,0),.047,.026,this.skin);
  ell(this.arm,.115,-.21,.06,.047,.047,.047);
  this.hand.position.set(.025,0,0);this.arm.add(this.hand);
  ell(this.hand,0,.035,0,.038,.058,.022);
  // Fold the index/middle/ring/little fingers over the lower part of the card.
  for(let i=0;i<4;i++){const x=-.026+i*.016,y=.078-(i===3?.012:0);ell(this.hand,x,y,.002,.009,.025,.012);ell(this.hand,x,y+.015,-.012,.009,.013,.011);}
  const thumb=ell(this.hand,-.035,.045,.02,.012,.028,.014);thumb.rotation.z=-.6;
  this.card=new THREE.Mesh(new THREE.BoxGeometry(.086,.125,.002),new THREE.MeshStandardMaterial({color:0xfacc15,roughness:.45}));
  this.card.position.set(0,.128,-.013);this.card.rotation.z=.035;this.hand.add(this.card);
 }
 show(color:CardColor){this.card.material.color.set(color==='red'?0xe5262a:0xffd32a);this.age=0;}
 get active(){return this.age<CARD_DURATION;}
 update(dt:number){this.age=Math.min(CARD_DURATION,this.age+Math.max(0,dt));}
 draw(renderer:THREE.WebGLRenderer,aspect:number){
  if(!this.active)return;
  const p=cardPose(this.age),sway=Math.sin(this.age*4)*.008;
  this.arm.position.set(Math.min(.30,.15*aspect)+sway,-.48+.60*p,-.63-.035*p);
  this.arm.rotation.set(-.08-.20*p,-.12,.12-.20*p);
  this.hand.rotation.x=.18-.22*p;
  this.camera.aspect=aspect;this.camera.updateProjectionMatrix();
  const clear=renderer.autoClear;renderer.autoClear=false;
  try{renderer.clearDepth();renderer.render(this.scene,this.camera);}finally{renderer.autoClear=clear;}
 }
}
