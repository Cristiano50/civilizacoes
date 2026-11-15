import {farmYield} from '../core/rules.js';

// Uma leitura por tick; renderização e som não criam trabalhadores nem produção fictícia.
export function productionActivity(g) {
  const working=new Map();
  for(const u of g.s.entities.values()) {
    if(u.order?.type==='repair'||u.dead||u.path||u.order?.phase==='drop'||u.kind!=='unit'||u.workT==null||g.s.tick-u.workT<0||g.s.tick-u.workT>=3)continue;
    const b=g.s.entities.get(u.order?.target);
    if(!b||b.dead||b.kind!=='building'||b.owner!==u.owner)continue;
    if(g.data.buildings[b.type].farm&&farmYield(g,b)<=0)continue;
    working.set(b.id,(working.get(b.id)||0)+1);
  }
  return working;
}
export function buildingActive(g,b,working) {
  if(!b.complete||b.dead)return false;
  if(g.data.buildings[b.type].beer)return (g.s.players[b.owner]?.beerUntil||0)>g.s.tick;
  return (working.get(b.id)||0)>0 || !!b.queue?.length;
}
export function productionMessage(g,b,working,en=false) {
  if(!b.complete||!g.data.buildings[b.type].farm)return '';
  if(farmYield(g,b)<=0)return en?'Production paused: current field yield is zero.':'Produção pausada: rendimento atual do campo é zero.';
  const n=working.get(b.id)||0;
  if(n)return en?`${n} worker(s) producing now.`:`${n} trabalhador(es) produzindo agora.`;
  const assigned=[...g.s.entities.values()].some(u=>!u.dead&&u.owner===b.owner&&u.order?.type==='gather'&&u.order.target===b.id);
  return assigned?(en?'Assigned worker travelling or delivering goods.':'Trabalhador designado em deslocamento ou entregando carga.'):(en?'No worker assigned. Select a villager and right-click this field.':'Sem trabalhador designado. Selecione um aldeão e clique com o botão direito neste campo.');
}
