import {habitatPatch} from './terrain-habitat.js';
import {TERRAIN} from '../core/constants.js';

const dry=t=>[TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(t);
const noise=(x,y)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n);};
export function slopeEdge(map,x,y){
 if(x<1||y<1||x>=map.w-1||y>=map.h-1)return false;
 const i=y*map.w+x;
 return !!map.hill?.[i]&&dry(map.terrain[i])&&[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>!map.hill[(y+b)*map.w+x+a]&&dry(map.terrain[(y+b)*map.w+x+a]));
}
export function slopeFacing(map,x,y){
 let nx=0,ny=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
  const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=map.w||yy>=map.h)continue;
  if(!map.hill?.[yy*map.w+xx]){nx+=dx;ny+=dy;}
 }const n=Math.hypot(nx,ny)||1;return {nx:nx/n,ny:ny/n};
}
// A broad crown and gradual toe prevent the whole hill reading as a detached oval shadow.
export function hillProfile(depth,x,y){
 if(depth<=0)return 0;
 const ramp=1-Math.exp(-depth*.8),crest=.96+.075*Math.sin(x*.17+y*.09)+.055*Math.cos(y*.19-x*.07);
 return (ramp*ramp*(3-2*ramp)*1.65+.12*ramp)*crest;
}
// Continuous material covers crown, slope and foot, including corners and endings.
export function hillFinish(u,v,height,gx,gy){
 const slope=Math.min(1,Math.hypot(gx,gy)),cover=Math.min(1,height/.65);
 const brush=habitatPatch(u,v)*.7+Math.sin(u*2.6+Math.sin(v*.9))*Math.sin(v*2.3-u*.35)*.3;
 const channels=Math.pow(Math.max(0,Math.sin(u*1.8-v*1.2+Math.sin(v*.43)*2)),4)*slope;
 const dry=Math.min(1,Math.max(0,(height-.35)*.55)+channels*.55);
 return {r:121+dry*61+brush*6,g:132+dry*13+brush*5,b:77+dry*13+brush*3,a:cover*(.25+channels*.22)};
}

// Decorative shoreline waves never alter water, navigation or resource positions.
// Long curved crests are sparse, and only appear in broad water away from fords.
const shoreCache=new WeakMap();
export function shoreWaveSites(map){
 const old=shoreCache.get(map);if(old?.version===(map.version||0))return old.sites;
 const sites=[],{w,h,terrain}=map;
 for(let y=3;y<h-3;y++)for(let x=3;x<w-3;x++){
  const i=y*w+x;if(terrain[i]!==TERRAIN.WATER||noise(x,y)>.18)continue;
  let water=0,nx=0,ny=0,ford=false,land=0;
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
   const j=(y+dy)*w+x+dx,t=terrain[j];if(t===TERRAIN.FORD||map.rail?.[j])ford=true;
   if(t===TERRAIN.WATER)water++;else if(dry(t)){const d=Math.hypot(dx,dy)||1;nx+=dx/d;ny+=dy/d;if(Math.abs(dx)+Math.abs(dy)===1)land++;}
  }
  const len=Math.hypot(nx,ny);if(ford||!land||water<14||len<1)continue;
  sites.push({x:x+.5,y:y+.5,nx:nx/len,ny:ny/len,phase:noise(y+2,x+5),i});
 }
 shoreCache.set(map,{version:map.version||0,sites});return sites;
}
export function drawShoreWaves(ctx,cam,map,visible,reveal,R,time){
 if(cam.zoom<.65)return;ctx.save();ctx.lineCap='round';
 for(const s of shoreWaveSites(map)){
  if(s.x<R.x0||s.x>R.x1||s.y<R.y0||s.y>R.y1||(!reveal&&!visible[s.i]))continue;
  const phase=(time/4200+s.phase)%1,fade=Math.sin(phase*Math.PI),travel=.13+phase*.2,span=.28+fade*.18;
  const p=cam.toScreen(s.x+s.nx*(travel+.08),s.y+s.ny*(travel+.08)),q=cam.toScreen(s.x+s.nx*travel-s.ny*span,s.y+s.ny*travel+s.nx*span),r=cam.toScreen(s.x+s.nx*travel+s.ny*span,s.y+s.ny*travel-s.nx*span);
  ctx.strokeStyle=`rgba(227,238,219,${fade*.28})`;ctx.lineWidth=Math.max(.6,cam.zoom*.85);
  ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.quadraticCurveTo(p.x,p.y,r.x,r.y);ctx.stroke();
 }
 ctx.restore();
}

