// SPDX-License-Identifier: EPL-2.0
import * as THREE from 'three';
import type { FootballEngine } from '../football/engine';
import type { MatchView } from '../render/matchView';
import { Frame } from '../football/frames';
import type { IncidentEvent, RestartKind, TeamSide, CardColor } from '../shared/footballApi';
import { availableCalls, applySelection, expected, allowedReview, type Call, type Selection } from './liveDecisions';
import { followCamera, moveIntent, type CameraPose } from '../../packages/referee-engine/src/camera/follow';
import { applyReport, loadCareer, newCareer, ranks } from '../../packages/referee-engine/src/career/progression';
const labels:Record<Call,string>={dismiss:'Lanjutkan',penalise:'Pelanggaran',advantage:'Advantage',goal:'Sahkan gol',noGoal:'Batalkan gol',restart:'Bola keluar'};
const descriptions:Record<IncidentEvent['type'],string>={foul:'Kontak pemain',offside:'Situasi serangan',handball:'Kontak bola dengan lengan',collision:'Benturan',goal:'Bola masuk gawang',ballOut:'Bola melewati garis'};
const opts:readonly [string,string][]=[['freeKick','Bebas langsung'],['indirect','Bebas tidak langsung'],['penalty','Penalti'],['throwIn','Lemparan ke dalam'],['corner','Sepak pojok'],['goalKick','Tendangan gawang'],['dropBall','Dropped ball'],['kickoff','Kickoff']];
type RecordEntry={incident:IncidentEvent;correct?:boolean;critical:boolean};
export class HumanReferee{
  private root=document.createElement('section'); private score=document.createElement('div');private note=document.createElement('div');private result=document.createElement('div');private choices=document.createElement('div');
  private pick=document.createElement('select');private restart=document.createElement('select');private team=document.createElement('select');private card=document.createElement('select');private player=document.createElement('select');private call=document.createElement('select');
  private kickoff:HTMLButtonElement;private end:HTMLButtonElement;private submit:HTMLButtonElement;private varBtn:HTMLButtonElement;private close:HTMLButtonElement;
  private entries=new Map<number,RecordEntry>();private selected=-1;private keys=new Set<string>();private joy={x:0,y:0};private sprint=false;private pointer:number|null=null;private yaw=0;private pose:CameraPose;private frame:Frame;private review:{from:number;to:number;t:number;id:number}|null=null;private accum=1;private finished=false;
  private matchId=globalThis.crypto?.randomUUID?.()??String(Date.now())+'-'+Math.random();
  constructor(private engine:FootballEngine,private view:MatchView,private camera:THREE.PerspectiveCamera,stage:HTMLElement){
    const o=engine.match.officials.referee;this.pose={position:{x:o.x,y:3,z:o.z-5},target:{x:o.x,y:1.4,z:o.z}};this.frame=new Frame(engine.frame.playerCount);
    engine.match.officials.manualVelocity={x:0,z:0};
    engine.on('incident',i=>{if(i.type==='collision')return;this.entries.set(i.id,{incident:structuredClone(i),critical:i.type==='goal'||(i.type==='foul'&&(i.facts.insidePenaltyArea||i.suggestion.card==='red'))||(i.type==='handball'&&i.facts.insidePenaltyArea)});});
    const css=document.createElement('style');css.textContent=`
    .ref-game{position:fixed;inset:0;pointer-events:none;color:#fff;font:13px system-ui;z-index:8}
    .ref-game button,.ref-game select{pointer-events:auto;min-height:40px;color:#fff;background:#17283c;border:1px solid #7891aa;border-radius:7px;padding:5px 8px;font:inherit;max-width:100%;touch-action:manipulation}
    .ref-game button:disabled{opacity:.42}.ref-game .panel{position:absolute;right:10px;bottom:10px;width:min(390px,56vw);background:#071321e8;padding:8px;border-radius:12px;display:flex;flex-wrap:wrap;gap:5px;max-height:70vh;overflow:auto;pointer-events:auto}
    .ref-game .headline{position:absolute;top:10px;left:50%;transform:translateX(-50%);padding:9px;background:#071321dd;border-radius:9px;text-align:center}
    .ref-game .wide{width:100%}.ref-game .joy{position:absolute;left:20px;bottom:22px;width:112px;height:112px;border:2px solid #c8d5e0;border-radius:50%;background:#10203380;pointer-events:auto;touch-action:none;display:grid;place-items:center}
    .ref-game .knob{width:44px;height:44px;background:#d5e7f0aa;border-radius:50%;pointer-events:none}.ref-game .run{position:absolute;left:145px;bottom:38px;touch-action:none}.ref-game .actions{display:flex;gap:5px;flex-wrap:wrap;width:100%}
    @media(max-height:450px){.ref-game .panel{max-height:64vh}.ref-game button,.ref-game select{min-height:34px;font-size:12px}}
    `;document.head.append(css);this.root.className='ref-game';stage.append(this.root);
    this.score.className='headline';this.root.append(this.score);
    const panel=document.createElement('div');panel.className='panel';this.note.className='wide';this.result.className='wide';this.result.setAttribute('aria-live','polite');panel.append(this.note,this.pick,this.choices,this.result);this.choices.className='actions';
    const add=(select:HTMLSelectElement,options:readonly (readonly [string,string])[],label:string)=>{select.setAttribute('aria-label',label);this.fill(select,options);this.choices.append(select);};
    this.pick.setAttribute('aria-label','Insiden');this.pick.onchange=()=>{this.selected=Number(this.pick.value);this.syncSelection();};
    add(this.call,[],'Keputusan');add(this.restart,opts,'Restart');add(this.team,[['0','Tuan rumah'],['1','Tamu']],'Tim penerima');add(this.card,[['','Tanpa kartu'],['yellow','Kuning'],['red','Merah']],'Kartu');add(this.player,[['','Pilih pemain'],...engine.getState().players.map(p=>[String(p.id),p.name+' #'+p.number] as const)],'Pemain');
    this.call.onchange=()=>this.syncFields();
    const button=(label:string,fn:()=>void)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;panel.append(b);return b;};
    this.kickoff=button('Peluit kickoff',()=>this.say(engine.commands.whistleKickoff()));
    this.end=button('Akhiri babak',()=>{if(engine.getClock().periodDue)this.say(engine.commands.endPeriod());});
    this.submit=button('Terapkan',()=>this.commit());
    this.varBtn=button('Tinjau VAR',()=>this.startReview());
    this.close=button('Tutup tayangan',()=>{this.review=null;this.refresh(1);});
    this.root.append(panel);
    const joy=document.createElement('div');joy.className='joy';joy.setAttribute('aria-label','Joystick wasit');const knob=document.createElement('div');knob.className='knob';joy.append(knob);this.root.append(joy);
    const update=(e:PointerEvent)=>{const r=joy.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/(r.width/2),y=(r.top+r.height/2-e.clientY)/(r.height/2);const n=Math.max(1,Math.hypot(x,y));x/=n;y/=n;this.joy={x,y};knob.style.transform='translate('+x*32+'px,'+(-y*32)+'px)';};
    joy.onpointerdown=e=>{if(this.pointer!==null)return;this.pointer=e.pointerId;joy.setPointerCapture(e.pointerId);update(e);};joy.onpointermove=e=>{if(e.pointerId===this.pointer)update(e);};
    const release=(e:PointerEvent)=>{if(e.pointerId===this.pointer){this.pointer=null;this.joy={x:0,y:0};knob.style.transform='';}};joy.onpointerup=release;joy.onpointercancel=release;joy.onlostpointercapture=release;
    const run=document.createElement('button');run.className='run';run.textContent='Sprint';run.onpointerdown=e=>{run.setPointerCapture(e.pointerId);this.sprint=true;};run.onpointerup=run.onpointercancel=run.onlostpointercapture=()=>{this.sprint=false;};this.root.append(run);
    window.addEventListener('keydown',e=>{if((e.target as HTMLElement)?.matches('input,select,button'))return;if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(e.key.toLowerCase())){e.preventDefault();this.keys.add(e.key.toLowerCase());}});
    window.addEventListener('keyup',e=>this.keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>{this.keys.clear();this.joy={x:0,y:0};this.sprint=false;this.pointer=null;knob.style.transform='';});
    this.refresh(1);
  }
  private fill(s:HTMLSelectElement,options:readonly (readonly [string,string])[]){s.replaceChildren(...options.map(([value,name])=>new Option(name,value)));}
  private incident(){return this.engine.getState().openIncidents.find(i=>i.id===this.selected&&(i.status==='open'||i.status==='advantage'));}
  private say(r:{ok:boolean;reason?:string}){this.result.textContent=r.ok?'Perintah diterima':r.reason??'Perintah ditolak';}
  private syncSelection(){const i=this.incident();this.fill(this.call,i?availableCalls(i).map(c=>[c,labels[c]] as const):[]);this.restart.value='freeKick';this.team.value='0';this.card.value='';this.player.value='';this.syncFields();}
  private syncFields(){const c=this.call.value;const useRestart=['penalise','noGoal','restart'].includes(c);this.restart.disabled=!useRestart;this.team.disabled=!useRestart;this.card.disabled=c!=='penalise';this.player.disabled=c!=='penalise';if(c!=='penalise'){this.card.value='';this.player.value='';}}
  private commit(){const i=this.incident();if(!i||this.review)return;const card=(this.card.value||null) as CardColor|null;const s:Selection={call:this.call.value as Call,restart:{kind:(this.restart.value==='indirect'?'freeKick':this.restart.value) as RestartKind,team:Number(this.team.value) as TeamSide,indirect:this.restart.value==='indirect'},card,playerId:this.player.value===''?null:Number(this.player.value)};
    const a=applySelection(this.engine.commands,i,s,this.engine.getState().players);this.say(a.result);if(a.result.ok){const entry=this.entries.get(i.id);if(entry)entry.correct=expected(i,s)&&!a.cardFailed;if(a.cardFailed)this.result.textContent='Restart diterapkan; kartu ditolak engine';this.selected=-1;this.refresh(1);}
  }
  private startReview(){const i=this.incident();if(!i||!allowedReview(i)||this.review)return;const range=this.engine.replay.range();const from=Math.max(i.replayWindow.from,range.from),to=Math.min(i.replayWindow.to,range.to);if(to-from<.15||!this.engine.replay.sample(from,this.frame)){this.result.textContent='Rekaman belum tersedia';return;}this.review={from,to,t:from,id:i.id};this.refresh(1);}
  get reviewing(){return this.review!==null;}
  reviewFrame(dt:number):Frame|undefined{const r=this.review;if(!r)return;const next=r.t+dt*.65;r.t=next>r.to?r.from:next;return this.engine.replay.sample(r.t,this.frame)?this.frame:undefined;}
  beforeStep(){const down=(...keys:string[])=>keys.some(k=>this.keys.has(k));const x=this.joy.x+Number(down('d','arrowright'))-Number(down('a','arrowleft'));const y=this.joy.y+Number(down('w','arrowup'))-Number(down('s','arrowdown'));const v=moveIntent(-x,y,this.yaw,this.sprint||down('shift'));this.engine.match.officials.manualVelocity=this.review||this.engine.finished?{x:0,z:0}:{x:v.x,z:v.z};}
  updateCamera(dt:number){const o=this.engine.match.officials.referee;const ball=this.view.ballPos;const dx=ball.x-o.x,dz=ball.z-o.z;if(Math.hypot(dx,dz)>.3)this.yaw=Math.atan2(dx,dz);this.pose=followCamera(this.pose,{x:o.x,y:0,z:o.z},this.yaw,dt,6,3.1);const p=this.pose;this.camera.position.set(p.position.x,p.position.y,p.position.z);this.camera.lookAt(p.target.x,p.target.y,p.target.z);this.camera.fov=62;this.camera.updateProjectionMatrix();}
  refresh(dt:number){this.accum+=dt;if(this.accum<.12)return;this.accum=0;const s=this.engine.getState();const c=s.clock;this.score.textContent=s.teams[0].name+' '+s.teams[0].score+' – '+s.teams[1].score+' '+s.teams[1].name+' · '+c.minute+':'+String(c.second).padStart(2,'0')+(c.regulationOver?' +'+Math.floor(c.addedElapsed):'');
    const open=s.openIncidents.filter(i=>i.type!=='collision'&&(i.status==='open'||i.status==='advantage'));const old=this.selected;
    if(!open.some(i=>i.id===old))this.selected=(open.find(i=>i.type==='goal'||i.type==='ballOut')??open[0])?.id??-1;
    const ids=open.map(i=>String(i.id)).join(',');if(this.pick.dataset.ids!==ids){this.fill(this.pick,open.length?open.map(i=>[String(i.id),'#'+i.id+' '+descriptions[i.type]] as const):[['-1','Tidak ada insiden']]);this.pick.dataset.ids=ids;}
    this.pick.value=String(this.selected);if(old!==this.selected)this.syncSelection();const i=open.find(i=>i.id===this.selected);
    this.note.textContent=this.review?'Tayangan ulang · simulasi dijeda':i?descriptions[i.type]+' · pilih keputusan':s.phase==='kickoff'||s.phase==='halfTime'?'Tiup peluit untuk memulai':s.phase==='fullTime'?'Pertandingan berakhir':'Ikuti permainan. WASD / joystick.';
    this.choices.hidden=!i;this.pick.disabled=!i||!!this.review;this.submit.disabled=!i||!!this.review;this.varBtn.disabled=!i||!!this.review||!allowedReview(i);this.close.hidden=!this.review;this.kickoff.disabled=!!this.review||!['kickoff','halfTime'].includes(s.phase);this.end.disabled=!!this.review||!c.periodDue||s.phase==='awaitingDecision'||s.phase==='fullTime'||s.phase==='halfTime';
    if(this.engine.finished&&!this.finished){this.finished=true;this.finalReport();}
  }
  private finalReport(){const records=[...this.entries.values()];const total=records.length;const correct=records.filter(r=>r.correct===true).length;const criticalErrors=records.filter(r=>r.critical&&r.correct!==true).length;const rating=total?Math.max(0,Math.round((10*correct/total-.4*criticalErrors)*10)/10):null;let career=newCareer();try{const raw=localStorage.getItem('referee-career-v1');if(raw)career=loadCareer(raw);}catch{ /* invalid save ignored */ }
    career=applyReport(career,{matchId:this.matchId,rating,total,criticalErrors});let saved=true;try{localStorage.setItem('referee-career-v1',JSON.stringify(career));}catch{saved=false;}
    this.result.textContent='Evaluasi prototipe: '+correct+'/'+total+' · rating '+(rating??'—')+' · '+ranks[career.rank]+' · XP '+career.xp+(saved?'':' · progres tidak tersimpan');const again=document.createElement('button');again.textContent='Pertandingan baru';again.onclick=()=>location.reload();this.result.after(again);}
}
