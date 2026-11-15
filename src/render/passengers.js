import {drawVillager,drawSpearman,drawArcher,drawSlinger} from './villager.js';
const painters={worker:drawVillager,spearman:drawSpearman,archer:drawArcher,slinger:drawSlinger};
export function paintPassenger(ctx,type,o){return (painters[type]||drawSpearman)(ctx,{...o,anim:o.anim||'idle',frame:o.frame||0,dir:o.dir??2});}
// Somente o bordo voltado à câmera: evita pintar gente por cima das velas.
export function passengerSlots(kind,dir,count){
 const length={prau:17,dhow:21,nau:29,junk:30}[kind]||21,width={prau:6,dhow:8,nau:12,junk:12}[kind]||8,angle=dir*Math.PI/4;
 const n=Math.min(4,count),side=Math.cos(angle)>=0?1:-1;
 return Array.from({length:n},(_,i)=>{const a=(i-(n-1)/2)*length*.45,b=side*width;return {x:a*Math.cos(angle)-b*Math.sin(angle),y:(a*Math.sin(angle)+b*Math.cos(angle))*.55-1};}).sort((a,b)=>a.y-b.y);
}
export function paintPassengers(ctx,o){
 const types=o.passengers||Array(o.troops||0).fill('spearman');
 const slots=passengerSlots(o.kind,o.dir||0,types.length);
 slots.forEach((p,i)=>{ctx.save();ctx.translate(p.x,p.y);ctx.beginPath();ctx.rect(-8,-17,16,16);ctx.clip();ctx.scale(.38,.38);paintPassenger(ctx,types[i],o);ctx.restore();});
}
