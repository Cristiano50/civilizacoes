// Acabamento determinístico compartilhado. Texturas pequenas, reutilizadas no cache de sprites.
import {poly,line} from './paint.js';
const textures=new Map();
function texture(kind){
 if(textures.has(kind))return textures.get(kind);
 const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
 for(let i=0;i<850;i++){
  const px=(i*47+i*i*3)%128,py=(i*73+i*i*7)%128;
  x.fillStyle=i%3?'rgba(28,25,19,.07)':'rgba(255,246,218,.12)';
  x.fillRect(px,py,kind==='wood'?5:kind==='roof'?2:1,kind==='wood'?.45:.65);
 }
 textures.set(kind,c);return c;
}
export function finishFace(ctx,points,kind='plaster',lit=true){
 if(points.length<3)return;
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y),l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
 if(r-l<1||b-t<1)return;
 ctx.save();poly(ctx,points);ctx.clip();
 ctx.fillStyle=ctx.createPattern(texture(kind),'repeat');ctx.fillRect(l,t,r-l,b-t);
 const g=ctx.createLinearGradient(l,t,r,b);g.addColorStop(0,lit?'rgba(255,241,209,.14)':'rgba(20,26,29,.04)');g.addColorStop(.45,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(26,23,18,.2)');
 ctx.fillStyle=g;ctx.fillRect(l,t,r-l,b-t);
 if(kind==='roof'){
  const [a,e,c,d=c]=points,at=(u,v)=>({x:(a.x*(1-u)+e.x*u)*(1-v)+(d.x*(1-u)+c.x*u)*v,y:(a.y*(1-u)+e.y*u)*(1-v)+(d.y*(1-u)+c.y*u)*v});
  const rows=Math.max(2,Math.ceil(Math.hypot(d.x-a.x,d.y-a.y)/4)),cols=Math.max(2,Math.ceil(Math.hypot(e.x-a.x,e.y-a.y)/6));
  ctx.lineWidth=.45;
  for(let j=1;j<rows;j++){
   const p=at(0,j/rows),q=at(1,j/rows);ctx.strokeStyle='rgba(15,20,24,.28)';line(ctx,p.x,p.y,q.x,q.y);
   ctx.strokeStyle='rgba(234,235,226,.2)';line(ctx,p.x,p.y-.6,q.x,q.y-.6);
   for(let i=0;i<cols;i++){const u=(i+(j%2)*.5)/cols,p=at(u,j/rows),q=at(u,(j+1)/rows);ctx.strokeStyle='rgba(20,23,25,.22)';line(ctx,p.x,p.y,q.x,q.y);}
  }
 }
 ctx.restore();
}
export function groundFringe(ctx,points){
 ctx.save();ctx.lineWidth=.65;
 for(let n=0;n<points.length;n++){const a=points[n],b=points[(n+1)%points.length];
  for(let i=0;i<22;i++){const t=(i+.3)/22,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
   ctx.fillStyle=i%3?'rgba(102,91,65,.22)':'rgba(195,176,132,.34)';ctx.beginPath();ctx.ellipse(x+Math.sin(i*9)*1.7,y+Math.cos(i*7)*1.1,1.4+(i%3)*.45,.6,0,0,Math.PI*2);ctx.fill();}
 }ctx.restore();
}
