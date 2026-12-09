import {describe,it,expect} from 'vitest';
import {cardPose,CARD_DURATION} from '../src/referee/cardView';
import {correctlyIgnored} from '../src/referee/liveDecisions';
import type {IncidentEvent} from '../src/shared/footballApi';
describe('V0.3.2 presentation and decision scoring',()=>{
 it('card animation raises, holds, then lowers with finite bounds',()=>{expect(cardPose(0)).toBe(0);expect(cardPose(.2)).toBeGreaterThan(0);expect(cardPose(.6)).toBe(1);expect(cardPose(2.3)).toBeLessThan(1);expect(cardPose(CARD_DURATION)).toBeCloseTo(0);});
 it('does not penalise the referee for ignoring legal handball or a minor knock',()=>{expect(correctlyIgnored({type:'handball',likelyOffence:false} as IncidentEvent)).toBe(true);expect(correctlyIgnored({type:'handball',likelyOffence:true} as IncidentEvent)).toBe(false);expect(correctlyIgnored({type:'injury',suggestion:{stopPlay:false}} as IncidentEvent)).toBe(true);expect(correctlyIgnored({type:'injury',suggestion:{stopPlay:true}} as IncidentEvent)).toBe(false);});
});
