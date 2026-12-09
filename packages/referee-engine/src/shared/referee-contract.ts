export type Team = 'home' | 'away';
export type Vec3 = Readonly<{x:number;y:number;z:number}>;
export type Player = Readonly<{id:string;team:Team;name:string;position:Vec3}>;
export type Restart = 'play_on'|'direct_free_kick'|'indirect_free_kick'|'penalty'|'throw_in'|'corner'|'goal_kick'|'kickoff'|'dropped_ball';
export type Card = 'none'|'yellow'|'red';
export type ReviewCategory = 'goal'|'penalty'|'direct_red'|'second_yellow'|'identity'|'corner';
export type Decision = Readonly<{restart:Restart;team?:Team;offenderId?:string;card:Card;goal?:Team}>;
export type Incident = Readonly<{id:string;matchId:string;clock:number;kind:'contact'|'handball'|'offside'|'boundary'|'goal'|'misconduct'|'injury';position:Vec3;description:string;observedPlayers:readonly string[];restartAlreadyRequired?:boolean;advantagePossible?:boolean}>;
// Private evaluation data: never passed into HUD, camera, or player-visible state.
export type Assessment = Readonly<{incidentId:string;acceptable:readonly Decision[];critical:boolean;reviewCategories:readonly ReviewCategory[];clearError:boolean;advantageAcceptable?:boolean;reason:string}>;
export type MatchState = Readonly<{id:string;clock:number;phase:'first_half'|'half_time'|'second_half'|'finished'|'abandoned';ball:Vec3;players:readonly Player[];score:Readonly<Record<Team,number>>}>;
export type Command = Readonly<{id:string;matchId:string;type:'hold'|'decision'|'resume'|'advantage'|'review'|'abandon';incidentId?:string;decision?:Decision;category?:ReviewCategory;sendOff?:boolean}>;
// Adapter must apply commands atomically and deduplicate by command id. False means no mutation.
export interface FootballPort { dispatch(command:Command):boolean; snapshot():MatchState }
export type Ruleset = Readonly<{varEnabled:boolean;secondYellowReview:boolean;cornerReview:boolean;advantageSeconds:number}>;
export const defaultRules:Ruleset = Object.freeze({varEnabled:true,secondYellowReview:true,cornerReview:false,advantageSeconds:3});
