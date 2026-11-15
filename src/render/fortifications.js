import {TW,TH} from './iso.js';
import {hasExpansion,drawExpansionAligned} from './expansion-art.js';

// Bits: +X, +Y, -X, -Y. As quatro curvas são diferentes; não se espelha a iluminação.
export const WALL_DIRS=[[1,0],[0,1],[-1,0],[0,-1]];
export function connectionMask(g,e,visible=()=>true,planned=[]){
 let mask=0;const m=g.s.map;
 WALL_DIRS.forEach(([dx,dy],i)=>{
  const x=e.x+dx,y=e.y+dy;if(x<0||y<0||x>=m.w||y>=m.h)return;
  const n=g.s.entities.get(m.occ[y*m.w+x]);
  if(planned.some(p=>p.ok!==false&&p.x===x&&p.y===y)||n&&!n.dead&&n.owner===e.owner&&['wall','gate'].includes(n.type)&&visible(n))mask|=1<<i;
 });return mask;
}
export function gateAxis(mask){
 const x=Number(!!(mask&1))+Number(!!(mask&4)),y=Number(!!(mask&2))+Number(!!(mask&8));
 return y>x?1:0;
}
export function fortificationState(o){return o.ruin||o.razed?3:!o.complete?1:o.dmg?2:0;}
export function drawFortification(ctx,type,o){
 if(!hasExpansion('wall')||!hasExpansion('corner-tower')||!hasExpansion('gate-directions'))return false;
 const state=fortificationState(o),mask=o.wallMask??(o.wallVariant===1?5:10);
 if(type==='gate'){
  const axis=gateAxis(mask);
  drawExpansionAligned(ctx,'gate-directions',state*2+axis,axis,TW*.80,TH+25,TH*.29);
  return true;
 }
 const straight=(axis)=>drawExpansionAligned(ctx,'wall',state*4+axis,axis,TW*.69,TH+12,TH*.28);
 if(mask===5||mask===10){straight(mask===5?1:0);return true;}
 // Cada braço cobre só a metade correspondente. A torre fecha a junção central.
 for(let i=0;i<4;i++)if(mask&(1<<i)){
  const right=i===0||i===3;ctx.save();ctx.beginPath();ctx.rect(right?0:-TW,-TH*3,TW,TH*5);ctx.clip();
  straight(i%2===0?1:0);ctx.restore();
 }
 drawExpansionAligned(ctx,'corner-tower',state,0,TW*.43,TH+24,TH*.20);
 return true;
}
