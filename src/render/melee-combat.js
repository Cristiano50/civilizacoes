import {distTo} from '../core/state.js';
import {unitStat} from '../core/rules.js';

// Contato segue o tick real do dano; preparação usa o fim da recarga existente.
// Não atrasa o primeiro ataque nem modifica alcance, dano ou cadência.
export function meleeCombat(g,u,state,now){
  if(!hasMeleePresentation(u.type)||u.dead)return null;
  if(u.atkT!=null&&u.atkT!==state.combatTick){state.combatTick=u.atkT;state.combatStart=now-Math.max(0,g.s.tick-u.atkT)*100;}
  const t=g.s.entities.get(u.order?.target),engaged=u.order?.type==='attack'&&t&&!t.dead&&t.owner!==u.owner;
  if(!engaged)return null;
  if(u.path||distTo(u.x,u.y,t)-(t.kind==='unit'?.3:0)>unitStat(g,u.owner,u.type,'range'))return {stage:'approach',frame:null};
  const age=now-(state.combatStart??-1e9);
  if(age>=0&&age<240)return {stage:'strike',frame:3+Math.min(2,Math.floor(age/80))};
  if(u.cd<=.3)return {stage:'prepare',frame:Math.max(0,Math.min(2,Math.floor((.3-u.cd)/.1)))};
  return {stage:'ready',frame:null};
}
export function hitRecoil(state,now){
  const k=(now-(state.damageStart??-1e9))/240;
  return k>=0&&k<1?Math.sin(Math.PI*k)*3:0;
}

export function hasMeleePresentation(type){return type==='worker'||type==='spearman'||type==='wagon'||type==='horseman';}
// A passada avança só com distância real, inclusive ao entrar ou sair da formação.
export function infantryWalkPose(state,distance){const delta=Math.max(0,distance-(state.infantryDistance??distance));state.infantryDistance=distance;state.infantryPhase=((state.infantryPhase||0)+delta/.76)%1;return Math.floor(state.infantryPhase*12);}
