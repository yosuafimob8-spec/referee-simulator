import {describe,it,expect} from 'vitest';
import {FootballEngine} from '../src/football/engine';
import {observationLabel} from '../src/referee/observation';
describe('natural incidents with human/manual rules',()=>{
 it('observation labels report events without prescribing restart or sanction',()=>{expect(observationLabel('offside')).toBe('Dugaan offside');expect(observationLabel('handball')).toBe('Kontak bola dan lengan');expect(observationLabel('whistle')).toBeNull();expect(observationLabel('collision')).toBeNull();});
 it('live unmodified manual matches produce natural fouls, offside and hand contacts; only dead-ball decisions are automated by this test',()=>{
  const counts:Record<string,number>={};
  for(const seed of [573645,678374,783103,887832,992561]){
   const e=new FootballEngine({seed,refereeMode:'manual',halfLengthSeconds:300});e.on('incident',i=>{counts[i.type]=(counts[i.type]??0)+1;});
   e.commands.whistleKickoff();
   for(let k=0;k<120*1000&&!e.finished;k++){
    e.step();const a=e.match.awaiting;
    if(a?.type==='ballOut'||a?.type==='whistle')e.commands.confirmRestart(a.id);
    else if(a?.type==='goal')e.commands.awardGoal(a.id);
    else if(e.match.phase==='halfTime'||e.match.phase==='kickoff')e.commands.whistleKickoff();
    else if(e.match.phase==='playing'&&e.getClock().periodDue)e.commands.endPeriod();
   }
   expect(e.finished).toBe(true);
  }
  console.log('Natural manual incidents (5 seeds, no scripted offences): '+JSON.stringify(counts));
  expect(counts.foul??0).toBeGreaterThan(0);expect(counts.offside??0).toBeGreaterThan(0);expect(counts.handball??0).toBeGreaterThan(0);
 },600000);
});
