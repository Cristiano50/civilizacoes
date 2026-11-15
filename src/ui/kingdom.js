import {el} from './dom.js';
import {soldiersNear,loyaltyDecay,tributeNow} from '../core/provinces.js';
export function governorKey(g,owner,kind){const f=g.data.factions[g.s.players[owner].faction];return !kind?'gov.none':kind==='local'&&f.architecture==='banco'?'gov.local.ml':kind==='royal'?(f.governorKey||g.data.provinces.governors.royal.nameKey):g.data.provinces.governors[kind].nameKey;}
export function cityCondition(g,b){
 const L=g.data.provinces.loyalty,near=soldiersNear(g,b);
 const drift=(near.own>=L.garrisonMin?L.garrisonGain:0)-loyaltyDecay(g,b);
 return {guard:near.own,required:L.garrisonMin,drift:drift*60,risk:b.city.loyalty<=L.warnAt,falling:drift<0};
}
export function cityCard(a,b,go){
 const g=a.g,t=(k,p)=>a.i18n.t(k,p),c=b.city,own=b.owner===a.pid,neutral=b.owner===g.s.provinces.neutral;
 const en=a.i18n.primary==='en',say=(pt,enText)=>en?enText:pt,owner=g.s.players[b.owner],P=g.data.provinces;
 const status=!neutral?cityCondition(g,b):null;
 const title=el('div',{},el('b',{text:t('city.'+c.id)}),el('small',{text:t(g.data.factions[owner.faction].nameKey)}));
 const health=el('div',{});
 if(own){
   health.append(el('span',{text:t('ui.cityLoyalty',{n:Math.round(c.loyalty)})}),el('progress',{class:'loyalty-meter',max:100,value:c.loyalty,'aria-label':t('ui.cityLoyalty',{n:Math.round(c.loyalty)})}),
    el('small',{text:(status.risk?'⚠ ':status.falling?'↓ ':'↑ ')+(status.drift>=0?'+':'')+status.drift.toFixed(1)+say(' por minuto',' per minute')}));
 }else health.append(el('span',{text:neutral?say('Independente','Independent'):say('Sob outro governo','Under another ruler')}));
 const details=el('div',{class:'city-status'});
 if(own){
  const govKey=governorKey(g,b.owner,c.gov);
  details.append(el('span',{text:t('ui.cityGovernor',{g:govKey})}),el('small',{text:say('Guarnição: ','Garrison: ')+status.guard+'/'+status.required}),el('small',{text:t('ui.cityTribute',{list:tributeNow(g,b),s:P.tribute.every})}));
 }
 if(c.razed)details.append(el('small',{text:t('ui.cityRazed')}));
 return el('li',{class:'kingdom-city'+(own&&status.risk?' risk':'')},title,health,details,el('button',{class:'btn',text:t('cities.go'),onclick:go}));
}
