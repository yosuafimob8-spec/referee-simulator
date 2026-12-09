// SPDX-License-Identifier: EPL-2.0
import type { IncidentEvent, PlayerState, TeamSide, Vec3Like } from '../shared/footballApi';
export type Offence='foul'|'offside'|'handball'|'dive'|'injury'|'confrontation';
export function aimedPlayer(players:readonly PlayerState[],origin:Vec3Like,dir:Vec3Like,maxDistance=26):PlayerState|undefined{
 let best:PlayerState|undefined,score=Infinity;
 const n=Math.hypot(dir.x,dir.z)||1;
 for(const p of players){if(p.sentOff)continue;const x=p.pos.x-origin.x,z=p.pos.z-origin.z,d=Math.hypot(x,z);if(d<.35||d>maxDistance)continue;const dot=(x*dir.x+z*dir.z)/(d*n);if(dot<.94)continue;const v=(1-dot)*100+d*.035;if(v<score){score=v;best=p;}}
 return best;
}
export function incidentPlayer(i:IncidentEvent):number|null{
 if(i.type==='foul')return i.offenderId;
 if(i.type==='offside'||i.type==='handball'||i.type==='dive'||i.type==='injury')return i.playerId;
 if(i.type==='confrontation')return i.instigatorId;
 return null;
}
export function chooseIncident(incidents:readonly IncidentEvent[],kind:Offence|undefined,playerId:number|null,at:{x:number;z:number},now:number):IncidentEvent|undefined{
 return incidents.filter(i=>(i.status==='open'||i.status==='advantage')&&(i.type==='foul'||i.type==='offside'||i.type==='handball'||i.type==='dive'||i.type==='injury'||i.type==='confrontation')&&(!kind||i.type===kind)&&now-i.time<=8.01&&now>=i.time&&(playerId===null||incidentPlayer(i)===playerId)&&Math.hypot(i.at.x-at.x,i.at.z-at.z)<=35).sort((a,b)=>b.time-a.time)[0];
}
export const opposite=(t:TeamSide):TeamSide=>t===0?1:0;
export const clampPitch=(v:number,half:number)=>Math.max(-half+0.6,Math.min(half-0.6,v));
/** Move only the referee; never displace AI players or modify the ball. */
export function separateReferee(x:number,z:number,players:readonly {x:number;z:number}[],length:number,width:number){
 for(let k=0;k<3;k++){for(const p of players){const dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz);if(d<.82){const n=d||1;x=clampPitch(p.x+(d?dx/n:1)*.82,length/2);z=clampPitch(p.z+(d?dz/n:0)*.82,width/2);}}}
 return {x,z};
}
