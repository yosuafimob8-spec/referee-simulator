// SPDX-License-Identifier: EPL-2.0
import type { IncidentEvent, RestartDecision, RefereeCommands, CommandResult, CardColor, TeamSide, PlayerState } from '../shared/footballApi';
export type Call = 'dismiss'|'penalise'|'advantage'|'goal'|'noGoal'|'restart';
export type Selection = {call:Call;restart:RestartDecision;card:CardColor|null;playerId:number|null};
export function availableCalls(i:IncidentEvent):Call[]{
  if(i.type==='goal')return ['goal','noGoal'];
  if(i.type==='ballOut'||i.type==='whistle')return ['restart'];
  if(i.type==='collision')return ['dismiss'];
  if(i.status==='advantage')return ['penalise','dismiss'];
  return i.type==='foul'||i.type==='handball'?['dismiss','penalise','advantage']:['dismiss','penalise'];
}
export function allowedReview(i:IncidentEvent):boolean{
  if(i.type==='goal')return true;
  if(i.type==='foul')return i.facts.insidePenaltyArea||i.suggestion.card==='red';
  if(i.type==='handball')return i.facts.insidePenaltyArea||i.suggestion.card==='red';
  return false;
}
/** A legal hand contact or minor injury is not a missed foul when play continues. */
export function correctlyIgnored(i:IncidentEvent):boolean{
 return i.type==='collision'||(i.type==='handball'&&!i.likelyOffence)||(i.type==='injury'&&!i.suggestion.stopPlay)||(i.type==='confrontation'&&i.suggestion.cards.length===0);
}
export function expected(i:IncidentEvent,s:Selection):boolean{
  const restart=(d:RestartDecision|null)=>!!d&&d.kind===s.restart.kind&&d.team===s.restart.team&&(d.kind!=='freeKick'||!!d.indirect===!!s.restart.indirect);
  if(i.type==='goal')return i.suggestion.valid?s.call==='goal':s.call==='noGoal'&&restart(i.suggestion.restartIfDisallowed);
  if(i.type==='ballOut')return s.call==='restart'&&restart(i.suggestion.restart);
  if(i.type==='collision')return s.call==='dismiss';
  if(i.type==='offside')return s.call==='penalise'&&restart(i.suggestion.restart)&&s.card===null;
  if(i.type==='handball'&&!i.likelyOffence)return s.call==='dismiss'&&s.card===null;
  if(i.type==='whistle')return s.call==='restart';
  if(i.type==='injury')return i.suggestion.stopPlay?s.call==='penalise'&&s.restart.kind==='dropBall'&&s.card===null:s.call==='dismiss';
  if(i.type==='dive')return s.call==='penalise'&&restart(i.suggestion.restart)&&s.card===i.suggestion.card&&s.playerId===i.playerId;
  if(i.type==='confrontation'){const want=i.suggestion.cards;return s.call==='penalise'&&(want.length===0?s.card===null:want.some(c=>c.playerId===s.playerId&&c.card===s.card));}
  const offender=i.type==='foul'?i.offenderId:i.playerId;
  if(s.call==='advantage')return i.type==='foul'&&i.context.advantagePossible&&s.card===null;
  return s.call==='penalise'&&restart(i.suggestion.restart)&&s.card===i.suggestion.card&&(s.playerId===null?s.card===null:s.playerId===offender);
}
export function applySelection(commands:RefereeCommands,i:IncidentEvent,s:Selection,players:readonly PlayerState[]):{result:CommandResult;cardFailed?:boolean}{
  const fail=(reason:string)=>({result:{ok:false,reason}});
  if(!availableCalls(i).includes(s.call))return fail('Keputusan tidak tersedia');
  if(i.status!=='open'&&i.status!=='advantage')return fail('Insiden sudah ditutup');
  if(s.card!==null&&(s.call!=='penalise'||s.playerId===null||!players.some(p=>p.id===s.playerId&&!p.sentOff)))return fail('Pilih pemain aktif; kartu hanya bersama pelanggaran');
  if(s.restart.team!==0&&s.restart.team!==1)return fail('Pilih tim');
  const d={...s.restart,at:i.at};
  let result:CommandResult;
  switch(s.call){
    case 'dismiss':result=commands.dismiss(i.id);break;
    case 'advantage':result=commands.playAdvantage(i.id);break;
    case 'penalise':result=commands.penalise(i.id,d);break;
    case 'goal':result=commands.awardGoal(i.id);break;
    case 'noGoal':result=commands.disallowGoal(i.id,d);break;
    case 'restart':result=commands.confirmRestart(i.id,d);break;
  }
  if(result.ok&&s.card&&s.playerId!==null){
    const c=commands.showCard(s.playerId,s.card,'Keputusan wasit');
    if(!c.ok)return {result,cardFailed:true};
  }
  return {result};
}
export const other=(team:TeamSide):TeamSide=>team===0?1:0;
