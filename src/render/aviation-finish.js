// Surface work is clipped to geometry and baked by the existing directional cache.
// No frame-dependent noise, downloads or simulation mutations.
import {poly} from './paint.js';
import {fuelRefueling} from '../core/systems.js';
export function paintedPlate(ctx,points,kind='steel'){
 if(points.length<3)return;const xs=points.map(p=>p.x),ys=points.map(p=>p.y),l=Math.min(...xs),t=Math.min(...ys),w=Math.max(...xs)-l,h=Math.max(...ys)-t;
 if(w*h<3)return;ctx.save();poly(ctx,points);ctx.clip();
 const g=ctx.createLinearGradient(l,t,l+w,t+h);g.addColorStop(0,'rgba(239,222,174,.26)');g.addColorStop(.35,'rgba(179,171,133,.06)');g.addColorStop(1,'rgba(25,31,28,.30)');ctx.fillStyle=g;ctx.fillRect(l,t,w,h);
 const n=Math.min(90,Math.ceil(w*h*.6));
 for(let i=0;i<n;i++){
  const u=((i*47+19)%101)/101,v=((i*71+23)%103)/103;
  ctx.fillStyle=i%3?'rgba(35,32,23,.11)':'rgba(240,222,175,.19)';
  ctx.fillRect(l+u*w,t+v*h,kind==='cloth'?.5:.3+(i%4)*.22,.17+(i%3)*.12);
 }
 if(kind==='steel'&&w>4&&h>2){ctx.lineWidth=.16;for(const [a,b]of points.map((p,i)=>[p,points[(i+1)%points.length]])){ctx.strokeStyle='rgba(231,217,174,.35)';ctx.beginPath();ctx.moveTo(a.x,a.y-.12);ctx.lineTo(b.x,b.y-.12);ctx.stroke();}}
 ctx.restore();poly(ctx,points);
}
export function aircraftShadow(ctx,p,kind,dir,z){
 const span=kind==='heavyBomber'?38:kind==='transportPlane'?29:15,body=span*.8,th=dir*Math.PI/4;
 const P=(f,r)=>({x:p.x+(f*Math.cos(th)-r*Math.sin(th))*z,y:p.y+(f*Math.sin(th)+r*Math.cos(th))*.5*z});
 ctx.save();ctx.fillStyle='rgba(28,26,20,.14)';
 poly(ctx,[[body,0],[body*.65,2],[2,3],[-2,span],[-6,span],[-body*.5,3],[-body,span*.28],[-body-2,span*.28],[-body,0],[-body-2,-span*.28],[-body,-span*.28],[-body*.5,-3],[-6,-span],[-2,-span],[2,-3],[body*.65,-2]].map(([f,r])=>P(f,r)));ctx.fill();ctx.restore();
}
export function fuelIndicator(e,def,g=null){
 const fraction=Math.max(0,Math.min(1,(e.fuel??def.fuel*10)/(def.fuel*10)));
 return {fraction,low:fraction<.2,returning:!!e.order?.refuel,aboard:!!e.aboard,refueling:!!g&&fuelRefueling(g,e)};
}
