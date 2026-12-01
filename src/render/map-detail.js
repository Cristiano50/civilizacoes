import {retryArt} from './art-retry.js';
import {habitatClear,habitatPatch} from './terrain-habitat.js';
import {elevationAt} from './elevation.js';
import {TERRAIN} from '../core/constants.js';

let sheet,pending,revision=0;const stamps=new Map();let stampBytes=0;
export const mapDetailRevision=()=>revision;
export const mapDetailInfo=()=>({ready:!!sheet,cells:sheet?.cells||[],bytes:sheet?sheet.img.width*sheet.img.height*4:0,stampBytes});
export function loadMapDetail(){
 return pending ||= new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,missing=>{if(!missing)pending=null;resolve(false);});
  img.onload=()=>{
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
   const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
   const d=x.getImageData(0,0,c.width,c.height).data,cells=[];
   for(let row=0;row<3;row++)for(let col=0;col<4;col++){
    const x0=Math.round(col*c.width/4),x1=Math.round((col+1)*c.width/4),y0=Math.round(row*c.height/3),y1=Math.round((row+1)*c.height/3);
    let l=x1,r=x0-1,t=y1,b=y0-1;
    for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++)if(d[(yy*c.width+xx)*4+3]>60){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,yy);b=Math.max(b,yy);}
    if(r<l){resolve(false);return;}cells.push({x:l,y:t,w:r-l+1,h:b-t+1});
   }
   sheet={img,cells};revision++;c.width=c.height=1;resolve(true);
  };img.src=new URL('../../art/painted/v73-habitat.webp',import.meta.url).href;
 });
}
const rand=(x,y,k)=>{let n=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(k,83492791))>>>0;n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296;};
// Placement is a read-only function of world coordinates, never of visible chunks.
// Broad patches leave playable open ground; fords, tracks and built lots stay clear.
const placements=new WeakMap();
export function habitatAccent(map,x,y){
 const t=map.terrain[y*map.w+x];
 if(![TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(t)||!habitatClear(map,x,y,1))return null;
 let cache=placements.get(map);if(!cache||cache.version!==(map.version||0)){cache={version:map.version||0,sites:new Map()};placements.set(map,cache);}
 const key=y*map.w+x;
 if(!cache.sites.has(key))cache.sites.set(key,chooseHabitatAccent(map,x,y));
 const result=cache.sites.get(key);
 // Large outcrops need a wider clear footprint than low grass and reeds.
 return result?.cell<4&&!habitatClear(map,x,y,3)?null:result;
}
function chooseHabitatAccent(map,x,y){
 const i=y*map.w+x,t=map.terrain[i];
 if(![TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(t)||!habitatClear(map,x,y,1))return null;
 const r=rand(x,y,731),patch=habitatPatch(x,y),wet=(map.dist?.[i]??99)<2.5;
 const grove=(Math.sin(x*.39+Math.sin(y*.21)*1.8)+Math.cos(y*.32-x*.14))*.5;
 const h=elevationAt(map,x+.5,y+.5),gx=elevationAt(map,x+1.5,y+.5)-elevationAt(map,x-.5,y+.5),gy=elevationAt(map,x+.5,y+1.5)-elevationAt(map,x+.5,y-.5),slope=Math.hypot(gx,gy);
 let cell,width,height;
 if(h>5&&slope>3.4&&slope<17&&r<.30){
  // Local minima give the outcrops breathing room without a visible placement grid.
  for(let yy=-2;yy<=2;yy++)for(let xx=-2;xx<=2;xx++)if((xx||yy)&&rand(x+xx,y+yy,731)<r)return null;
  cell=Math.abs(gx)>Math.abs(gy)?(gx>0?0:2):(gy>0?1:3);width=135+rand(x,y,732)*40;height=53;
 }else if(wet&&r<.13+Math.max(0,patch)*.19){
  // Keep driftwood exceptional; sheltered stretches favour reeds and roots.
  cell=patch>.25?[4,4,5,7][Math.floor(rand(x,y,733)*4)]:[4,6,7,7][Math.floor(rand(x,y,733)*4)];width=38+rand(x,y,734)*23;height=cell===5?27:22;
 }else if(!wet&&grove>.10&&r<.08+Math.max(0,grove)*.25){
  // Broad clumps and open clearings replace uniformly scattered decorative dots.
  const forms=grove>.55?[8,8,10,11]:[8,9,11,11];
  cell=t===TERRAIN.DESERT?9:forms[Math.floor(rand(x,y,735)*4)];width=30+rand(x,y,736)*23;height=19;
 }else return null;
 return {cell,width,height,x:x+.22+rand(x,y,737)*.56,y:y+.22+rand(x,y,738)*.56};
}
export function paintHabitatAccent(ctx,a){
 if(!sheet)return false;
 if(a.cell<4){
  // Small painted scree and groundcover join the rock foot to its surroundings.
  ctx.save();ctx.translate(-a.width*.21,2);paintAccent(ctx,{cell:11,width:31,height:12});ctx.restore();
  ctx.save();ctx.translate(a.width*.19,3);paintAccent(ctx,{cell:9,width:24,height:10});ctx.restore();
 }
 return paintAccent(ctx,a);
}
function paintAccent(ctx,a){
 if(!sheet)return false;const c=sheet.cells[a.cell];if(!c)return false;
 const width=Math.round(a.width/8)*8,key=a.cell+':'+width+':'+a.height;
 let stamp=stamps.get(key);
 if(!stamp){const k=Math.min(width/c.w,a.height/c.h);stamp=document.createElement('canvas');stamp.width=Math.ceil(c.w*k*2);stamp.height=Math.ceil(c.h*k*2);stamp.getContext('2d').drawImage(sheet.img,c.x,c.y,c.w,c.h,0,0,stamp.width,stamp.height);stamps.set(key,stamp);stampBytes+=stamp.width*stamp.height*4;
  for(const [id,old]of stamps){if(stampBytes<=2097152)break;stamps.delete(id);stampBytes-=old.width*old.height*4;}
 }
 ctx.drawImage(stamp,-stamp.width/4,3-stamp.height/2,stamp.width/2,stamp.height/2);return true;
}
