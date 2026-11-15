import {distTo} from '../core/state.js';
import {buildTimeOf} from '../core/rules.js';
import {dockOffset} from './woodcutting.js';

// Lê a obra real; não avança progresso nem altera ordens.
export function constructionStage(g,u){
  if(u.dead||u.type!=='worker'||u.order?.type!=='build')return null;
  const b=g.s.entities.get(u.order.target);
  if(!b||b.dead||b.owner!==u.owner)return 'unavailable';
  if(b.complete)return 'done';
  if(u.noPath?.key===`c:${b.id}`&&!u.path&&u.noPath.occ===(g.s.map.occVersion||0)&&u.noPath.until>g.s.tick)return 'blocked';
  const age=g.s.tick-u.workT;
  return !u.path&&distTo(u.x,u.y,b)<=.95&&age>=0&&age<3?'work':'approach';
}
export const constructionKeys={approach:'status.build.approach',work:'status.build.work',done:'status.build.done',blocked:'status.build.blocked',unavailable:'status.build.unavailable'};
export function constructionProgress(g,b){return Math.max(0,Math.min(100,Math.floor(100*b.progress/buildTimeOf(g,b.owner,b.type))));}
export function constructionDock(g,u,p,state,now){
  let points=[];
  if(constructionStage(g,u)==='work'){
    const b=g.s.entities.get(u.order.target),s=b.size;
    // Campos e canteiros atravessáveis permitem trabalhar por dentro: não deslocar.
    const inside=p.x>=b.x&&p.x<b.x+s&&p.y>=b.y&&p.y<b.y+s;
    if(!inside){
      const x=Math.max(b.x+.15,Math.min(b.x+s-.15,p.x));
      const y=Math.max(b.y+.15,Math.min(b.y+s-.15,p.y));
      points=[{x:b.x-.08,y},{x:b.x+s+.08,y},{x,y:b.y-.08},{x,y:b.y+s+.08}];
    }
  }
  return dockOffset(g,u,p,state,now,points);
}
