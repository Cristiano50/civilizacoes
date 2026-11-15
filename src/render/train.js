import {railCurve,TRAIN_SCALE} from './rail-geometry.js';
const UNIT=32*Math.SQRT2;
export const TRAIN_CENTERS=[0,20.8,36.8,55.4].map(n=>n*TRAIN_SCALE);
export const TRAIN_HALF=[13.2,6.2,8.2,7.7].map(n=>n*TRAIN_SCALE);
const routes=new WeakMap();
function route(path){
 if(routes.has(path))return routes.get(path);
 const raw=[0],pts=[];let length=0;
 for(let i=1;i<path.length;i++)raw.push(raw[i-1]+Math.hypot(path[i].x-path[i-1].x,path[i].y-path[i-1].y));
 const add=(p,r)=>{const prev=pts.at(-1);if(prev)length+=Math.hypot(p[0]-prev.x,p[1]-prev.y);pts.push({x:p[0],y:p[1],d:length,raw:r});};
 add([path[0].x,path[0].y],0);
 for(let i=1;i<path.length-1;i++){
  const p=path[i-1],c=path[i],q=path[i+1],a=[(p.x+c.x)/2,(p.y+c.y)/2],b=[(q.x+c.x)/2,(q.y+c.y)/2];
  const lo=(raw[i-1]+raw[i])/2,hi=(raw[i]+raw[i+1])/2;
  railCurve(a,[c.x,c.y],b).forEach((v,j)=>add(v,lo+(hi-lo)*j/24));
 }
 add([path.at(-1).x,path.at(-1).y],raw.at(-1));
 const value={pts,raw};routes.set(path,value);return value;
}
function sample(pts,d){
 let lo=0,hi=pts.length-1;
 while(lo+1<hi){const m=(lo+hi)>>1;if(pts[m].d<d)lo=m;else hi=m;}
 const a=pts[lo],b=pts[hi],L=b.d-a.d,t=L?(d-a.d)/L:0;
 return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
}
export function trainPoses(position,trade={},fallbackDir=1){
 const path=trade.path||[];let pts,at=0;
 if(path.length>1){
  const r=route(path);pts=r.pts;let best=Infinity,raw=0,idx=Number.isFinite(trade.idx)?trade.idx:1;
  for(let i=Math.max(1,idx-2);i<=Math.min(path.length-1,idx+1);i++){
   const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y,L=dx*dx+dy*dy;
   if(!L)continue;const t=Math.max(0,Math.min(1,((position.x-a.x)*dx+(position.y-a.y)*dy)/L));
   const dist=Math.hypot(position.x-a.x-t*dx,position.y-a.y-t*dy);
   if(dist<best){best=dist;raw=r.raw[i-1]+Math.sqrt(L)*t;}
  }
  if(best<1){let lo=0,hi=pts.length-1;while(lo+1<hi){const m=(lo+hi)>>1;if(pts[m].raw<raw)lo=m;else hi=m;}const a=pts[lo],b=pts[hi];at=a.d+(b.d-a.d)*(raw-a.raw)/(b.raw-a.raw||1);}
  else pts=null;
 }
 if(!pts){const t=fallbackDir*Math.PI/4,dx=(Math.cos(t)+Math.sin(t))/Math.SQRT2,dy=(Math.sin(t)-Math.cos(t))/Math.SQRT2;pts=[{...position,d:0},{x:position.x+dx,y:position.y+dy,d:1}];}
 return TRAIN_CENTERS.map((distance,part)=>{
  const d=at-distance/UNIT,p=sample(pts,d),a=sample(pts,d+5/UNIT),b=sample(pts,d-5/UNIT);
  const angle=Math.atan2(a.x-b.x+a.y-b.y,a.x-b.x-a.y+b.y)*4/Math.PI;
  return {...p,part,dir:((Math.round(angle*8)/8)%8+8)%8};
 });
}
export function trainSocket(p,front=true){const t=p.dir*Math.PI/4,d=(front?1:-1)*TRAIN_HALF[p.part]/UNIT;return {x:p.x+(Math.cos(t)+Math.sin(t))/Math.SQRT2*d,y:p.y+(Math.sin(t)-Math.cos(t))/Math.SQRT2*d};}

