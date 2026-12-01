import {elevationAt} from './elevation.js';
import {habitatClear} from './terrain-habitat.js';
import {TERRAIN} from '../core/constants.js';

const noise=(x,y,k)=>{let n=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(k,83492791))>>>0;n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296;};
// Stable, separated accents; never decorate a ford, track, building or tactical pass.
export function slopeAccent(map,x,y){
 const t=map.terrain[y*map.w+x];
 if(![TERRAIN.PLAIN,TERRAIN.STEPPE].includes(t)||!habitatClear(map,x,y,2))return null;
 const rank=noise(x,y,2110);if(rank>.16)return null;
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)if((dx||dy)&&noise(x+dx,y+dy,2110)<rank)return null;
 const h=elevationAt(map,x+.5,y+.5),gx=elevationAt(map,x+1.5,y+.5)-elevationAt(map,x-.5,y+.5),gy=elevationAt(map,x+.5,y+1.5)-elevationAt(map,x+.5,y-.5);
 const slope=Math.hypot(gx,gy);if(h<4||slope<3||slope>18)return null;
 return {x:x+.25+noise(x,y,2111)*.5,y:y+.25+noise(x,y,2112)*.5,variant:4+(Math.abs(gx)>Math.abs(gy)?(gx<0?1:2):(gy<0?0:3)),width:62+noise(x,y,2113)*32,height:24+noise(x,y,2114)*12};
}

// Relocate labels as whole rectangles, keeping text, backdrop and hit area together.
export function labelRect(anchor,width,height,viewport,occupied){
 for(const dy of [0,-22,22,-44,44]){
  const r={x:Math.max(12,Math.min(viewport.w-width-12,anchor.x-width/2)),y:anchor.y-height/2+dy,w:width,h:height};
  if(r.y<viewport.top||r.y+r.h>viewport.bottom||width>viewport.w-24)continue;
  if(occupied.some(q=>r.x<q.x+q.w+6&&r.x+r.w+6>q.x&&r.y<q.y+q.h+4&&r.y+r.h+4>q.y))continue;
  return r;
 }return null;
}
