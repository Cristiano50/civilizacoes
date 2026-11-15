import {distTo} from '../core/state.js';
import {farmYield} from '../core/rules.js';
import {dockOffset} from './woodcutting.js';
export function foodStage(g,u){
  if(u.dead||u.type!=='worker'||u.order?.type!=='gather'||u.order.res!=='food')return null;
  if(u.order.phase==='drop')return 'haul';
  const t=g.s.entities.get(u.order.target);
  if(!t||t.dead)return 'search';
  const age=g.s.tick-u.workT,inside=t.kind==='building'&&u.x>=t.x&&u.x<t.x+t.size&&u.y>=t.y&&u.y<t.y+t.size;
  const near=inside||t.kind==='node'&&distTo(u.x,u.y,t)<=.95;
  if(!u.path&&near&&age>=0&&age<3){
    if(t.kind==='building'&&(!t.complete||farmYield(g,t)<=0))return 'waiting';
    if(t.kind==='node'&&t.amount<=0)return 'search';
    return 'work';
  }
  return u.order.last||u.order.wasFarm?'return':'approach';
}
export const foodKeys={approach:'status.food.approach',work:'status.food.work',waiting:'status.food.waiting',haul:'status.food.haul',return:'status.food.return',search:'status.food.search'};
export function foodDock(g,u,p,state,now){
  const t=foodStage(g,u)==='work'?g.s.entities.get(u.order.target):null;
  const points=t?.kind==='node'?[{x:t.x-.08,y:t.y+.5},{x:t.x+1.08,y:t.y+.5},{x:t.x+.5,y:t.y-.08},{x:t.x+.5,y:t.y+1.08}]:[];
  return dockOffset(g,u,p,state,now,points);
}
