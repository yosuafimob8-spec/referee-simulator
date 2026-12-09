// SPDX-License-Identifier: EPL-2.0
import * as THREE from 'three';
import type { FootballEngine } from '../football/engine';
import type { MatchView } from '../render/matchView';
import { Frame } from '../football/frames';
import type { IncidentEvent, RestartDecision, CardColor, CommandResult, PlayerState } from '../shared/footballApi';
import { expected, applySelection, correctlyIgnored, type Selection } from './liveDecisions';
import { aimedPlayer, chooseIncident, opposite, separateReferee, type Offence } from './interaction';
import { applyReport, loadCareer, newCareer, ranks } from '../../packages/referee-engine/src/career/progression';
import './refereeHud.css';
import { observationLabel } from './observation';
import { RefereeCardView } from './cardView';

type RecordEntry={incident:IncidentEvent;correct?:boolean;critical:boolean};
type Action={label:string;icon:string;run:()=>void;tone?:string};
type Menu='main'|'more'|'restart'|'team'|'card';
const kicks:ReadonlyArray<{label:string;kind:RestartDecision['kind'];indirect?:boolean}>=[{label:'Bebas langsung',kind:'freeKick'},{label:'Bebas tidak langsung',kind:'freeKick',indirect:true},{label:'Penalti',kind:'penalty'},{label:'Lemparan',kind:'throwIn'},{label:'Sepak pojok',kind:'corner'},{label:'Tendangan gawang',kind:'goalKick'}];
const phaseLabel=(p:string)=>p==='halfTime'?'Istirahat':p==='fullTime'?'Selesai':p==='awaitingDecision'?'Bola mati':p==='kickoff'?'Kickoff':p==='stoppage'||p==='restart'?'Restart':'Bola hidup';

