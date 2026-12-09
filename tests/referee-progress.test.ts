import {describe,it,expect} from 'vitest';
import {referenceLine,clampReplay,initialComposure,reactPressure,respondPressure,examScore} from '../src/referee/refereeProgress';
import {newCareer,qualify,applyReport} from '../packages/referee-engine/src/career/progression';
describe('referee replay, pressure and career',()=>{
it('reference line uses second last active defender, ball and half in both directions',()=>{const p=[{id:0,team:1 as const,x:40,active:true},{id:1,team:1 as const,x:32,active:true},{id:2,team:1 as const,x:22,active:true},{id:3,team:1 as const,x:49,active:false}];expect(referenceLine(p,0,1,20)).toBe(32);expect(referenceLine(p,0,1,36)).toBe(36);expect(referenceLine(p.map(x=>({...x,x:-x.x})),0,-1,-20)).toBe(-32);expect(clampReplay(20,2,4)).toBe(4);});
it('pressure stays bounded and response reduces own pressure without altering game rules',()=>{let c=initialComposure();for(let i=0;i<20;i++)c=reactPressure(c,1);expect(c.pressure).toBe(100);expect(respondPressure(c,true)).toEqual({pressure:90,peak:100,responses:1});});
it('actual qualification and performance advance rank, invalid exam does not',()=>{expect(examScore([1,0,2,0,1])).toBe(100);expect(examScore([0,1,0,1,0])).toBe(0);let c=qualify(newCareer(),100);for(let i=0;i<5;i++)c=applyReport(c,{matchId:String(i),rating:9,total:10,criticalErrors:0});expect(c.rank).toBe(1);});
});
