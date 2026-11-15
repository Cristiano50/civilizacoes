import {cityById} from '../core/provinces.js';
import {boatsAground} from '../core/seasons.js';
import {seaClosed} from '../core/navy.js';
import {hasChainVictory} from '../core/network.js';
// Apenas apresentação: não altera rotas, donos, visibilidade ou contagem da vitória.
export function merchantJourney(g,u){
 const n=g.s.network,t=u.net,f=n?.flows[t?.flow];if(!f)return null;
 const step=f.route[t.step];if(!step)return null;
 const [li,forward]=step,l=n.links[li],out=t.dir>0?forward:!forward;
 return {from:out?l.a:l.b,to:out?l.b:l.a,origin:t.dir>0?f.from:f.to,destination:t.dir>0?f.to:f.from,
  reason:t.wait>0?(l.kind==='sea'&&seaClosed(g)?'monsoon':'loading'):t.held?'blocked':l.kind==='river'&&boatsAground(g)?'lowRiver':'moving',wait:Math.ceil(t.wait||0)};
}
export function tradeOverview(g,pid,reveal=false){
 const n=g.s.network,p=g.s.players[pid];if(!n?.flows.length)return null;
 const known=id=>{const b=cityById(g,id);return b&&(reveal||b.owner===pid||p.seen.has(b.id))?b:null;};
 const f=n.flows[0],towns=[f.from,...f.route.map(([i,d])=>d?n.links[i].b:n.links[i].a)];
 const cities=[...new Set(towns)].map(id=>{const b=known(id);return {id:b?id:null,owned:b?.owner===pid,known:!!b};});
 const links=f.route.map(([i])=>{const l=n.links[i],a=known(l.a),b=known(l.b);
  const blocked=[...g.s.entities.values()].some(u=>u.net?.held&&n.flows[u.net.flow]?.route[u.net.step]?.[0]===i&&(reveal||p.visible[Math.floor(u.y)*g.s.map.w+Math.floor(u.x)]));
  return {path:l.path,kind:l.kind,status:blocked?'blocked':a?.owner===pid&&b?.owner===pid?'owned':'missing'};
 });
 return {cities,links,hold:p.chainHold||0,required:g.data.network.chainHold,enabled:hasChainVictory(g),startsIn:Math.max(0,Math.ceil((g.data.scenarios[g.s.scenarioId].network?.chainFrom||0)-g.s.tick/10))};
}
