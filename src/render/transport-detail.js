import {TERRAIN} from '../core/constants.js';
import {paintRegionalPose} from './regional-units.js';

export function towLand(m,x,y){
 const xx=Math.floor(x),yy=Math.floor(y);if(xx<0||yy<0||xx>=m.w||yy>=m.h)return false;
 const i=yy*m.w+xx,t=m.terrain[i];
 return ![TERRAIN.WATER,TERRAIN.FORD,TERRAIN.ROCK,TERRAIN.MARSH].includes(t)&&!m.occ?.[i];
}
function landSegment(m,a,b){const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/.12);for(let i=0;i<=n;i++)if(!towLand(m,a.x+(b.x-a.x)*i/Math.max(1,n),a.y+(b.y-a.y)*i/Math.max(1,n)))return false;return true;}
// Presentation state only. The candidate stays on connected dry land; never interpolate across water.
export function towPose(m,c,dir,previous,dt=.016){
 const a=dir*Math.PI/4,dx=(Math.cos(a)+Math.sin(a))/Math.SQRT2,dy=(Math.sin(a)-Math.cos(a))/Math.SQRT2;
 const candidates=[];
 for(const side of [1,-1])for(const ahead of [.7,1.1,.25,0])for(const reach of [.65,.9,1.2,1.6,2,2.4]){
  const p={x:c.x+dx*ahead-dy*side*reach,y:c.y+dy*ahead+dx*side*reach,side,dir};
  if(![[0,0],[.16,0],[-.16,0],[0,.16],[0,-.16]].every(([x,y])=>towLand(m,p.x+x,p.y+y)))continue;
  if(previous&&!landSegment(m,previous,p))continue;
  const continuity=previous?Math.hypot(p.x-previous.x,p.y-previous.y)*1.7+(side!==previous.side?2:0):0;
  candidates.push({...p,score:reach+Math.abs(ahead-.7)*.5+continuity});
 }
 candidates.sort((a,b)=>a.score-b.score);const target=candidates[0];
 if(!target)return previous&&towLand(m,previous.x,previous.y)&&Math.hypot(previous.x-c.x,previous.y-c.y)<3?{...previous,moving:false}:null;
 if(!previous)return {...target,dist:0,moving:false};
 const distance=Math.hypot(target.x-previous.x,target.y-previous.y),step=Math.min(distance,Math.max(0,Math.min(.1,dt))*2.4),k=distance?step/distance:0;
 const p={...target,x:previous.x+(target.x-previous.x)*k,y:previous.y+(target.y-previous.y)*k,dist:(previous.dist||0)+step,moving:step>.0001};
 if(step>.001){const sx=(p.x-previous.x)-(p.y-previous.y),sy=(p.x-previous.x)+(p.y-previous.y);p.dir=(Math.round(Math.atan2(sy,sx)/(Math.PI/4))+8)%8;}else p.dir=previous.dir;
 return p;
}
export function paintTowHorse(ctx,dir,frame){paintRegionalPose(ctx,'industrial-horse',{dir,column:frame&3},27,36,0);}
export const cargoColumn=cargo=>cargo==='wood'?1:cargo==='copper'?2:cargo==='coal'?3:0;
// Clip the freight to its hold and repaint the actual foreground rim from the vehicle atlas.
export function paintHoldCargo(ctx,{dir,cargo,x,y,width=10,height=6},repaint){
 if(!cargo)return;
 ctx.save();ctx.beginPath();ctx.rect(x-width*.6,y-height-2,width*1.2,height+3);ctx.clip();
 ctx.translate(x,y);paintRegionalPose(ctx,'trade-cargo',{dir,column:cargoColumn(cargo)},height,width,0);ctx.restore();
 if(repaint){ctx.save();ctx.beginPath();ctx.rect(x-width*.65,y-.6,width*1.3,3);ctx.clip();repaint();ctx.restore();}
}
export function paintWaterContact(ctx,{dir=0,moving=false,phase=0,zoom=1,rowing=false,length=31}){
 const a=dir*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a)*.5,px=-Math.sin(a),py=Math.cos(a)*.5;
 const p=(f,r)=>({x:dx*f+px*r,y:dy*f+py*r+2});
 ctx.save();ctx.lineCap='round';ctx.lineWidth=.65;
 // A low-contrast contact line ties the waterline to the hull, including at rest.
 ctx.strokeStyle='rgba(32,70,66,.25)';ctx.beginPath();
 for(const side of [-1,1]){const a=p(-length*.7,side*4),b=p(0,side*7),c=p(length*.75,side*3);ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(b.x,b.y,c.x,c.y);}ctx.stroke();
 if(moving){
  ctx.strokeStyle='rgba(211,233,219,.34)';
  for(const side of [-1,1]){const a=p(-length*.8,side*5),b=p(-length-7,side*9);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
  if(rowing&&zoom>=.8){const t=((phase%4)+4)%4/4;
   for(const side of [-1,1]){const q=p(-6,side*12);ctx.strokeStyle=`rgba(229,242,222,${.42*(1-t)})`;ctx.beginPath();ctx.ellipse(q.x,q.y,2+t*6,1+t*2,0,0,Math.PI*2);ctx.stroke();}
  }
 }
 ctx.restore();
}
