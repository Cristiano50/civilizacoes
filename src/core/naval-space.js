import {isPassable} from './pathfinding.js';
// Reserva espaço real entre cascos; a ocupação do mapa só inclui construções.
export function navalSpaceFree(g,x,y,pid=0){
 if(!isPassable(g.s.map,x,y,pid,'naval'))return false;
 for(const u of g.s.entities.values())if(u.kind==='unit'&&!u.dead&&!u.abroad&&(u.ship||['dhow','prau','nau','junk'].includes(g.data.units[u.type]?.art))&&Math.hypot(u.x-x-.5,u.y-y-.5)<1.15)return false;
 return true;
}
export function nearestNavalSpace(g,x,y,maxR=24,pid=0){
 x=Math.floor(x);y=Math.floor(y);
 for(let r=0;r<=maxR;r++){let best=null,score=Infinity;
  for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
   if(Math.max(Math.abs(dx),Math.abs(dy))!==r||!navalSpaceFree(g,x+dx,y+dy,pid))continue;
   const d=dx*dx+dy*dy;if(d<score){best={x:x+dx,y:y+dy};score=d;}
  }if(best)return best;
 }return null;
}
