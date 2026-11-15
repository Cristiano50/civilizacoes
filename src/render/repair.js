import {distTo} from '../core/state.js';
import {repairDef} from '../core/rules.js';
import {dockOffset} from './woodcutting.js';

export function repairStage(g,u){
  if(u.dead||u.type!=='worker'||u.order?.type!=='repair')return null;
  const b=g.s.entities.get(u.order.target),rp=repairDef(g);
  if(!b||b.dead||b.kind!=='building'||!b.complete||b.owner!==u.owner||!rp)return 'unavailable';
  if(b.hp>=g.data.buildings[b.type].hp)return 'done';
  if(u.noPath?.key===`r:${b.id}`&&!u.path&&u.noPath.occ===(g.s.map.occVersion||0)&&u.noPath.until>g.s.tick)return 'blocked';
  if(u.path||distTo(u.x,u.y,b)>.95)return 'approach';
  if(g.s.tick-(b.hitT??-1e9)<rp.quiet*10)return 'waiting';
  const age=g.s.tick-u.workT;
  return u.workT!=null&&age>=0&&age<3?'work':'approach';
}
export const repairKeys={approach:'status.repair.approach',work:'status.repair.work',waiting:'status.repair.waiting',done:'status.repair.done',blocked:'status.repair.blocked',unavailable:'status.repair.unavailable'};
export function repairCondition(g,b){return Math.max(0,Math.min(100,Math.floor(100*b.hp/g.data.buildings[b.type].hp)));}
export function repairDock(g,u,p,state,now){
  let points=[];
  if(repairStage(g,u)==='work'){
    const b=g.s.entities.get(u.order.target),s=b.size;
    if(!(p.x>=b.x&&p.x<b.x+s&&p.y>=b.y&&p.y<b.y+s)){
      const x=Math.max(b.x+.15,Math.min(b.x+s-.15,p.x)),y=Math.max(b.y+.15,Math.min(b.y+s-.15,p.y));
      points=[{x:b.x-.08,y},{x:b.x+s+.08,y},{x,y:b.y-.08},{x,y:b.y+s+.08}];
    }
  }
  return dockOffset(g,u,p,state,now,points);
}
