import {TERRAIN} from '../core/constants.js';

// Read-only environmental classification shared by ground, banks and vegetation.
// No decoration is a resource, obstacle or new navigable cell.
export function habitatPatch(x,y){
 return Math.sin(x*.23+Math.sin(y*.16)*1.3)*.55+Math.cos(y*.21-x*.09)*.45;
}
export function bankKind(map,x,y){
 let rocks=0,high=0,water=0;
 for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++){
  const xx=x+a,yy=y+b;if(xx<0||yy<0||xx>=map.w||yy>=map.h)continue;
  const i=yy*map.w+xx,t=map.terrain[i];rocks+=t===TERRAIN.ROCK;high+=!!map.hill?.[i];water+=t===TERRAIN.WATER;
 }
 if(rocks>=2)return 'rock';
 if(high>=4||map.terrain[y*map.w+x]===TERRAIN.MARSH)return 'bank';
 return water?'beach':'inland';
}
export function habitatClear(map,x,y,radius=2){
 if(x<radius||y<radius||x>=map.w-radius||y>=map.h-radius)return false;
 for(let b=-radius;b<=radius;b++)for(let a=-radius;a<=radius;a++){
  const i=(y+b)*map.w+x+a;
  if(map.occ?.[i]||map.rail?.[i]||map.terrain[i]===TERRAIN.FORD)return false;
 }
 return !(map.passes||[]).some(p=>Math.hypot(p.x-x,p.y-y)<3);
}