// Hover feedback uses the exact tactical mask, not the smoothed lighting field.
export function drawElevationCue(ctx,cam,map,visible,reveal,pointer){
 if(!pointer?.inside||!map.hill)return false;
 const p=cam.toWorld(pointer.x,pointer.y),x=Math.floor(p.x),y=Math.floor(p.y),i=y*map.w+x;
 if(x<0||y<0||x>=map.w||y>=map.h||!map.hill[i]||(!reveal&&!visible[i]))return false;
 const pts=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]].map(([a,b])=>cam.toScreen(a,b)),c=cam.toScreen(x+.5,y+.5);
 ctx.save();ctx.strokeStyle='rgba(245,220,148,.85)';ctx.fillStyle='rgba(241,218,143,.08)';ctx.lineWidth=1.2;
 ctx.beginPath();pts.forEach((q,j)=>j?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();ctx.fill();ctx.stroke();
 ctx.beginPath();ctx.moveTo(c.x-5,c.y+2);ctx.lineTo(c.x,c.y-4);ctx.lineTo(c.x+5,c.y+2);ctx.stroke();ctx.restore();return true;
}

// Catmull-Rom interpolation has continuous tangents across cell boundaries.
// Clamp overshoot to local extrema, preserving narrow channels and shallow fords.
export function sampleSmoothDepth(field,w,h,u,v){
 const x=Math.floor(u),y=Math.floor(v),fx=u-x,fy=v-y;
 const at=(a,b)=>field[Math.max(0,Math.min(h-1,b))*w+Math.max(0,Math.min(w-1,a))];
 const cubic=(a,b,c,d,t)=>b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
 // rodada 54: as quatro linhas sem lista nem espalhamento (a superfície do rio chama isto milhões de vezes), mesmas contas
 const r0=cubic(at(x-1,y-1),at(x,y-1),at(x+1,y-1),at(x+2,y-1),fx),r1=cubic(at(x-1,y),at(x,y),at(x+1,y),at(x+2,y),fx);
 const r2=cubic(at(x-1,y+1),at(x,y+1),at(x+1,y+1),at(x+2,y+1),fx),r3=cubic(at(x-1,y+2),at(x,y+2),at(x+1,y+2),at(x+2,y+2),fx);
 const a=at(x,y),b=at(x+1,y),c=at(x,y+1),d=at(x+1,y+1);
 return Math.max(Math.min(a,b,c,d),Math.min(Math.max(a,b,c,d),cubic(r0,r1,r2,r3,fy)));
}
// Large-scale sediment variation avoids a uniform beige border on every river.
export function bankMaterial(x,y){
 const n=(Math.sin(x*.11+y*.07)+Math.cos(y*.14-x*.08))*.5;
 return [n*17,n*10,n*5];
}
const motionCache=new WeakMap();
export function waterMotion(map){
 const old=motionCache.get(map);if(old?.version===(map.version||0))return old;
 const {w,h,terrain}=map,n=w*h,dx=new Float32Array(n),dy=new Float32Array(n),broad=new Uint8Array(n);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;if(terrain[i]!==TERRAIN.WATER)continue;
  let xx=0,yy=0,xy=0,count=0;
  for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++)if(x+a>=0&&y+b>=0&&x+a<w&&y+b<h&&terrain[(y+b)*w+x+a]===TERRAIN.WATER){xx+=a*a;yy+=b*b;xy+=a*b;count++;}
  const angle=.5*Math.atan2(2*xy,xx-yy);dx[i]=Math.cos(angle);dy[i]=Math.sin(angle);broad[i]=count>=23?1:0;
 }
 // Smooth axial directions (double angles) so sign changes do not create seams.
 for(let pass=0;pass<2;pass++){
  const ax=dx.slice(),ay=dy.slice();
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
   const i=y*w+x;if(terrain[i]!==TERRAIN.WATER)continue;let c=0,s=0;
   for(let b=-1;b<=1;b++)for(let a=-1;a<=1;a++){const j=(y+b)*w+x+a;if(terrain[j]!==TERRAIN.WATER)continue;const weight=a===0&&b===0?4:1;c+=(ax[j]*ax[j]-ay[j]*ay[j])*weight;s+=2*ax[j]*ay[j]*weight;}
   const angle=.5*Math.atan2(s,c);dx[i]=Math.cos(angle);dy[i]=Math.sin(angle);
  }
 }
 const out={version:map.version||0,dx,dy,broad};motionCache.set(map,out);return out;
}