export class HumanReferee{
 private root=document.createElement('section');private score=document.createElement('div');private hint=document.createElement('div');private notice=document.createElement('div');private wheel=document.createElement('div');private cross=document.createElement('div');private targetLabel=document.createElement('div');private meter=document.createElement('div');private ballMark=document.createElement('div');private replayBar=document.createElement('div');private playerPicker=document.createElement('div');private reaction=document.createElement('div');private reactionUntil=0;private assistBtn:HTMLButtonElement;private observation:HTMLButtonElement;private cue:{id:number;at:{x:number;z:number};label:string;time:number}|null=null;
 private whistle:HTMLButtonElement;private advantage:HTMLButtonElement;private cameraBtn:HTMLButtonElement;private end:HTMLButtonElement;
 private entries=new Map<number,RecordEntry>();private keys=new Set<string>();private joy={x:0,y:0};private sprint=false;private joystickPointer:number|null=null;private lookPointer:number|null=null;private lookX=0;private lookY=0;
 private yaw=0;private pitch=-.08;private firstPerson=true;private cameraSnap=true;private focus:PlayerState|undefined;private lockedId:number|null=null;private stamina=100;private falseCalls=0;private cardView=new RefereeCardView();
 private whistleId:number|null=null;private whistleTime:number|null=null;private menu:Menu|null=null;private reason:Offence|'noGoal'|'out'|'drop'='foul';private draft:RestartDecision={kind:'freeKick',team:0};private review:{from:number;to:number;t:number;angle:number;x:number;z:number}|null=null;private frame:Frame;private noticeUntil=0;private accum=1;private finished=false;
 private matchId=globalThis.crypto?.randomUUID?.()??String(Date.now())+'-'+Math.random();private lastAudio=0;
 private audio=new Audio('./assets/audio/whistle_short.mp3');
 constructor(private engine:FootballEngine,private view:MatchView,private camera:THREE.PerspectiveCamera,stage:HTMLElement,private assisted=true){
   this.frame=new Frame(engine.frame.playerCount);const o=engine.match.officials.referee;const b=engine.getState().ball.pos;this.yaw=Math.atan2(b.x-o.x,b.z-o.z);engine.match.officials.manualVelocity={x:0,z:0};
   engine.on('incident',i=>{if(i.type==='collision'||i.type==='whistle')return;this.entries.set(i.id,{incident:structuredClone(i),critical:i.type==='goal'||(i.type==='foul'&&(i.facts.insidePenaltyArea||i.suggestion.card==='red'))||(i.type==='handball'&&i.facts.insidePenaltyArea)||(i.type==='injury'&&i.severity==='serious')||(i.type==='confrontation'&&i.violent)});});
   engine.on('incident',i=>{const label=observationLabel(i.type);if(!label||i.status!=='open')return;this.cue={id:i.id,at:{...i.at},label,time:i.time};});
   engine.on('whistle',()=>this.sound());engine.on('reaction',r=>{const labels={appeal:'Pemain meminta keputusan',protest:'Pemain memprotes',innocent:'Pemain membantah',crowdReferee:'Pemain mendekati wasit',confront:'Pemain berkerumun',cardDismay:'Reaksi terhadap kartu',celebrateDecision:'Pemain bereaksi'};this.reaction.textContent=labels[r.kind];this.reactionUntil=performance.now()+2400;this.reaction.hidden=false;});engine.on('card',r=>{this.cardView.show(r.card);});
   this.root.className='ref-v3';this.root.dataset.build='V0.3.3-INTEGRATED';stage.append(this.root);
   this.score.className='score';this.hint.className='hint';this.notice.className='notice';this.notice.hidden=true;this.notice.setAttribute('aria-live','polite');this.meter.className='meter';this.cross.className='cross';this.targetLabel.className='target';this.ballMark.className='ballmark';this.ballMark.textContent='● BOLA';this.ballMark.hidden=true;this.wheel.className='wheel';this.wheel.hidden=true;this.wheel.setAttribute('role','dialog');this.wheel.setAttribute('aria-label','Keputusan wasit');this.replayBar.className='replaybar';this.replayBar.hidden=true;
   const badge=document.createElement('small');badge.className='build';badge.textContent='V0.3.3 · INTEGRATED';
   this.root.append(this.score,this.hint,this.notice,this.meter,this.cross,this.targetLabel,this.ballMark,badge);
   this.assistBtn=this.button(this.root,'',()=>{this.assisted=!this.assisted;this.refresh(1);},'assist');this.observation=this.button(this.root,'',()=>this.lookAtObservation(),'observation');this.observation.hidden=true;
   const dock=document.createElement('div');dock.className='dock';this.root.append(dock);
   this.whistle=this.button(dock,'Peluit kickoff',()=>this.onWhistle(),'whistle');
   this.advantage=this.button(dock,'Advantage',()=>this.onAdvantage(),'secondary');
   this.end=this.button(dock,'Akhiri babak',()=>{if(this.engine.getClock().periodDue)this.say(this.engine.commands.endPeriod());this.refresh(1);},'secondary');
   this.cameraBtn=this.button(this.root,'Kamera 3P',()=>{this.firstPerson=!this.firstPerson;this.cameraSnap=true;this.refresh(1);},'camera');
   this.playerPicker.className='playerpicker';this.playerPicker.hidden=true;this.playerPicker.setAttribute('role','dialog');this.playerPicker.setAttribute('aria-label','Pilih pemain');this.reaction.className='reaction';this.reaction.hidden=true;this.root.append(this.wheel,this.replayBar,this.playerPicker,this.reaction);
   const joy=document.createElement('div');joy.className='joy';joy.setAttribute('aria-label','Joystick gerak');const knob=document.createElement('div');knob.className='knob';joy.append(knob);this.root.append(joy);
   const update=(e:PointerEvent)=>{const r=joy.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/(r.width/2),y=(r.top+r.height/2-e.clientY)/(r.height/2);const n=Math.max(1,Math.hypot(x,y));x/=n;y/=n;this.joy={x,y};knob.style.transform='translate('+x*r.width*.28+'px,'+(-y*r.height*.28)+'px)';};
   joy.onpointerdown=e=>{if(this.joystickPointer!==null)return;this.joystickPointer=e.pointerId;joy.setPointerCapture(e.pointerId);update(e);};joy.onpointermove=e=>{if(e.pointerId===this.joystickPointer)update(e);};
   const release=(e:PointerEvent)=>{if(e.pointerId===this.joystickPointer){this.joystickPointer=null;this.joy={x:0,y:0};knob.style.transform='';}};joy.onpointerup=release;joy.onpointercancel=release;joy.onlostpointercapture=release;
   const run=this.button(this.root,'SPRINT',()=>{},'sprint');run.onpointerdown=e=>{run.setPointerCapture(e.pointerId);this.sprint=true;};run.onpointerup=run.onpointercancel=run.onlostpointercapture=()=>{this.sprint=false;};
   const look=document.createElement('div');look.className='look';look.setAttribute('aria-label','Geser untuk melihat');this.root.prepend(look);
   look.onpointerdown=e=>{if(this.lookPointer!==null||this.review||this.menu)return;this.lookPointer=e.pointerId;this.lookX=e.clientX;this.lookY=e.clientY;look.setPointerCapture(e.pointerId);};
   look.onpointermove=e=>{if(e.pointerId!==this.lookPointer||this.paused)return;this.yaw-=(e.clientX-this.lookX)*.005;this.pitch=THREE.MathUtils.clamp(this.pitch+(e.clientY-this.lookY)*.004,-.85,.4);this.lookX=e.clientX;this.lookY=e.clientY;};
   const clearLook=(e:PointerEvent)=>{if(e.pointerId===this.lookPointer)this.lookPointer=null;};look.onpointerup=clearLook;look.onpointercancel=clearLook;look.onlostpointercapture=clearLook;
   window.addEventListener('keydown',e=>{if(e.repeat&&[' ','e','c'].includes(e.key.toLowerCase()))return;const k=e.key.toLowerCase();if(k===' '){e.preventDefault();this.onWhistle();}else if(k==='e'){this.onAdvantage();}else if(k==='c'){this.cameraBtn.click();}else if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift','q','r'].includes(k)){e.preventDefault();this.keys.add(k);}});
   window.addEventListener('keyup',e=>this.keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>{this.keys.clear();this.joy={x:0,y:0};this.sprint=false;this.joystickPointer=null;this.lookPointer=null;knob.style.transform='';});
   this.refresh(1);
 }
 private button(parent:HTMLElement,label:string,fn:()=>void,cls=''){const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.onclick=()=>{fn();b.blur();};parent.append(b);return b;}
 private sound(){const now=performance.now();if(now-this.lastAudio<350)return;this.lastAudio=now;this.audio.currentTime=0;void this.audio.play().catch(()=>{});}
 private say(r:CommandResult|string){this.notice.textContent=typeof r==='string'?r:r.ok?'Keputusan diterapkan':r.reason??'Perintah ditolak';this.notice.hidden=false;this.noticeUntil=performance.now()+2200;}
 get reviewing(){return !!this.review;}
 get paused(){return !!this.review||!!this.menu;}
 get simulationPaused(){return !!this.review;}
 private dead(){const a=this.engine.match.awaiting;return a&&(a.type==='goal'||a.type==='ballOut')?a:null;}
 private candidate(kind?:Offence){const s=this.engine.getState();const o=this.engine.match.officials.referee;return chooseIncident(s.openIncidents,kind,this.lockedId,{x:o.x,z:o.z},this.whistleTime??s.clock.simTime);}
 private lookAtObservation(){if(!this.cue||this.menu||this.review)return;const o=this.engine.match.officials.referee;this.yaw=Math.atan2(this.cue.at.x-o.x,this.cue.at.z-o.z);this.pitch=-.08;this.cameraSnap=true;}
 private onWhistle(){const s=this.engine.getState();if(this.review||this.finished)return;if(this.menu){this.say('Selesaikan keputusan terlebih dahulu');return;}
   if(s.phase==='kickoff'||s.phase==='halfTime'){this.sound();this.say(this.engine.commands.whistleKickoff());return;}
   if(s.phase!=='playing'&&s.phase!=='awaitingDecision'){this.say('Tunggu restart');return;}
   this.lockedId=this.focus?.id??null;this.whistleTime=s.clock.simTime;
   if(s.phase==='playing'){const r=this.engine.commands.whistle();if(!r.ok){this.whistleTime=null;this.say(r);return;}this.whistleId=Number(r.reason);}
   else{this.whistleId=null;this.sound();}
   this.menu='main';this.renderWheel();this.refresh(1);
 }
 private onAdvantage(){if(this.paused||this.engine.getState().phase!=='playing')return;this.lockedId=this.focus?.id??null;const i=this.candidate();if(!i||(i.type!=='foul'&&i.type!=='handball')){this.falseCalls++;this.say('Advantage');return;}
   const r=this.engine.commands.playAdvantage(i.id);this.say(r);if(r.ok){const e=this.entries.get(i.id);if(e)e.correct=expected(i,{call:'advantage',restart:{kind:'freeKick',team:0},card:null,playerId:null});}}
 private selectReason(reason:typeof this.reason){this.reason=reason;this.menu='restart';this.renderWheel();}
 private renderWheel(){this.wheel.replaceChildren();this.playerPicker.hidden=true;this.wheel.hidden=!this.menu||!!this.review;if(this.wheel.hidden)return;
   const dead=this.dead();const actions:Action[]=[];
   const add=(label:string,icon:string,run:()=>void,tone?:string)=>actions.push({label,icon,run,tone});
   let heading='KEPUTUSAN WASIT';
   if(this.menu==='main'){
     if(dead){if(dead.type==='goal'){add('Sahkan gol','✓',()=>this.finishCall('goal'));add('Batalkan gol','×',()=>this.selectReason('noGoal'));}else add('Bola keluar','↗',()=>this.selectReason('out'));}
     else{add('Pelanggaran','!',()=>this.selectReason('foul'));add('Offside','⚑',()=>this.selectReason('offside'));add('Handball','✋',()=>this.selectReason('handball'));add('Lainnya','…',()=>{this.menu='more';this.renderWheel();});add('Peluit keliru','×',()=>this.finishWrongWhistle());}
     add('VAR / Replay','▣',()=>this.startReview());
   }else if(this.menu==='more'){
     heading='INSIDEN LAIN';add('Diving','!',()=>this.selectReason('dive'));add('Pemain cedera','+',()=>this.selectReason('injury'));add('Keributan','!',()=>this.selectReason('confrontation'));add('Dropped ball','↓',()=>this.selectReason('drop'));add('Kembali','↶',()=>{this.menu='main';this.renderWheel();});
   }else if(this.menu==='restart'){
     heading='PILIH RESTART';
     for(const k of (this.reason==='out'?kicks.slice(3):['drop','injury','confrontation'].includes(this.reason)?[{label:'Dropped ball',kind:'dropBall' as const}]:kicks.slice(0,3).concat(this.reason==='noGoal'?kicks.slice(4):[])))add(k.label,'↗',()=>{this.draft={kind:k.kind,team:0,indirect:'indirect' in k?k.indirect:undefined};this.menu='team';this.renderWheel();});
     add('Kembali','↶',()=>{this.menu='main';this.renderWheel();});
   }else if(this.menu==='team'){
     heading='TIM PENERIMA';const s=this.engine.getState();for(const t of s.teams)add(t.name,'#',()=>{this.draft.team=t.side;if(['foul','handball','dive','confrontation'].includes(this.reason)){this.menu='card';this.renderWheel();}else this.finishCall();});
     add('Kembali','↶',()=>{this.menu='restart';this.renderWheel();});
   }else{
     heading='SANKSI';add('Tanpa kartu','—',()=>this.finishCall());add('Kartu kuning','▮',()=>this.finishCall(undefined,'yellow'),'yellow');add('Kartu merah','▮',()=>this.finishCall(undefined,'red'),'red');add('Kembali','↶',()=>{this.menu='team';this.renderWheel();});
   }
   const core=document.createElement('div');core.className='wheelcore';const h=document.createElement('strong');h.textContent=heading;const sub=document.createElement('small');const p=this.engine.getState().players.find(p=>p.id===this.lockedId);sub.textContent=p?'#'+p.number+' '+p.name:'Tidak ada pemain terkunci';core.append(h,sub);if(!dead){this.button(core,'Pilih pemain',()=>this.openPlayerPicker(),'pickplayer');}this.wheel.append(core);
   actions.forEach((a,j)=>{const angle=-Math.PI/2+j*2*Math.PI/actions.length;const b=this.button(this.wheel,'',a.run,'slice '+(a.tone??''));b.style.setProperty('--x',String(Math.cos(angle)));b.style.setProperty('--y',String(Math.sin(angle)));const ic=document.createElement('span');ic.textContent=a.icon;const t=document.createElement('small');t.textContent=a.label;b.append(ic,t);b.setAttribute('aria-label',a.label);});
 }
 private openPlayerPicker(){if(!this.menu||this.review)return;this.wheel.hidden=true;this.playerPicker.hidden=false;this.playerPicker.replaceChildren();const title=document.createElement('strong');title.textContent='Pilih pemain yang terlibat';this.playerPicker.append(title);const s=this.engine.getState(),o=this.engine.match.officials.referee;const list=document.createElement('div');list.className='playerlist';const players=s.players.filter(p=>!p.sentOff).sort((a,b)=>Math.hypot(a.pos.x-o.x,a.pos.z-o.z)-Math.hypot(b.pos.x-o.x,b.pos.z-o.z));for(const p of players){const b=this.button(list,s.teams[p.team].name+' · #'+p.number+' '+p.name,()=>{this.lockedId=p.id;this.renderWheel();});b.setAttribute('aria-pressed',String(this.lockedId===p.id));}this.playerPicker.append(list);this.button(this.playerPicker,'Tanpa target',()=>{this.lockedId=null;this.renderWheel();});this.button(this.playerPicker,'Kembali',()=>this.renderWheel());}
 private finishWrongWhistle(){const s=this.engine.getState();const i=this.candidate();if(i){const e=this.entries.get(i.id);if(e)e.correct=false;}const restart:RestartDecision={kind:'dropBall',team:s.possession??s.ball.lastTouchTeam??0,at:{x:s.ball.pos.x,z:s.ball.pos.z}};const r=this.whistleId!==null?this.engine.commands.confirmRestart(this.whistleId,restart):this.engine.commands.stopPlay(restart,'Peluit keliru');if(r.ok){if(!i)this.falseCalls++;this.closeDecision();}this.say(r);}
 private finishCall(goal?:'goal',card:CardColor|null=null){
   if(!this.menu||this.review)return;const s=this.engine.getState();const dead=this.dead();
   let i:IncidentEvent|null|undefined=dead;let sel:Selection|undefined;
   if(dead){if(goal&&dead.type==='goal')sel={call:'goal',restart:{kind:'kickoff',team:opposite(dead.team)},card:null,playerId:null};else if(dead.type==='goal')sel={call:'noGoal',restart:this.draft,card:null,playerId:null};else sel={call:'restart',restart:this.draft,card:null,playerId:null};}
   else if(this.reason!=='drop'&&this.reason!=='out'&&this.reason!=='noGoal'){i=this.candidate(this.reason);if(i)sel={call:'penalise',restart:this.draft,card,playerId:this.lockedId};}
   if(card&&this.lockedId===null){this.openPlayerPicker();this.say('Pilih pemain, lalu pilih kartu');return;}
   let r:CommandResult;let ok=false;
   if(i&&sel){const applied=applySelection(this.engine.commands,i,sel,s.players);r=applied.result;ok=expected(i,sel)&&!applied.cardFailed;const e=this.entries.get(i.id);if(e&&r.ok)e.correct=ok;if(applied.cardFailed)this.say('Restart diterapkan, kartu ditolak');}
   else{const restart={...this.draft,at:{x:s.ball.pos.x,z:s.ball.pos.z}};r=this.whistleId!==null&&this.draft.kind==='dropBall'?this.engine.commands.confirmRestart(this.whistleId,restart):this.engine.commands.stopPlay(restart,'Keputusan tanpa insiden terverifikasi');if(r.ok&&card&&this.lockedId!==null){const cr=this.engine.commands.showCard(this.lockedId,card,'Keputusan wasit');if(!cr.ok)this.say(cr);}}
   if(r.ok){if(!i||!sel)this.falseCalls++;this.closeDecision();}
   this.say(r);
 }
 private closeDecision(){this.menu=null;this.whistleId=null;this.whistleTime=null;this.lockedId=null;this.wheel.hidden=true;this.playerPicker.hidden=true;this.cameraSnap=true;this.refresh(1);}
 private startReview(){if(this.review||!this.menu)return;const s=this.engine.getState();const target=this.dead()?.id??this.whistleId;const i=target===null||target===undefined?null:this.engine.evidence(target);const range=this.engine.replay.range();const from=Math.max(i?.replayWindow.from??s.clock.simTime-4,range.from),to=Math.min(i?.replayWindow.to??s.clock.simTime,range.to);if(to-from<.15||!this.engine.replay.sample(from,this.frame)){this.say('Rekaman belum tersedia');return;}
   this.review={from,to,t:from,angle:0,x:i?.at.x??s.ball.pos.x,z:i?.at.z??s.ball.pos.z};this.wheel.hidden=true;this.replayBar.hidden=false;this.replayBar.replaceChildren();const label=document.createElement('strong');label.textContent='REPLAY · 0.65×';this.replayBar.append(label);for(const [j,n] of ['Samping','Belakang','Atas'].entries())this.button(this.replayBar,n,()=>{if(this.review)this.review.angle=j;});this.button(this.replayBar,'Ulangi',()=>{if(this.review)this.review.t=this.review.from;});this.button(this.replayBar,'Kembali',()=>{this.review=null;this.replayBar.hidden=true;this.cameraSnap=true;this.renderWheel();this.refresh(1);});this.refresh(1);}
 reviewFrame(dt:number):Frame|undefined{const r=this.review;if(!r)return;const n=r.t+dt*.65;r.t=n>r.to?r.from:n;return this.engine.replay.sample(r.t,this.frame)?this.frame:undefined;}
 updateReviewCamera(){const r=this.review;if(!r)return;const pos=r.angle===0?[r.x,r.z+12,5]:r.angle===1?[r.x-12,r.z,3]:[r.x,r.z+1,19];this.camera.position.set(pos[0],pos[2],pos[1]);this.camera.lookAt(r.x,.6,r.z);this.camera.fov=58;this.camera.updateProjectionMatrix();}
 beforeStep(){const o=this.engine.match.officials.referee;this.engine.commands.setRefereePosition(o.x,o.z);const down=(...k:string[])=>k.some(x=>this.keys.has(x));const x=this.joy.x+Number(down('d','arrowright'))-Number(down('a','arrowleft')),y=this.joy.y+Number(down('w','arrowup'))-Number(down('s','arrowdown'));const n=Math.max(1,Math.hypot(x,y));const speed=(this.sprint||down('shift'))&&this.stamina>3?6.5:3.8;
   const vx=(y*Math.sin(this.yaw)-x*Math.cos(this.yaw))*speed/n,vz=(y*Math.cos(this.yaw)+x*Math.sin(this.yaw))*speed/n;
   this.engine.match.officials.manualVelocity=this.paused||this.engine.finished?{x:0,z:0}:{x:vx,z:vz};}
 drawCard(renderer:THREE.WebGLRenderer,dt:number){this.cardView.update(dt);const visible=this.firstPerson&&!this.review&&!this.menu&&this.cardView.active;this.root.dataset.cardView=visible?'visible':'hidden';if(visible)this.cardView.draw(renderer,this.camera.aspect);}
 updateCamera(dt:number){const o=this.engine.match.officials.referee;const s=this.engine.getState();const down=(...k:string[])=>k.some(x=>this.keys.has(x));if(!this.paused){this.yaw+=(Number(down('q'))-Number(down('r')))*dt*1.8;const movement=Math.hypot(o.vx,o.vz);this.stamina=THREE.MathUtils.clamp(this.stamina+dt*(movement>5?-5:movement<.5?8:2),0,100);}
   // Resolve referee-only overlap against current player positions; no changes to player/ball physics.
   if(!this.paused){const p=separateReferee(o.x,o.z,s.players.filter(p=>!p.sentOff).map(p=>p.pos),s.pitch.length,s.pitch.width);o.x=p.x;o.z=p.z;o.facing=Math.PI/2-this.yaw;}
   const first=this.firstPerson;if(this.view.hideHumanReferee!==first)this.cameraSnap=true;this.view.hideHumanReferee=first;
   const sy=Math.sin(this.yaw),cy=Math.cos(this.yaw);const cp=Math.cos(this.pitch),sp=Math.sin(this.pitch);const dir=new THREE.Vector3(sy*cp,sp,cy*cp);
   const desired=new THREE.Vector3(o.x-(first?0:sy*6.8),first?1.68:3.7,o.z-(first?0:cy*6.8));
   const k=this.cameraSnap?1:1-Math.exp(-dt*(first?25:11));this.camera.position.lerp(desired,k);
   const target=first?this.camera.position.clone().add(dir):new THREE.Vector3(o.x+sy*9,Math.max(.7,1.5+sp*9),o.z+cy*9);
   this.camera.lookAt(target);this.camera.fov=first?74:62;this.camera.updateProjectionMatrix();this.camera.updateMatrixWorld();this.cameraSnap=false;
   this.focus=aimedPlayer(s.players,{x:o.x,y:1.68,z:o.z},{x:sy,y:0,z:cy});this.cross.classList.toggle('locked',!!this.focus);this.targetLabel.textContent=this.focus?'#'+this.focus.number+' '+this.focus.name:'';
   const b=new THREE.Vector3(s.ball.pos.x,s.ball.pos.y,s.ball.pos.z).project(this.camera);const ahead=dir.dot(new THREE.Vector3(s.ball.pos.x-o.x,s.ball.pos.y-1.68,s.ball.pos.z-o.z))>0;this.ballMark.hidden=ahead&&Math.abs(b.x)<.92&&Math.abs(b.y)<.87;
   if(!this.ballMark.hidden){const side=Math.sign((s.ball.pos.x-o.x)*(-cy)+(s.ball.pos.z-o.z)*sy);this.ballMark.style.left=side<0?'10%':'90%';this.ballMark.style.top='42%';this.ballMark.textContent=side<0?'◀ BOLA':'BOLA ▶';}
 }
 refresh(dt:number){this.accum+=dt;if(this.accum<.12)return;this.accum=0;const s=this.engine.getState(),c=s.clock;
   this.score.textContent=s.teams[0].name+'  '+s.teams[0].score+' – '+s.teams[1].score+'  '+s.teams[1].name+'  |  '+c.minute+':'+String(c.second).padStart(2,'0')+(c.regulationOver?' +'+Math.floor(c.addedElapsed):'');
   this.hint.textContent=this.review?'Tayangan ulang':this.menu?'Peluit dibunyikan · pilih keputusan':phaseLabel(s.phase);
   this.assistBtn.textContent=this.assisted?'Bantuan: ON':'Bantuan: OFF';this.assistBtn.setAttribute('aria-pressed',String(this.assisted));const cue=this.cue;const active=cue&&c.simTime-cue.time<=8&&s.openIncidents.some(i=>i.id===cue.id&&i.status==='open');this.observation.hidden=!(this.assisted&&active&&!this.menu&&!this.review&&s.phase==='playing');if(cue&&!this.observation.hidden)this.observation.textContent=cue.label+' · Lihat';
   this.meter.textContent='STAMINA '+Math.round(this.stamina)+'%';this.cameraBtn.textContent=this.firstPerson?'Kamera 3P':'Kamera 1P';
   this.whistle.textContent=s.phase==='kickoff'||s.phase==='halfTime'?'Peluit kickoff':'PELUIT';this.whistle.disabled=this.paused||!['playing','awaitingDecision','kickoff','halfTime'].includes(s.phase);
   this.advantage.hidden=this.paused||s.phase!=='playing';this.end.hidden=this.paused||!c.periodDue||s.phase==='awaitingDecision'||s.phase==='fullTime'||s.phase==='halfTime'||s.phase==='kickoff';
   this.cross.hidden=!!this.review;this.targetLabel.hidden=!!this.review||!!this.menu;
   if(performance.now()>this.noticeUntil)this.notice.hidden=true;if(performance.now()>this.reactionUntil)this.reaction.hidden=true;
   if(this.engine.finished&&!this.finished){this.finished=true;this.finalReport();}
 }
 private finalReport(){const records=[...this.entries.values()];const total=records.length+this.falseCalls;const correct=records.filter(r=>r.correct===true||(r.correct===undefined&&correctlyIgnored(r.incident))).length;const criticalErrors=records.filter(r=>r.critical&&r.correct!==true&&!(r.correct===undefined&&correctlyIgnored(r.incident))).length;const rating=total?Math.max(0,Math.round((10*correct/total-.4*criticalErrors)*10)/10):null;let career=newCareer();try{const raw=localStorage.getItem('referee-career-v1');if(raw)career=loadCareer(raw);}catch{}
   career=applyReport(career,{matchId:this.matchId,rating,total,criticalErrors});let saved=true;try{localStorage.setItem('referee-career-v1',JSON.stringify(career));}catch{saved=false;}
   const report=document.createElement('div');report.className='report';const count=(kind:IncidentEvent['type'])=>records.filter(r=>r.incident.type===kind).length;report.textContent='Terdeteksi: '+count('foul')+' pelanggaran · '+count('offside')+' offside · '+count('handball')+' kontak lengan | Akurasi '+correct+'/'+total+' · Rating '+(rating??'—')+' · Peluit salah '+this.falseCalls+' · '+ranks[career.rank]+' · XP '+career.xp+(saved?'':' · gagal simpan');this.button(report,'Pertandingan baru',()=>location.reload());this.root.append(report);}
}
