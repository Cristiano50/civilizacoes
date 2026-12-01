import {el} from './dom.js';
export function coldwarStatus(g,e,pid,en=false){
 if(e.owner!==pid)return [];
 const d=g.data.units[e.type]||g.data.buildings[e.type]||{},items=[];
 const add=(icon,text,value,warn=false)=>items.push({icon,text,value,warn});
 if(['jetFighter','attackHelicopter','transportHelicopter'].includes(e.type)&&d.fuel){const f=Math.max(0,Math.min(1,(e.fuel??d.fuel*10)/(d.fuel*10)));add('◒',(en?'Fuel ':'Combustível ')+Math.round(f*100)+'%',f,f<.2);}
 if(['battleTank','atgm','samBattery','missileLauncher','frigate','submarine'].includes(e.type)){
  const age=e.atkT==null?Infinity:g.s.tick-e.atkT,cd=(d.cooldown||1)*10,release=d.shot?.release??0;
  if(age>=release&&age<cd)add('↻',(en?'Reload ':'Recarga ')+((cd-age)/10).toFixed(1)+' s',Math.max(0,(age-release)/Math.max(1,cd-release)));
  else add('◆',en?'Weapon ready':'Arma pronta',1);
 }
 if(d.sonar)add('◎',(en?'Sonar · ':'Sonar · ')+d.sonar+(en?' tiles':' casas'),null);
 if(e.type==='submarine')add('≈',en?'Submerged vessel':'Embarcação submersa',null);
 if(d.reactor&&e.complete){const on=(g.s.players[pid].reactorUntil||0)>g.s.tick;add('⚙',on?(en?'Reactor active':'Reator ativo'):(en?'Reactor stopped':'Reator parado'),on?1:0,!on);}
 if(e.type==='launchSite'&&e.complete){const left=Math.max(0,((g.s.players[pid].satUntil||0)-g.s.tick)/10);if(left)add('◉',(en?'Orbit ':'Órbita ')+Math.ceil(left)+' s',null);}
 return items;
}
export function statusStrip(items){return el('div',{class:'coldwar-status',role:'group'},...items.map(i=>el('div',{class:'coldwar-chip'+(i.warn?' warning':''),title:i.text},el('span',{'aria-hidden':'true',text:i.icon}),el('span',{text:i.text}),i.value==null?null:el('progress',{max:1,value:i.value,'aria-label':i.text}))));}
