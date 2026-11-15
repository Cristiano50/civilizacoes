import { TERRAIN } from './constants.js';
import { addEntity, makeBuilding, makeUnit } from './state.js';
import { isPassable, findPath } from './pathfinding.js';
import { placementStatus } from './rules.js';
import { enqueue } from './sim.js';
import { updateFog } from './systems.js';

export function prepareValley(g) {
  const map=g.s.map, candidates=[];
  for(let y=6;y<map.h-6;y++){
    for(let x=7;x<map.w-8;x++){
      if(map.terrain[y*map.w+x]!==TERRAIN.FORD)continue;
      const left=x-1;
      while(x<map.w-1 && map.terrain[y*map.w+x]===TERRAIN.FORD)x++;
      if(x-left<4||!isPassable(map,left,y)||!isPassable(map,x,y))continue;
      candidates.push({left,right:x,y,score:Math.abs(y-map.h*.5)+Math.abs((left+x-map.w)/2)});
    }
  }
  const {left,right,y}=candidates.sort((a,b)=>a.score-b.score)[0];
  g.s.valley=true;g.s.campaign=null;g.events.length=0;
  for(const p of g.s.players.slice(1))p.controller='none';
  g.s.players[1].explored.fill(1);
  function place(type,tx,ty){
    const options=[];
    for(let dy=-6;dy<=6;dy++)for(let dx=-6;dx<=6;dx++){
      const x=tx+dx,sy=ty+dy,s=g.data.buildings[type].size;
      if(x+s>left && sy<=y+1 && sy+s>y-1)continue;
      if(!placementStatus(g,1,type,x,sy).ok)continue;
      options.push({x,y:sy,score:Math.hypot(dx,dy)});
    }
    const p=options.sort((a,b)=>a.score-b.score)[0];
    if(!p)throw Error('Sem lote no vale: '+type);
    addEntity(g,makeBuilding(g,type,1,p.x,p.y,true));
  }
  place('quay',left-1,y-3);place('granary',left-5,y-2);
  place('storehouse',left-4,y+2);place('farm',left-7,y+1);place('center',left-8,y-5);
  function crossing(type,from,to){
    const unit=addEntity(g,makeUnit(g,type,1,from+.5,y+.5));
    if(type==='worker')unit.carry={res:'food',amt:8};
    const goal={x0:to,y0:y,x1:to,y1:y};
    const route=findPath(map,from,y,goal);
    if(!route?.length||route.partial)throw Error('Travessia obstruída');
    enqueue(g,{type:'move',player:1,unitIds:[unit.id],x:to+.5,y:y+.5});
  }
  crossing('worker',left,right);crossing('wagon',right,left);
  updateFog(g);
  return {x:(left+right)/2-2.1,y:y-1};
}
