import {distTo} from '../core/state.js';
import {dockOffset} from './woodcutting.js';

// Estado de apresentação: não modifica caminhos, produção ou inventário.
export function clayStage(g,u){
  const o=u.order;
  if(u.dead||u.type!=='worker'||o?.type!=='gather'||o.res!=='clay')return null;
  if(o.phase==='drop')return 'haul';
  const t=g.s.entities.get(o.target);
  if(!t||t.dead||t.kind!=='node'||t.amount<=0)return 'search';
  if(!u.path&&distTo(u.x,u.y,t)<=.95&&u.workT!=null&&g.s.tick-u.workT>=0&&g.s.tick-u.workT<3)return 'work';
  return o.last?'return':'approach';
}
export const clayKeys={approach:'status.clay.approach',work:'status.clay.work',haul:'status.clay.haul',return:'status.clay.return',search:'status.clay.search'};
export function clayDock(g,u,p,state,now){
  const t=clayStage(g,u)==='work'?g.s.entities.get(u.order.target):null;
  const points=t?[{x:t.x-.08,y:t.y+.5},{x:t.x+1.08,y:t.y+.5},{x:t.x+.5,y:t.y-.08},{x:t.x+.5,y:t.y+1.08}]:[];
  return dockOffset(g,u,p,state,now,points);
}
