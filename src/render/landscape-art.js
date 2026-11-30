import {retryArt} from './art-retry.js';
// Decorative atlases only. Map terrain, resources and collision are never modified.
const sheets=new Map(),pending=new Map();let revision=0;
export const landscapeRevision=()=>revision;
export const landscapeReady=id=>sheets.has(id);
export function landscapeInfo(){return [...sheets].map(([id,s])=>({id,cells:s.cells.length,bytes:s.img.width*s.img.height*4}));}
export function loadLandscapeArt(){return Promise.all([['wetlands',4],['ridges',2],['landforms',3],['slopebands',2],['coastforms',3],['riverforms',2]].map(([id,rows])=>{
 if(pending.has(id))return pending.get(id);
 const p=new Promise(resolve=>{const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
  const d=x.getImageData(0,0,c.width,c.height).data,cells=[];
  for(let row=0;row<rows;row++)for(let col=0;col<4;col++){
   const sx=Math.round(col*c.width/4),ex=Math.round((col+1)*c.width/4),sy=Math.round(row*c.height/rows),ey=Math.round((row+1)*c.height/rows);
   let l=ex,r=sx,t=ey,b=sy;
   for(let yy=sy;yy<ey;yy++)for(let xx=sx;xx<ex;xx++)if(d[(yy*c.width+xx)*4+3]>80){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,yy);b=Math.max(b,yy);}
   if(l>r){resolve(false);return;}cells.push({x:l,y:t,w:r-l+1,h:b-t+1});
  }
  sheets.set(id,{img,cells});revision++;c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/painted/'+(id==='riverforms'?'v67-':id==='coastforms'?'v66-':id==='slopebands'?'v65-':id==='landforms'?'v64-':'v41-')+id+'.png',import.meta.url).href;});pending.set(id,p);return p;
}));}
export function paintLandscape(ctx,id,variant,width,height,foot=3){
 const s=sheets.get(id);if(!s)return false;const c=s.cells[((variant%s.cells.length)+s.cells.length)%s.cells.length],k=Math.min(width/c.w,height/c.h);
 ctx.drawImage(s.img,c.x,c.y,c.w,c.h,-c.w*k/2,foot-c.h*k,c.w*k,c.h*k);return true;
}
// The opaque middle of a painted face can cover a continuous contour without
// repeating the transparent silhouette of a freestanding module.
export function paintLandscapeMaterial(ctx,id,variant,width,height){
 const s=sheets.get(id);if(!s)return false;const c=s.cells[variant%s.cells.length];
 ctx.drawImage(s.img,c.x+c.w*.28,c.y+c.h*.43,c.w*.44,c.h*.27,-width/2,-height/2,width,height);return true;
}

// Embedded material accents: feather the painted edges into existing ground.
// Fixed-size patches reuse the atlas and add at most 1.5 MiB for coast variants.
const patches=new Map();
export function paintLandscapeWash(ctx,id,variant,width,height){
 const s=sheets.get(id);if(!s)return false;
 const index=((variant%s.cells.length)+s.cells.length)%s.cells.length,key=id+':'+index;
 let patch=patches.get(key);
 if(!patch){
  const c=s.cells[index];patch=document.createElement('canvas');patch.width=256;patch.height=128;
  const x=patch.getContext('2d');x.scale(2,2);
  x.drawImage(s.img,c.x+c.w*.12,c.y+c.h*.22,c.w*.76,c.h*.70,0,0,128,64);
  x.globalCompositeOperation='destination-in';x.translate(64,32);x.scale(1,.5);
  const mask=x.createRadialGradient(0,0,8,0,0,64);mask.addColorStop(0,'#000');mask.addColorStop(.48,'#000');mask.addColorStop(.78,'rgba(0,0,0,.65)');mask.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=mask;x.fillRect(-64,-64,128,128);patches.set(key,patch);
 }
 ctx.drawImage(patch,-width/2,-height/2,width,height);return true;
}
