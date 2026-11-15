import {nearestFreeTile,findPath} from '../core/pathfinding.js';
import {spreadTargets} from '../core/commands.js';
import {navyDef} from '../core/navy.js';
export function landingGroupPreview(g,x,y,pid,ships){
 const m=g.s.map,visible=g.s.players[pid]?.visible;x=Math.floor(x);y=Math.floor(y);
 const result=state=>ships.map(ship=>({id:ship.id,state}));
 if(x<0||y<0||x>=m.w||y>=m.h)return result('invalid');
 if(!visible?.[y*m.w+x])return result('unknown');
 const near=nearestFreeTile(m,x,y,26,pid,'naval');if(!near)return result('invalid');
 // Mesma distribuição e ordem usadas por commands.land, sem modificar ordens.
 const spots=spreadTargets(g,ships.length,near.x+.5,near.y+.5,pid,'naval');
 return ships.map((ship,i)=>{
  if(ship.owner!==pid||!ship.ship||!ship.cargo?.length)return {id:ship.id,state:'invalid'};
  const t=spots[i]||spots[0]||{x:near.x+.5,y:near.y+.5},water={x:Math.floor(t.x),y:Math.floor(t.y)};
  if(!visible[water.y*m.w+water.x])return {id:ship.id,state:'unknown'};
  const shore=nearestFreeTile(m,water.x,water.y,navyDef(g).landRadius,pid);if(!shore)return {id:ship.id,state:'invalid'};
  if(!visible[shore.y*m.w+shore.x])return {id:ship.id,state:'unknown'};
  const path=findPath(m,Math.floor(ship.x),Math.floor(ship.y),{x0:water.x,y0:water.y,x1:water.x,y1:water.y,touch:false},9000,pid,'naval');
  if(path&&path.some(p=>!visible[Math.floor(p.y)*m.w+Math.floor(p.x)]))return {id:ship.id,state:'unknown'};
  return {id:ship.id,state:path&&!path.partial?'valid':'invalid',water,shore};
 });
}
export function landingGroupText(results,en=false){
 const ready=results.filter(p=>p.state==='valid').length,blocked=results.filter(p=>p.state==='invalid').length,unknown=results.length-ready-blocked;
 return (en?`${ready}/${results.length} ships: route available`:`${ready}/${results.length} navios: rota disponível`)+(blocked?(en?` · ${blocked} blocked`:` · ${blocked} sem rota`):'')+(unknown?(en?` · ${unknown} need scouting`:` · ${unknown} a explorar`):'');
}
