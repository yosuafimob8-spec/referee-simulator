import type {RefereeEngine} from '../referee/engine.js';
import type {Decision,Card,Restart,Team,ReviewCategory,Player} from '../shared/referee-contract.js';
// Mount once per match. Call refresh after receiving an event or changing the clock.
export function mountHUD(root:HTMLElement,engine:RefereeEngine,players:readonly Player[]){
  root.replaceChildren(); const el=<K extends keyof HTMLElementTagNameMap>(tag:K,label?:string)=>{const n=document.createElement(tag);if(label)n.textContent=label;return n;};
  const score=el('h2'),note=el('p'),status=el('p'),form=el('div'),message=el('p');root.append(score,note,status,form,message);
  const select=(label:string,items:readonly (readonly [string,string])[])=>{const l=el('label',label+' '),s=el('select');for(const [v,t] of items){const o=el('option',t);o.value=v;s.append(o);}l.append(s);form.append(l);return s;};
  const restart=select('Keputusan',[['play_on','Lanjut'],['direct_free_kick','Tendangan bebas langsung'],['indirect_free_kick','Tendangan bebas tidak langsung'],['penalty','Penalti'],['throw_in','Lemparan ke dalam'],['corner','Sepak pojok'],['goal_kick','Tendangan gawang'],['kickoff','Kickoff'],['dropped_ball','Dropped ball']]);
  const team=select('Tim penerima',[['','—'],['home','Tuan rumah'],['away','Tamu']]);
  const offender=select('Pemain',[['','—'],...players.map(p=>[p.id,`${p.team} · ${p.name}`] as const)]);
  const card=select('Kartu',[['none','Tidak ada'],['yellow','Kuning'],['red','Merah']]);
  const goal=select('Gol untuk',[['','Tidak ada'],['home','Tuan rumah'],['away','Tamu']]);
  const category=select('VAR',[['goal','Gol'],['penalty','Penalti'],['direct_red','Merah langsung'],['second_yellow','Kuning kedua'],['identity','Salah identitas'],['corner','Sepak pojok']]);
  const decision=():Decision=>({restart:restart.value as Restart,team:(team.value||undefined) as Team|undefined,card:card.value as Card,offenderId:offender.value||undefined,goal:(goal.value||undefined) as Team|undefined});
  let clock=0,scores={home:0,away:0};
  const button=(label:string,action:()=>boolean)=>{const b=el('button',label);b.type='button';b.onclick=()=>{message.textContent=action()?'Perintah diterima':'Perintah tidak tersedia atau ditolak';refresh(clock,scores);};form.append(b);return b;};
  const decide=button('Putuskan',()=>engine.decide(decision()));const advantage=button('Advantage',()=>engine.advantage(clock));const varBtn=button('Komunikasi VAR',()=>engine.review(category.value as ReviewCategory));const conclude=button('Keputusan VAR',()=>engine.concludeReview(decision()));const commit=button('Terapkan keputusan',()=>engine.commit());
  function refresh(c:number,s:{home:number;away:number}){clock=c;scores=s;const st=engine.getState();score.textContent=`${Math.floor(c/60)}:${String(Math.floor(c%60)).padStart(2,'0')} · ${s.home} – ${s.away}`;note.textContent=st.incident?.description??'Ikuti pertandingan';status.textContent=st.phase;decide.disabled=st.phase!=='pending';advantage.disabled=st.phase!=='pending'||!st.incident?.advantagePossible;varBtn.disabled=st.phase!=='stopped'||!engine.rules.varEnabled;conclude.disabled=st.phase!=='review';commit.disabled=st.phase!=='stopped';}
  refresh(0,scores);return {refresh,destroy:()=>root.replaceChildren()};
}
