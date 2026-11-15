import {distTo} from '../core/state.js';
import {isPassable} from '../core/pathfinding.js';

// Offset used only by the renderer. The simulation retains its economic timing.
// Validate the whole short segment, including diagonal corners, before docking.
export function woodDock(g,u,p,state,now){
  const t=woodStage(g,u)==='cut'?g.s.entities.get(u.order.target):null;
  const points=t?[{x:t.x-.08,y:t.y+.5},{x:t.x+1.08,y:t.y+.5},{x:t.x+.5,y:t.y-.08},{x:t.x+.5,y:t.y+1.08}]:[];
  return dockOffset(g,u,p,state,now,points);
}
export function dockOffset(g,u,p,state,now,points){
  let dx=0,dy=0;const cutting=points.length>0;
  if(cutting){
    const m=g.s.map;
    points.sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y));
    for(const q of points){
      if(Math.hypot(q.x-p.x,q.y-p.y)>1.6)continue;
      let free=true,px=Math.floor(p.x),py=Math.floor(p.y);
      for(let i=0;i<=16;i++){
        const x=Math.floor(p.x+(q.x-p.x)*i/16),y=Math.floor(p.y+(q.y-p.y)*i/16);
        if(!isPassable(m,x,y,u.owner)||(x!==px&&y!==py&&(!isPassable(m,x,py,u.owner)||!isPassable(m,px,y,u.owner)))){free=false;break;}
        px=x;py=y;
      }
      if(free){dx=q.x-p.x;dy=q.y-p.y;break;}
    }
  }
  const oldX=state.dx||0,oldY=state.dy||0,dt=Math.max(0,Math.min(500,now-(state.time??now)));
  const distance=Math.hypot(dx-oldX,dy-oldY),k=distance?Math.min(1,dt*.0035/distance):1;
  state.dx=oldX+(dx-oldX)*k;state.dy=oldY+(dy-oldY)*k;state.time=now;
  state.moving=Math.hypot(dx-state.dx,dy-state.dy)>.015;
  // If a new obstacle covers the offset, immediately use the authoritative position.
  const x=p.x+state.dx,y=p.y+state.dy;
  if(!isPassable(g.s.map,Math.floor(x),Math.floor(y),u.owner)){state.dx=state.dy=0;return p;}
  return {x,y};
}

// Presentation only: never writes to the simulation or delays resource delivery.
export function woodStage(g,u) {
  const o=u.order;
  if(u.dead||u.type!=='worker'||o?.type!=='gather'||o.res!=='wood')return null;
  if(o.phase==='drop')return 'haul';
  const t=g.s.entities.get(o.target),age=g.s.tick-u.workT;
  if(!u.path&&t?.kind==='node'&&t.amount>0&&distTo(u.x,u.y,t)<=.95&&age>=0&&age<3)return 'cut';
  return o.last?'return':'approach';
}

export function workPose(state,key,now,frameMs=110) {
  if(state.workKey!==key){state.workKey=key;state.workStart=now;state.workImpact=-1;}
  const elapsed=Math.max(0,now-state.workStart),step=Math.floor(elapsed/frameMs);
  const frame=step%6,cycle=Math.floor(step/6);
  // Frames 3 and 4 both show contact. One impact, even after a skipped frame.
  const impact=(frame===3||frame===4)&&state.workImpact!==cycle;
  if(impact)state.workImpact=cycle;
  return {frame,impact};
}

export function walkPose(state,distance,loaded) {
  const delta=Math.max(0,distance-(state.walkDistance??distance));
  state.walkDistance=distance;
  state.walkPhase=((state.walkPhase||0)+delta/(.62*(loaded ? .82 : 1)))%1;
  return Math.floor(state.walkPhase*12);
}

export const woodStageKey={approach:'status.wood.approach',return:'status.wood.return',cut:'status.wood.cut',haul:'status.wood.haul'};
