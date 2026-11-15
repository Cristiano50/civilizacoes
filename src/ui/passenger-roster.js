import {el} from './dom.js';
import {artwork} from './visual.js';
export function passengerGroups(g,ship){const groups=new Map();for(const id of ship.cargo||[]){const u=g.s.entities.get(id);if(u)groups.set(u.type,(groups.get(u.type)||0)+1);}return [...groups].sort(([a],[b])=>a.localeCompare(b));}
export function passengerRoster(g,ship,t,en=false){
 const f=g.data.factions[g.s.players[ship.owner].faction],node=el('div',{class:'passenger-roster',role:'list','aria-label':en?'Passengers':'Passageiros'});
 for(const [type,n]of passengerGroups(g,ship)){const name=t(g.data.units[type].nameKey),item=el('span',{class:'passenger-group',role:'listitem',title:name+' × '+n,'aria-label':name+' × '+n},artwork(type,f.artAs||g.s.players[ship.owner].faction,f),el('span',{text:'×'+n}));node.append(item);}
 if(!node.children.length)node.append(el('span',{class:'small',text:en?'Empty deck':'Convés vazio'}));
 return node;
}
