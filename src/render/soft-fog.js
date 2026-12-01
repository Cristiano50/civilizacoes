// Inward feather only: unexplored tiles remain completely opaque.
// No visibility or simulation data is modified. Constant work per tile/tick.
export function softFogAlpha(player,map,x,y){
 const i=y*map.w+x;if(!player.explored[i])return 255;
 let edge=0;
 for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
  if(!dx&&!dy)continue;
  const xx=x+dx,yy=y+dy;
  if(xx<0||yy<0||xx>=map.w||yy>=map.h||!player.explored[yy*map.w+xx])edge+=dx&&dy?1:2;
 }
 // A second inward shoulder softens the tile-shaped boundary without exposing
 // any unexplored cell or changing remembered-unit visibility.
 let shoulder=0;
 if(!edge)for(const [dx,dy] of [[-2,0],[2,0],[0,-2],[0,2]]){
  const xx=x+dx,yy=y+dy;
  if(xx<0||yy<0||xx>=map.w||yy>=map.h||!player.explored[yy*map.w+xx])shoulder+=7;
 }
 return Math.max(player.visible[i]?0:115,Math.round(150*edge/12),shoulder);
}
