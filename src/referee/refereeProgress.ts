// SPDX-License-Identifier: EPL-2.0
import type {TeamSide} from '../shared/footballApi';
export type LinePlayer={id:number;team:TeamSide;x:number;active:boolean};
export function referenceLine(players:readonly LinePlayer[],team:TeamSide,dir:1|-1,ballX:number):number|null{
 const defenders=players.filter(p=>p.team!==team&&p.active).map(p=>p.x*dir).sort((a,b)=>b-a);
 if(defenders.length<2)return null;
 return Math.max(0,defenders[1],ballX*dir)*dir;
}
export const clampReplay=(time:number,from:number,to:number)=>Math.min(to,Math.max(from,time));
export type Composure={pressure:number;peak:number;responses:number};
export const initialComposure=():Composure=>({pressure:0,peak:0,responses:0});
export function reactPressure(c:Composure,intensity:number):Composure{
 const pressure=Math.min(100,c.pressure+Math.max(0,Math.min(1,intensity))*18);
 return {...c,pressure,peak:Math.max(c.peak,pressure)};
}
export function respondPressure(c:Composure,calm:boolean):Composure{
 const pressure=Math.max(0,c.pressure-(calm?10:6));
 return {...c,pressure,responses:c.responses+1};
}
export function recoverPressure(c:Composure,dt:number):Composure{return {...c,pressure:Math.max(0,c.pressure-Math.max(0,dt)*1.5)};}
export const questions=[
 {q:'Bola keluar melewati garis samping. Restart?',choices:['Tendangan sudut','Lemparan ke dalam','Dropped ball'],answer:1},
 {q:'Pemain berada di posisi offside, tetapi tidak ikut terlibat. Keputusan?',choices:['Biarkan permainan','Tendangan bebas','Kartu kuning'],answer:0},
 {q:'Pemain melakukan simulasi untuk menipu wasit. Sanksi disiplin?',choices:['Tidak ada','Merah langsung','Kartu kuning'],answer:2},
 {q:'Pelanggaran yang dihukum tendangan bebas langsung oleh bek di kotak penalti sendiri saat bola hidup?',choices:['Penalti','Tendangan sudut','Dropped ball'],answer:0},
 {q:'Pemain melakukan kekerasan serius terhadap lawan ketika bola mati. Sanksi?',choices:['Teguran saja','Kartu merah','Kartu kuning saja'],answer:1}
] as const;
export const examScore=(answers:readonly number[])=>questions.reduce((n,q,i)=>n+(answers[i]===q.answer?1:0),0)*20;
