import {nearOwnPort,seaClosed,navyDef} from '../core/navy.js';
import {provinceEffect} from '../core/rules.js';
import {center} from '../core/state.js';
import {dirFromDelta} from './figures.js';
export const DHOW_SINK_MS=4200;
export function dhowCondition(g,u){
 const near=!!u.ship&&nearOwnPort(g,u),max=g.data.units[u.type].hp,damaged=u.hp<max,storm=seaClosed(g)&&!!u.ship&&!near;
 return {near,repairing:near&&damaged,storm,repair:navyDef(g)?.repair||0,loss:storm?navyDef(g).storm*provinceEffect(g,u.owner,'stormMult',1):0,damage:u.hp/max<.35?2:u.hp/max<.7?1:0};
}
// O estado mutável abaixo pertence ao renderizador, nunca ao salvamento.
export function dhowPose(g,u,a,now){
 if(a.dhowHp!=null&&u.hp<a.dhowHp)a.dhowHit=now;
 a.dhowHp=u.hp;
 if(a.dhowTick!==g.s.tick){a.dhowCondition=dhowCondition(g,u);a.dhowTick=g.s.tick;}
 const condition=a.dhowCondition,moved=a.dist-(a.dhowDist??a.dist);a.dhowDist=a.dist;
 if(moved>.001)a.dhowMovingUntil=now+180;
 const moving=now<(a.dhowMovingUntil||0)&&!u.net?.held&&!u.net?.wait;
 const age=g.s.tick-(u.atkT??-1e6),shot=g.data.units[u.type].shot,target=g.s.entities.get(u.order?.target);
 const firing=!!shot&&u.order?.type==='attack'&&target&&!target.dead&&!u.path&&age>=0&&age<=shot.impact;
 if(firing){const p=center(target);a.dir=dirFromDelta(p.x-u.x,p.y-u.y);}
 const attack=firing?(age<shot.release?1:age===shot.release?2:3):0;
 const hit=Math.max(0,1-(now-(a.dhowHit??-1e6))/350);
 return {...condition,dir:a.dir,frame:moving?1+Math.floor(now/320)%2:0,wake:moving,attack,hit,phase:Math.floor(now/180)%4};
}
export function dhowSinkPose(age){const t=Math.max(0,Math.min(1,age/DHOW_SINK_MS));return {t,tilt:.38*Math.min(1,t*2),drop:70*t*t,alpha:1-Math.max(0,(t-.72)/.28)};}
