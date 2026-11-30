import {retryArt} from './art-retry.js';
import {measureSupport,paintSpriteSupport} from './sprite-support.js';
import {drawDyed} from './dye.js';
import {bodyHeight} from './body-scale.js';
import {shadow} from './paint.js';

// Each row is a real direction: E, SE, S, SW, W, NW, N, NE. Never mirror weapons.
export const REGIONAL_ATLASES = {
 'ancient-archer':8,'ancient-archer-motion':6,'ancient-archer-recovery':2,
 'reed-boat-cycle':8,'siege-tower-cycle':7,'nihon-cavalry-cycle':6,
 'nihon-archer':8, 'nihon-cavalry':8, 'banco-archer':8, 'banco-spearman':8,
 'coast-archer':8, 'feitoria-archer':8,
 'industrial-horse':4, 'industrial-crew':4, 'trade-caravan':4,
 'siege-tower':6, 'reed-boat':6, 'industrial-cart':4, 'industrial-barge':4, 'trade-cargo':4,
 'nihon-archer-motion':6,'nihon-cavalry-motion':6,'banco-archer-motion':6,
 'banco-spearman-motion':6,'coast-archer-motion':6,'feitoria-archer-motion':6,
};
const sheets=new Map(),pending=new Map();
let revision=0,activeKey=null,allowed=null,activeLoad;
export const regionalRevision=()=>revision;
export const regionalReady=id=>sheets.has(id);
export const regionalMotionColumn=o=>o.anim==='walk'||o.anim==='run'?Math.floor(((o.frame||0)%12)/3):o.anim==='attack'&&(o.frame|0)>=4?Math.min(5,o.frame|0):null;
export function regionalUnitId(type,o={}) {
 const arch=o.arch||o.faction;
 if(type==='archer'&&['nihon','banco','coast','feitoria'].includes(arch))return arch+'-archer';
 if(type==='archer'&&(!arch||['mudbrick','lagash','umma'].includes(arch)))return 'ancient-archer';
 if(type==='spearman'&&arch==='banco')return 'banco-spearman';
 if(type==='horseman'&&arch==='nihon')return 'nihon-cavalry';
 return null;
}
export const regionalUnitReady=(type,o)=>regionalReady(regionalUnitId(type,o));
export function regionalColumn(o={}) {
 const f=Math.max(0,o.frame|0);
 if(o.anim==='die')return [5,5,6,6,7,7][Math.min(5,f)];
 if(o.hurt||o.anim==='hurt')return 5;
 if(o.anim==='attack'||o.anim==='melee')return f<3?3:f===3?4:0;
 return o.anim==='walk'||o.anim==='run'?1+Math.floor(f/3)%2:0;
}
// Find the quietest gutter close to the expected grid; no pixel scan while drawing.
function cut(mid,radius,score) {
 let best=mid,cost=Infinity;
 for(let n=mid-radius;n<=mid+radius;n++){
  const c=score(n)*1000+Math.abs(n-mid);
  if(c<cost){cost=c;best=n;}
 }
 return best;
}
// Bounds of the actual figure, excluding detached scraps from adjacent rows.
// This selects a source rectangle; the PNG and its antialiased alpha remain intact.
function figureBounds(alpha,sx,sy,ex,ey) {
 const w=ex-sx,h=ey-sy,seen=new Uint8Array(w*h),parts=[];
 for(let py=0;py<h;py++)for(let px=0;px<w;px++){
  const start=py*w+px;if(seen[start]||!alpha(sx+px,sy+py))continue;
  const stack=[start],b={l:ex,t:ey,r:sx,b:sy,n:0};seen[start]=1;
  while(stack.length){const i=stack.pop(),x=i%w,y=Math.floor(i/w);b.n++;b.l=Math.min(b.l,sx+x);b.r=Math.max(b.r,sx+x);b.t=Math.min(b.t,sy+y);b.b=Math.max(b.b,sy+y);
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=x+dx,ny=y+dy,j=ny*w+nx;if(nx>=0&&nx<w&&ny>=0&&ny<h&&!seen[j]&&alpha(sx+nx,sy+ny)){seen[j]=1;stack.push(j);}}
  }parts.push(b);
 }
 parts.sort((a,b)=>b.n-a.n);const main=parts[0];if(!main)return null;
 const out={...main};
 for(const p of parts.slice(1)){
  const gx=Math.max(0,main.l-p.r,p.l-main.r),gy=Math.max(0,main.t-p.b,p.t-main.b);
  const overlap=Math.max(0,Math.min(main.b,p.b)-Math.max(main.t,p.t));
  if((Math.hypot(gx,gy)<7&&p.n>3)||(p.n>main.n*.12&&overlap>Math.min(main.b-main.t,p.b-p.t)*.4&&gx<w*.22)){
   out.l=Math.min(out.l,p.l);out.r=Math.max(out.r,p.r);out.t=Math.min(out.t,p.t);out.b=Math.max(out.b,p.b);
  }
 }
 return out;
}
function parse(img,cols) {
 const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
 const w=img.width,h=img.height,d=ctx.getImageData(0,0,w,h).data;
 const alpha=(x,y)=>d[(y*w+x)*4+3]>80;
 const ys=Array.from({length:9},(_,i)=>Math.round(i*h/8));
 for(let i=1;i<8;i++)ys[i]=cut(ys[i],Math.floor(h/8*.36),y=>{let n=0;for(let x=0;x<w;x++)n+=alpha(x,y);return n;});
 const cells=[],anchors=[],heights=[];
 for(let row=0;row<8;row++){
  const xs=Array.from({length:cols+1},(_,i)=>Math.round(i*w/cols));
  for(let i=1;i<cols;i++)xs[i]=cut(xs[i],Math.floor(w/cols*.18),x=>{let n=0;for(let y=ys[row];y<ys[row+1];y++)n+=alpha(x,y);return n;});
  for(let col=0;col<cols;col++){
   const sx=xs[col],ex=xs[col+1],sy=ys[row],ey=ys[row+1];let l=ex,t=ey,r=sx,b=sy,count=0;
   for(let y=sy;y<ey;y++)for(let x=sx;x<ex;x++)if(alpha(x,y)){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);count++;}
   if(!count)throw Error('Empty regional pose '+row+'/'+col+' '+sx+','+sy+'..'+ex+','+ey);
   const bounds=figureBounds(alpha,sx,sy,ex,ey);({l,t,r,b}=bounds);
   const c={sx,sy,sw:ex-sx,sh:ey-sy,l:l-sx,t:t-sy,r:r-sx,b:b-sy,cx:(col+.5)*w/cols,count};
   c.support=measureSupport(d,w,c);c.body=bodyHeight(d,w,c);cells.push(c);if(col===0)heights.push(c.body);
  }
  anchors.push(Math.max(...cells.slice(row*cols,row*cols+Math.min(3,cols)).map(c=>c.sy+c.b+1)));
 }
 heights.sort((a,b)=>a-b);canvas.width=canvas.height=1;
 const span=Math.max(...cells.map(v=>Math.max(v.cx-v.sx-v.l,v.sx+v.r-v.cx)))*2;
 return {img,cols,cells,anchors,body:heights[4],span};
}
export function loadRegionalArt(ids=Object.keys(REGIONAL_ATLASES)) {
 return Promise.all(ids.filter(id=>REGIONAL_ATLASES[id]).map(id=>{
  if(sheets.has(id))return true;if(pending.has(id))return pending.get(id);
  const promise=new Promise(resolve=>{
   const img=new Image();img.onerror=retryArt(img,()=>resolve(false));
   img.onload=()=>{
    if(allowed&&!allowed.has(id)){resolve(false);return;}
    try{sheets.set(id,parse(img,REGIONAL_ATLASES[id]));revision++;resolve(true);}catch(error){console.warn(id,error.message);resolve(false);}
   };
   const version=id.startsWith('ancient-archer')?'v61':/-archer(?:-motion)?$/.test(id)?'v60':id.endsWith('-cycle')?'v41':['siege-tower','reed-boat','industrial-cart','industrial-barge','trade-cargo'].includes(id)?'v39':id.endsWith('-motion')?'v38':'v37';
   img.src=new URL('../../art/painted/'+version+'-'+id+'.png',import.meta.url).href;
  });pending.set(id,promise);return promise;
 }));
}
export function setRegionalArchitectures(arches) {
 const ancient=arches.some(a=>!a||['banco','mudbrick','lagash','umma'].includes(a));
 const ancientArcher=arches.some(a=>!a||['mudbrick','lagash','umma'].includes(a));
 const ids=Object.keys(REGIONAL_ATLASES).filter(id=>ancientArcher&&id.startsWith('ancient-archer')||['trade-caravan','trade-cargo'].includes(id)||ancient&&['siege-tower','reed-boat','siege-tower-cycle','reed-boat-cycle'].includes(id)||arches.some(a=>id.startsWith(a+'-'))).sort();
 const key=ids.join(':');if(key===activeKey)return activeLoad;
 activeKey=key;allowed=new Set(ids);
 for(const id of sheets.keys())if(!allowed.has(id)){sheets.delete(id);revision++;}
 for(const id of pending.keys())if(!allowed.has(id))pending.delete(id);
 return activeLoad=loadRegionalArt(ids);
}
export function regionalArtInfo(){return [...sheets].map(([id,s])=>({id,frames:s.cells.length,body:s.body,bytes:s.img.width*s.img.height*4,cells:s.cells}));}
export function regionalPoseTop(id,dir,height,width,foot=1){
 const s=sheets.get(id);if(!s)return foot-height;
 const row=(dir|0)&7,k=Math.min(height/s.body,width/s.span);
 return Math.min(...s.cells.slice(row*s.cols,row*s.cols+s.cols).map(c=>foot+(c.sy+c.t-s.anchors[row])*k));
}
export function regionalPoseLayout(id,o={},height=36,width=64,foot=1) {
 const s=sheets.get(id);if(!s)return null;
 const row=(o.dir|0)&7,col=o.column!=null?Math.max(0,Math.min(s.cols-1,o.column|0)):s.cols===4?((o.frame|0)&3):regionalColumn(o),c=s.cells[row*s.cols+col];
 let k=Math.min(height/s.body,width/s.span),baseline=s.anchors[row],offset=0;
 const base=id==='nihon-cavalry-motion'||/-archer-(motion|recovery)$/.test(id)?sheets.get(id.replace(/-(motion|recovery)$/,'')):null;
 if(base){
  const ref=base.cells[row*base.cols],baseK=Math.min(height/base.body,width/base.span);
  const rowCells=s.cells.slice(row*s.cols,(row+1)*s.cols),bodies=rowCells.slice(0,4).map(c=>c.body).sort((a,b)=>a-b);
  k=Math.min(ref.body*baseK/bodies[Math.floor(bodies.length/2)],width/s.span);
  const bottoms=rowCells.slice(0,4).map(c=>c.sy+c.b+1).sort((a,b)=>a-b);
  baseline=bottoms[Math.floor(bottoms.length/2)];
  offset=(ref.sy+ref.b+1-base.anchors[row])*baseK;
 }
 // Stationary archery recovery is grounded to idle, not to the longest walking stride.
 if(id.includes('-archer')&&o.anim!=='die'&&!['walk','run'].includes(o.anim)){
  const family=base||s,ref=family.cells[row*family.cols],baseK=Math.min(height/family.body,width/family.span);
  baseline=c.sy+c.b+1;offset=(ref.sy+ref.b+1-family.anchors[row])*baseK;
 }
 const x=c.sx+c.l,y=c.sy+c.t,w=c.r-c.l+1,h=c.b-c.t+1;
 return {s,c,k,x,y,w,h,dx:(x-c.cx)*k,dy:foot+offset+(y-baseline)*k};
}
export function paintRegionalPose(ctx,id,o={},height=36,width=64,foot=1) {
 const layout=regionalPoseLayout(id,o,height,width,foot);if(!layout)return false;
 const {s,c,k,x,y,w,h,dx,dy}=layout;
 if(/archer|spearman/.test(id))paintSpriteSupport(ctx,c,k,dx,dy,o.anim==='die');
 // Constant family scale and row baseline preserve the position through attack and collapse.
 drawDyed(ctx,s.img,x,y,w,h,dx,dy,w*k,h*k,o.dye?{...o.dye,skin:undefined}:null,'blue');
 return true;
}
// Register each locomotion row to its existing idle art: fixed scale and grounded feet/hull.
// Actual reviewed sheets contain 8 rowing, 7 pushing and 6 cavalry poses per direction.
export const cycleFrames=id=>REGIONAL_ATLASES[id+'-cycle']||4;
export function paintRegionalCycle(ctx,id,o,height,width,foot=1){
 const s=sheets.get(id+'-cycle'),base=sheets.get(id);if(!s||!base)return false;
 const row=(o.dir|0)&7,col=((o.frame|0)%s.cols+s.cols)%s.cols,c=s.cells[row*s.cols+col];
 const cells=s.cells.slice(row*s.cols,(row+1)*s.cols),refs=base.cells.slice(row*base.cols,row*base.cols+3);
 const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
 const baseK=Math.min(height/base.body,width/base.span),refH=refs[0].body*baseK;
 const k=Math.min(refH/median(cells.map(c=>c.body)),width/Math.max(...cells.map(c=>c.r-c.l+1)));
 const ref=refs[0],center=(ref.sx+(ref.l+ref.r)/2-ref.cx)*baseK;
 const bottom=foot+median(refs.map(c=>c.sy+c.b+1-base.anchors[row]))*baseK;
 const x=c.sx+c.l,y=c.sy+c.t,w=c.r-c.l+1,h=c.b-c.t+1;
 drawDyed(ctx,s.img,x,y,w,h,center-w*k/2,bottom-h*k,w*k,h*k,o.dye?{...o.dye,skin:undefined}:null,'blue');return true;
}
export function regionalUnitMarkerY(type,o){
 const id=regionalUnitId(type,o),motion=o.hurt||o.anim==='hurt'?null:regionalMotionColumn(o),useMotion=motion!=null&&sheets.has(id+'-motion');
 const recovery=id==='ancient-archer'&&o.anim==='attack'&&motion>=4&&sheets.has(id+'-recovery');
 const p=regionalPoseLayout(recovery?id+'-recovery':useMotion?id+'-motion':id,recovery?{...o,column:motion-4}:useMotion?{...o,column:motion}:o,type==='horseman'?62:36,type==='horseman'?98:72,1);
 if(!p)return type==='horseman'?-67:-41;
 return Math.min(-20,p.dy+((p.c.support?.top??p.c.t)-p.c.t)*p.k-5);
}
export function paintRegionalUnit(ctx,type,o) {
 const id=regionalUnitId(type,o);if(!regionalReady(id))return false;
 const mounted=type==='horseman';
 if(mounted){
  const a=(o.dir||0)*Math.PI/4;
  ctx.save();ctx.translate(0,1);ctx.scale(1,.42);ctx.rotate(a);shadow(ctx,0,0,o.anim==='die'?24:19,o.anim==='die'?10:7,.18);ctx.restore();
 }
 if(mounted&&!o.hurt&&['walk','run'].includes(o.anim)&&paintRegionalCycle(ctx,id,{...o,frame:Math.floor((o.frame%12)/2)},62,98,1))return true;
 const column=regionalMotionColumn(o);
 if(id==='ancient-archer'&&!o.hurt&&o.anim==='attack'&&column>=4&&paintRegionalPose(ctx,id+'-recovery',{...o,column:column-4},36,72,1))return true;
 if(!o.hurt&&o.anim!=='hurt'&&column!=null&&paintRegionalPose(ctx,id+'-motion',{...o,column},mounted?62:36,mounted?98:72,1))return true;
 return paintRegionalPose(ctx,id,o,mounted?62:36,mounted?98:72,1);
}
